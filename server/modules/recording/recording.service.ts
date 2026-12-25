import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import { asNullableJson, mapCallRow } from '../../database/mappers.ts';
import type { CallRecord, RecordingSegment, User } from '../../database/types.ts';
import { getProviderAdapter } from '../../providers/adapters.ts';
import { createAppError } from '../../utils/appError.ts';
import { createAuditLog } from '../../utils/audit.ts';
import { decryptSecret, getJwtSecret, signJwt, verifyJwt } from '../../utils/crypto.ts';
import { logger } from '../../utils/logger.ts';
import { mimeToExt, sanitizeSegmentToken } from '../../utils/paths.ts';

export async function controlCallRecording(
  store: RinglyStore,
  workspaceId: string,
  user: User,
  callId: string,
  action: 'start' | 'pause' | 'resume' | 'stop' | 'consent_grant' | 'consent_refuse',
  dtmfDigit?: string
): Promise<CallRecord> {
  const preRow = await store.prisma.call.findFirst({
    where: { id: callId, workspaceId, deletedAt: null },
  });
  if (!preRow || (user.role !== 'ADMIN' && preRow.userId !== user.id)) {
    throw createAppError(404, 'CALL_NOT_FOUND', 'Call not found.');
  }
  const preCall = mapCallRow(preRow);
  const connRow = preCall.providerConnectionId
    ? await store.prisma.providerConnection.findUnique({
        where: { id: preCall.providerConnectionId },
        select: { encryptedCredentials: true },
      })
    : null;
  let credentials: Record<string, string> | null = null;
  if (connRow?.encryptedCredentials) {
    try {
      credentials = JSON.parse(decryptSecret(connRow.encryptedCredentials)) as Record<string, string>;
    } catch {
      credentials = null;
    }
  }

  if (action === 'consent_refuse') {
    return store.withDbTransaction(async (tx) => {
      const row = await tx.call.findUnique({ where: { id: callId } });
      if (!row) throw createAppError(404, 'CALL_NOT_FOUND', 'Call not found.');
      const call = mapCallRow(row);
      const now = new Date();
      const nowIso = now.toISOString();
      if (call.consent) {
        call.consent.consentStatus = 'refused';
        call.consent.consentAt = nowIso;
        call.consent.confirmedBy = dtmfDigit ? `dtmf:${dtmfDigit}` : user.name;
        call.consent.dtmfDigit = dtmfDigit ?? null;
        if (call.recording?.status === 'recording') call.consent.recordingStoppedAt = nowIso;
      }
      if (call.recording) {
        call.recording.status = 'stopped';
        call.recording.stoppedConfirmedAt = nowIso;
        call.recording.events = call.recording.events || [];
        call.recording.events.push({
          type: 'consent_refused',
          at: nowIso,
          detail: dtmfDigit ? `DTMF ${dtmfDigit}` : 'Consent refused',
        });
      }
      const updated = mapCallRow(
        await tx.call.update({
          where: { id: callId },
          data: {
            consentJson: asNullableJson(call.consent),
            recordingJson: asNullableJson(call.recording),
            updatedAt: now,
          },
        })
      );
      await createAuditLog(tx, {
        workspaceId,
        actor: user,
        action: 'recording.consent_refused',
        resourceType: 'call',
        resourceId: callId,
        metadata: { dtmfDigit: dtmfDigit ?? null },
      });
      return updated;
    });
  }

  if (action === 'consent_grant') {
    return store.withDbTransaction(async (tx) => {
      const row = await tx.call.findUnique({ where: { id: callId } });
      if (!row) throw createAppError(404, 'CALL_NOT_FOUND', 'Call not found.');
      const call = mapCallRow(row);
      const now = new Date();
      const nowIso = now.toISOString();
      if (!call.consent || call.consent.method === 'disabled') {
        throw createAppError(
          403,
          'RECORDING_POLICY_DISABLED',
          'Recording is disabled by policy for this jurisdiction.'
        );
      }
      call.consent.consentStatus = 'granted';
      call.consent.consentAt = nowIso;
      call.consent.confirmedBy = dtmfDigit ? `dtmf:${dtmfDigit}` : user.name;
      call.consent.dtmfDigit = dtmfDigit ?? null;
      call.consent.recordingStartedAt = nowIso;
      if (call.recording) {
        call.recording.status = 'recording';
        call.recording.startedAt = call.recording.startedAt || nowIso;
        call.recording.controlId = call.recording.controlId || `ctrl_${crypto.randomUUID().slice(0, 8)}`;
        call.recording.events = call.recording.events || [];
        call.recording.events.push({
          type: 'consent_granted',
          at: nowIso,
          detail: dtmfDigit ? `DTMF ${dtmfDigit}` : `Confirmed by ${user.name}`,
        });
      }
      return mapCallRow(
        await tx.call.update({
          where: { id: callId },
          data: {
            consentJson: asNullableJson(call.consent),
            recordingJson: asNullableJson(call.recording),
            updatedAt: now,
          },
        })
      );
    });
  }

  const adapter = getProviderAdapter(preCall.providerId);
  const result = await adapter.controlRecording(
    preCall.providerCallId || preCall.id,
    preCall.recording?.controlId ?? null,
    action,
    credentials
  );

  if (!result.confirmed) {
    throw createAppError(
      409,
      'RECORDING_ACTION_NOT_CONFIRMED',
      result.error || 'Provider did not confirm recording change.'
    );
  }

  return store.withDbTransaction(async (tx) => {
    const row = await tx.call.findUnique({ where: { id: callId } });
    if (!row) throw createAppError(404, 'CALL_NOT_FOUND', 'Call not found.');
    const call = mapCallRow(row);
    const now = new Date();
    const nowIso = now.toISOString();
    if (!call.recording) {
      throw createAppError(400, 'RECORDING_NOT_AVAILABLE', 'No recording object attached to this call.');
    }
    if (action === 'start' && call.consent?.consentStatus !== 'granted') {
      throw createAppError(403, 'CONSENT_REQUIRED', 'Cannot start recording without confirmed consent.');
    }
    call.recording.status = result.status;
    call.recording.events = call.recording.events || [];
    call.recording.events.push({ type: action, at: nowIso });
    if (action === 'start' && !call.recording.startedAt) call.recording.startedAt = nowIso;
    if (action === 'stop') {
      call.recording.stoppedConfirmedAt = nowIso;
      if (call.consent) call.consent.recordingStoppedAt = nowIso;
    }
    return mapCallRow(
      await tx.call.update({
        where: { id: callId },
        data: {
          recordingJson: asNullableJson(call.recording),
          consentJson: asNullableJson(call.consent),
          updatedAt: now,
        },
      })
    );
  });
}

export class RecordingService {
  constructor(private readonly store: RinglyStore) {}

  control(
    workspaceId: string,
    user: User,
    callId: string,
    action: 'start' | 'pause' | 'resume' | 'stop' | 'consent_grant' | 'consent_refuse',
    dtmfDigit?: string
  ) {
    return controlCallRecording(this.store, workspaceId, user, callId, action, dtmfDigit);
  }

  async uploadSegment(input: {
    workspaceId: string;
    user: User;
    callId: string;
    buffer: Buffer;
    rawMime: string;
    durationSecRaw: number;
    startedAtRaw?: string;
    endedAtRaw?: string;
    finalizeStatus: boolean;
  }) {
    if (input.buffer.length < 16) {
      throw createAppError(400, 'EMPTY_AUDIO', 'Audio segment payload is empty or too small.');
    }

    const allowedMime = /^audio\/(webm|ogg|mp4|m4a|mpeg|mp3|wav)$/i.test(input.rawMime)
      ? input.rawMime
      : 'audio/webm';
    const durationSeconds =
      Number.isFinite(input.durationSecRaw) && input.durationSecRaw >= 0
        ? Math.min(86400, Math.round(input.durationSecRaw))
        : 0;
    const startedAt =
      input.startedAtRaw && !Number.isNaN(Date.parse(input.startedAtRaw))
        ? new Date(input.startedAtRaw).toISOString()
        : new Date().toISOString();
    const endedAt =
      input.endedAtRaw && !Number.isNaN(Date.parse(input.endedAtRaw))
        ? new Date(input.endedAtRaw).toISOString()
        : new Date().toISOString();

    // Authorize call ownership before persisting any audio bytes in PostgreSQL.
    const preRow = await this.store.prisma.call.findFirst({
      where: { id: input.callId, workspaceId: input.workspaceId, deletedAt: null },
    });
    if (!preRow || (input.user.role !== 'ADMIN' && preRow.userId !== input.user.id)) {
      throw createAppError(404, 'CALL_NOT_FOUND', 'Call not found.');
    }
    const preCall = mapCallRow(preRow);

    const existingSegments = preCall.recording?.segments || [];
    const ext = mimeToExt(allowedMime);
    const filename = `seg_${String(existingSegments.length).padStart(3, '0')}_${crypto.randomUUID().slice(0, 6)}.${ext}`;

    // Persist audio bytes strictly inside PostgreSQL BYTEA (zero local disk storage).
    await this.store.saveRecordingAudioSegment({
      workspaceId: input.workspaceId,
      callId: input.callId,
      filename,
      mimeType: allowedMime,
      data: input.buffer,
    });

    try {
      return await this.store.withDbTransaction(async (tx) => {
        const row = await tx.call.findFirst({
          where: { id: input.callId, workspaceId: input.workspaceId, deletedAt: null },
        });
        if (!row || (input.user.role !== 'ADMIN' && row.userId !== input.user.id)) {
          throw createAppError(404, 'CALL_NOT_FOUND', 'Call not found.');
        }
        const call = mapCallRow(row);
        const now = new Date();
        const nowIso = now.toISOString();

        if (!call.recording) {
          call.recording = {
            id: `rec_${crypto.randomUUID().slice(0, 8)}`,
            providerRecordingId: null,
            controlId: `ctrl_${crypto.randomUUID().slice(0, 8)}`,
            status: 'recording',
            durationSeconds: 0,
            format: 'webm',
            channels: 'mono',
            hasRealAudio: false,
            startedAt,
            segments: [],
            events: [{ type: 'start', at: startedAt, detail: 'Browser audio segment started' }],
            retentionExpiresAt: new Date(Date.now() + 90 * 86400_000).toISOString(),
            createdAt: nowIso,
            stoppedConfirmedAt: null,
            deletedAt: null,
          };
        }

        const segments = call.recording.segments || [];
        const seg: RecordingSegment = {
          id: `seg_${crypto.randomUUID().slice(0, 8)}`,
          index: segments.length,
          filename,
          mimeType: allowedMime,
          sizeBytes: input.buffer.length,
          durationSeconds,
          startedAt,
          endedAt,
        };
        segments.push(seg);
        call.recording.segments = segments;
        call.recording.hasRealAudio = true;
        call.recording.format = ext === 'wav' ? 'wav' : ext === 'mp3' ? 'mp3' : 'webm';
        call.recording.startedAt = call.recording.startedAt || startedAt;
        call.recording.durationSeconds =
          segments.reduce((sum, s) => sum + (s.durationSeconds || 0), 0) || call.recording.durationSeconds;
        if (input.finalizeStatus) {
          call.recording.status = 'completed';
          call.recording.stoppedConfirmedAt = endedAt;
        }

        await tx.call.update({
          where: { id: call.id },
          data: {
            recordingJson: asNullableJson(call.recording),
            updatedAt: now,
          },
        });

        return { segment: seg, recording: call.recording };
      });
    } catch (err) {
      // Compensating cleanup so failed metadata transactions do not leave orphan audio rows.
      await this.store.deleteRecordingAudioSegment(input.callId, filename).catch((cleanupErr) => {
        logger.error('Failed to clean up orphaned recording segment after metadata failure', {
          callId: input.callId,
          filename,
          error: cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr),
        });
      });
      throw err;
    }
  }

  async issuePlaybackGrant(workspaceId: string, actor: User, callId: string) {
    const row = await this.store.prisma.call.findFirst({
      where: { id: callId, workspaceId, deletedAt: null },
    });
    const call = row ? mapCallRow(row) : null;
    if (!call || !call.recording || (actor.role !== 'ADMIN' && call.userId !== actor.id)) {
      throw createAppError(404, 'NOT_FOUND', 'Recording not found.');
    }
    const signedToken = signJwt(
      { typ: 'recording-access', callId: call.id, recId: call.recording.id, wid: call.workspaceId, sub: actor.id },
      getJwtSecret(),
      120
    );
    await createAuditLog(this.store.prisma, {
      workspaceId,
      actor,
      action: 'recording.accessed',
      resourceType: 'recording',
      resourceId: call.recording.id,
      metadata: { callId: call.id },
    });
    const encodedCallId = encodeURIComponent(call.id);
    const encodedGrant = encodeURIComponent(signedToken);
    const rawSegments = call.recording.segments || [];
    const segments = rawSegments.map((s) => ({
      ...s,
      streamUrl: `/api/calls/${encodedCallId}/recording/stream?grant=${encodedGrant}&segment=${s.index}`,
      downloadUrl: `/api/calls/${encodedCallId}/recording/stream?grant=${encodedGrant}&segment=${s.index}&download=1`,
    }));
    return {
      accessGrantExpiresInSeconds: 120,
      signedPlaybackToken: signedToken,
      streamUrl:
        segments.length > 0
          ? segments[0].streamUrl
          : `/api/calls/${encodedCallId}/recording/stream?grant=${encodedGrant}`,
      downloadUrl:
        segments.length > 0
          ? segments[0].downloadUrl
          : `/api/calls/${encodedCallId}/recording/stream?grant=${encodedGrant}&download=1`,
      hasRealAudio: Boolean(call.recording.hasRealAudio && segments.length > 0),
      segments,
      events: call.recording.events || [],
      consent: call.consent,
      recording: call.recording,
      note: 'Authorized 2-minute playback grant issued. Strictly restricted to the call owner and workspace Admin.',
    };
  }

  async resolveStream(input: {
    callId: string;
    grantToken: string;
    bearerToken: string;
    segmentIndex: number;
  }): Promise<{ buffer: Buffer; contentType: string; ext: string; safeFileLabel: string }> {
    let userId: string | null = null;
    let workspaceId: string | null = null;

    if (input.grantToken) {
      const claims = verifyJwt<{ typ?: string; callId?: string; wid?: string; sub?: string }>(
        input.grantToken,
        getJwtSecret()
      );
      if (!claims || claims.typ !== 'recording-access' || claims.callId !== input.callId || !claims.sub || !claims.wid) {
        throw createAppError(404, 'NOT_FOUND', 'Recording not found or grant expired.');
      }
      userId = claims.sub;
      workspaceId = claims.wid;
    } else if (input.bearerToken) {
      const claims = verifyJwt<{ sub?: string; wid?: string }>(input.bearerToken, getJwtSecret());
      if (!claims || !claims.sub || !claims.wid) {
        throw createAppError(401, 'UNAUTHENTICATED', 'Authentication required.');
      }
      userId = claims.sub;
      workspaceId = claims.wid;
    } else {
      throw createAppError(401, 'UNAUTHENTICATED', 'Playback grant required.');
    }

    const [actor, callRow] = await Promise.all([
      this.store.findActiveUserById(userId, workspaceId),
      this.store.prisma.call.findFirst({
        where: { id: input.callId, workspaceId, deletedAt: null },
      }),
    ]);
    const call = callRow ? mapCallRow(callRow) : null;
    if (!actor || !call || !call.recording || (actor.role !== 'ADMIN' && call.userId !== actor.id)) {
      throw createAppError(404, 'NOT_FOUND', 'Recording not found.');
    }

    const segments = call.recording.segments || [];
    if (call.recording.hasRealAudio && segments.length > 0) {
      const targetSeg = segments.find((s) => s.index === input.segmentIndex) || segments[0];
      const storedSegment = await this.store.getRecordingAudioSegment(call.id, targetSeg.filename);
      if (!storedSegment) {
        logger.error('Recording audio segment metadata exists but binary is missing in PostgreSQL', {
          callId: call.id,
          filename: targetSeg.filename,
        });
        throw createAppError(404, 'RECORDING_SEGMENT_MISSING', 'Recording audio data was not found in PostgreSQL.');
      }
      const contentType = storedSegment.mimeType || targetSeg.mimeType || 'audio/webm';
      return {
        buffer: storedSegment.data,
        contentType,
        ext: mimeToExt(contentType),
        safeFileLabel: sanitizeSegmentToken(call.id),
      };
    }

    throw createAppError(
      404,
      'RECORDING_AUDIO_UNAVAILABLE',
      'No real recording audio has been captured or delivered by the telephony provider for this call.'
    );
  }
}

export async function ingestProviderRecordingMedia(
  store: RinglyStore,
  input: {
    workspaceId: string;
    callId: string;
    providerId: CallRecord['providerId'];
    mediaUrl: string;
    recordingId?: string;
    durationSeconds?: number;
    credentials: Record<string, string> | null;
  }
): Promise<boolean> {
  const adapter = getProviderAdapter(input.providerId);
  const { buffer, mimeType } = await adapter.fetchRecordingMedia(input.mediaUrl, input.credentials);
  if (!buffer || buffer.length < 16) return false;

  const ext = mimeToExt(mimeType);
  const filename = `prov_${sanitizeSegmentToken(input.recordingId || crypto.randomUUID().slice(0, 8))}.${ext}`;
  await store.saveRecordingAudioSegment({
    workspaceId: input.workspaceId,
    callId: input.callId,
    filename,
    mimeType,
    data: buffer,
  });

  await store.withDbTransaction(async (tx) => {
    const row = await tx.call.findFirst({
      where: { id: input.callId, workspaceId: input.workspaceId },
    });
    if (!row) return;
    const call = mapCallRow(row);
    const now = new Date();
    const nowIso = now.toISOString();
    if (!call.recording) {
      call.recording = {
        id: `rec_${crypto.randomUUID().slice(0, 8)}`,
        providerRecordingId: input.recordingId ?? null,
        controlId: input.recordingId ?? null,
        status: 'completed',
        durationSeconds: input.durationSeconds ?? call.durationSeconds,
        format: ext === 'wav' ? 'wav' : ext === 'mp3' ? 'mp3' : 'webm',
        channels: 'dual',
        hasRealAudio: true,
        startedAt: call.answeredAt || call.startedAt,
        segments: [],
        events: [],
        retentionExpiresAt: new Date(Date.now() + 90 * 86400_000).toISOString(),
        createdAt: nowIso,
        stoppedConfirmedAt: nowIso,
        deletedAt: null,
      };
    }
    const segs = call.recording.segments || [];
    if (!segs.some((s) => s.filename === filename)) {
      segs.push({
        id: `seg_${crypto.randomUUID().slice(0, 8)}`,
        index: segs.length,
        filename,
        mimeType,
        sizeBytes: buffer.length,
        durationSeconds: input.durationSeconds ?? call.durationSeconds,
        startedAt: call.answeredAt || call.startedAt,
        endedAt: nowIso,
      });
    }
    call.recording.segments = segs;
    call.recording.providerRecordingId = input.recordingId ?? call.recording.providerRecordingId;
    call.recording.hasRealAudio = true;
    call.recording.status = 'completed';
    call.recording.stoppedConfirmedAt = nowIso;
    call.recording.format = ext === 'wav' ? 'wav' : ext === 'mp3' ? 'mp3' : 'webm';
    call.recording.durationSeconds = input.durationSeconds ?? call.recording.durationSeconds;
    call.recording.events = call.recording.events || [];
    call.recording.events.push({
      type: 'stop',
      at: nowIso,
      detail: 'Live provider recording archived to PostgreSQL',
    });

    await tx.call.update({
      where: { id: call.id },
      data: {
        recordingJson: asNullableJson(call.recording),
        updatedAt: now,
      },
    });
  });
  return true;
}
