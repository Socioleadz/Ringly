import crypto from 'crypto';
import type { RinglyStore } from '../../database/index.ts';
import {
  asJson,
  mapCallRow,
  mapProviderConnectionRow,
  mapWorkspaceRow,
} from '../../database/mappers.ts';
import type { ProviderConnection, ProviderId } from '../../database/types.ts';
import { getProviderAdapter } from '../../providers/adapters.ts';
import type { ProviderAnswerResponse } from '../../providers/types.ts';
import { decryptSecret } from '../../utils/crypto.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';
import { logger } from '../../utils/logger.ts';
import { TERMINAL_CALL_STATUSES, UNRELEASED_RESERVATION_STATES } from '../call/call.constants.ts';
import { routeIncomingCall } from '../call/call.service.ts';
import { ingestProviderRecordingMedia } from '../recording/recording.service.ts';

function decryptProviderCreds(conn: ProviderConnection | undefined): Record<string, string> | null {
  if (!conn?.encryptedCredentials) return null;
  try {
    return JSON.parse(decryptSecret(conn.encryptedCredentials)) as Record<string, string>;
  } catch {
    return null;
  }
}

function resolveSigningSecrets(
  providerId: ProviderId,
  creds: Record<string, string> | null
): { signingSecret: string; publicKeyBase64?: string; apiKey?: string } {
  const envSecret = process.env[`${providerId.toUpperCase()}_WEBHOOK_SECRET`] || '';
  const envPubKey = process.env[`${providerId.toUpperCase()}_PUBLIC_KEY`] || undefined;

  switch (providerId) {
    case 'signalwire':
      return { signingSecret: creds?.signingKey || envSecret };
    case 'twilio':
      return { signingSecret: creds?.authToken || envSecret };
    case 'telnyx':
      return {
        signingSecret: creds?.publicKey || envPubKey || envSecret,
        publicKeyBase64: creds?.publicKey || envPubKey,
      };
    case 'plivo':
      return { signingSecret: creds?.authToken || envSecret };
    case 'vonage':
      return {
        signingSecret: creds?.signatureSecret || envSecret,
        apiKey: creds?.apiKey,
      };
  }
}

async function resolveConnectionForWebhook(
  store: RinglyStore,
  providerId: ProviderId,
  reservationId?: string,
  providerCallId?: string
): Promise<ProviderConnection | undefined> {
  if (reservationId) {
    const res = await store.prisma.reservation.findUnique({
      where: { id: reservationId },
      select: { providerConnectionId: true },
    });
    if (res?.providerConnectionId) {
      const connRow = await store.prisma.providerConnection.findUnique({
        where: { id: res.providerConnectionId },
      });
      if (connRow) return mapProviderConnectionRow(connRow);
    }
  }
  if (providerCallId) {
    const call = await store.prisma.call.findFirst({
      where: { providerCallId },
      select: { providerConnectionId: true },
    });
    if (call?.providerConnectionId) {
      const connRow = await store.prisma.providerConnection.findUnique({
        where: { id: call.providerConnectionId },
      });
      if (connRow) return mapProviderConnectionRow(connRow);
    }
  }
  const fallback = await store.prisma.providerConnection.findFirst({
    where: { providerId, enabled: true },
  });
  return fallback ? mapProviderConnectionRow(fallback) : undefined;
}

export async function processProviderWebhook(
  store: RinglyStore,
  input: {
    providerId: ProviderId;
    url: string;
    rawBody: string;
    contentType?: string;
    params?: Record<string, string>;
    headers: Record<string, string | undefined>;
    payload: Record<string, unknown>;
    signingSecret?: string;
    publicKeyBase64?: string;
    workspaceIdHint?: string;
    direction?: 'event' | 'answer' | 'recording';
  }
): Promise<{ accepted: boolean; deduplicated: boolean; applied: boolean; reason?: string }> {
  const adapter = getProviderAdapter(input.providerId);
  const parsedPreview = adapter.parseWebhookPayload(input.payload, input.headers);

  const conn = await resolveConnectionForWebhook(
    store,
    input.providerId,
    parsedPreview.reservationId,
    parsedPreview.providerCallId
  );
  const creds = decryptProviderCreds(conn);
  const derived = resolveSigningSecrets(input.providerId, creds);

  const sigValid = adapter.verifyWebhookSignature({
    url: input.url,
    rawBody: input.rawBody,
    params: input.params,
    headers: input.headers,
    signingSecret: input.signingSecret || derived.signingSecret,
    publicKeyBase64: input.publicKeyBase64 || derived.publicKeyBase64,
    apiKey: derived.apiKey,
  });

  if (!sigValid) {
    return { accepted: false, deduplicated: false, applied: false, reason: 'Invalid webhook signature.' };
  }

  const parsed = parsedPreview;

  let recordingIngestTarget: { workspaceId: string; callId: string } | null = null;
  const txResult = await store.withDbTransaction(async (tx) => {
    const existingEvent = await tx.webhookEvent.findUnique({
      where: { providerEventId: parsed.providerEventId },
    });
    if (existingEvent) {
      await tx.webhookEvent.create({
        data: {
          id: `whe_${crypto.randomUUID().slice(0, 8)}`,
          workspaceId: existingEvent.workspaceId,
          providerId: input.providerId,
          providerEventId: `${parsed.providerEventId}:dup:${crypto.randomUUID().slice(0, 6)}`,
          eventType: parsed.eventType,
          direction: input.direction || 'event',
          contentType: input.contentType || null,
          signatureValid: true,
          deduplicated: true,
          applied: false,
          rejectedReason: 'duplicate_event_id',
          callId: existingEvent.callId,
          reservationId: existingEvent.reservationId,
          receivedAt: new Date(),
        },
      });
      return { accepted: true, deduplicated: true, applied: false, reason: 'Duplicate webhook ignored.' };
    }

    const reservation = parsed.reservationId
      ? await tx.reservation.findUnique({ where: { id: parsed.reservationId } })
      : null;

    let callRow = parsed.providerCallId
      ? await tx.call.findFirst({ where: { providerCallId: parsed.providerCallId } })
      : null;
    if (!callRow && reservation?.callId) {
      callRow = await tx.call.findUnique({ where: { id: reservation.callId } });
    }
    const call = callRow ? mapCallRow(callRow) : null;

    const workspaceId =
      call?.workspaceId || reservation?.workspaceId || conn?.workspaceId || input.workspaceIdHint || 'unknown';
    let applied = false;
    let rejectedReason: string | null = null;
    const now = new Date();
    const nowIso = now.toISOString();

    if (call && parsed.callStatus) {
      if (TERMINAL_CALL_STATUSES.has(call.status)) {
        rejectedReason = `terminal_state_${call.status}_immutable`;
      } else {
        const nextHistory = [
          ...call.statusHistory,
          {
            status: parsed.callStatus,
            source: 'webhook' as const,
            providerEventId: parsed.providerEventId,
            at: nowIso,
          },
        ];
        const callUpdateData: Record<string, unknown> = {
          status: parsed.callStatus,
          statusHistoryJson: asJson(nextHistory),
          updatedAt: now,
        };
        if (parsed.callStatus === 'connected' && !call.answeredAt) {
          callUpdateData.answeredAt = now;
        }
        if (TERMINAL_CALL_STATUSES.has(parsed.callStatus)) {
          callUpdateData.endedAt = now;
          if (parsed.durationSeconds !== undefined) callUpdateData.durationSeconds = parsed.durationSeconds;
          if (parsed.actualCostUsd !== undefined) {
            callUpdateData.actualCostUsd = parsed.actualCostUsd;
            callUpdateData.billedReconciled = true;
          }
          if (reservation && UNRELEASED_RESERVATION_STATES.has(reservation.state)) {
            await tx.reservation.update({
              where: { id: reservation.id },
              data: {
                state: 'released',
                actualCostUsd: parsed.actualCostUsd ?? reservation.actualCostUsd,
                releasedAt: now,
                releaseReason: `webhook_${parsed.callStatus}`,
                updatedAt: now,
              },
            });
            broadcastDomainEvent({
              event: 'CallerIDReleased',
              workspaceId: reservation.workspaceId,
              publicToWorkspace: true,
              payload: { reservationId: reservation.id, callerIdId: reservation.callerIdId, state: 'released' },
            });
          }
        }
        await tx.call.update({
          where: { id: call.id },
          data: callUpdateData,
        });
        applied = true;
      }
    }

    if (call && parsed.recordingUrl && parsed.recordingStatus === 'completed') {
      recordingIngestTarget = { workspaceId: call.workspaceId, callId: call.id };
      applied = true;
    }

    await tx.webhookEvent.create({
      data: {
        id: `whe_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId,
        providerId: input.providerId,
        providerEventId: parsed.providerEventId,
        eventType: parsed.eventType,
        direction: input.direction || 'event',
        contentType: input.contentType || null,
        signatureValid: true,
        deduplicated: false,
        applied,
        rejectedReason,
        callId: call?.id ?? null,
        reservationId: reservation?.id ?? null,
        receivedAt: now,
      },
    });

    return { accepted: true, deduplicated: false, applied, reason: rejectedReason ?? undefined };
  });

  if (recordingIngestTarget && parsed.recordingUrl) {
    await ingestProviderRecordingMedia(store, {
      workspaceId: (recordingIngestTarget as { workspaceId: string; callId: string }).workspaceId,
      callId: (recordingIngestTarget as { workspaceId: string; callId: string }).callId,
      providerId: input.providerId,
      mediaUrl: parsed.recordingUrl,
      recordingId: parsed.recordingId,
      durationSeconds: parsed.recordingDurationSeconds,
      credentials: creds,
    }).catch((err) => {
      logger.error('Failed to archive live provider recording into PostgreSQL', {
        providerId: input.providerId,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  return txResult;
}

export class WebhookService {
  constructor(private readonly store: RinglyStore) {}

  process(input: Parameters<typeof processProviderWebhook>[1]) {
    return processProviderWebhook(this.store, input);
  }

  async handleAnswer(input: {
    providerId: ProviderId;
    url: string;
    webhookBaseUrl: string;
    rawBody: string;
    contentType?: string;
    params?: Record<string, string>;
    headers: Record<string, string | undefined>;
    payload: Record<string, unknown>;
  }): Promise<ProviderAnswerResponse> {
    const adapter = getProviderAdapter(input.providerId);
    const parsed = adapter.parseWebhookPayload(input.payload, input.headers);

    const conn = await resolveConnectionForWebhook(
      this.store,
      input.providerId,
      parsed.reservationId,
      parsed.providerCallId
    );
    const creds = decryptProviderCreds(conn);
    const derived = resolveSigningSecrets(input.providerId, creds);

    // Fail closed if signature validation fails when signing secret is configured.
    if (derived.signingSecret) {
      const ok = adapter.verifyWebhookSignature({
        url: input.url,
        rawBody: input.rawBody,
        params: input.params,
        headers: input.headers,
        signingSecret: derived.signingSecret,
        publicKeyBase64: derived.publicKeyBase64,
        apiKey: derived.apiKey,
      });
      if (!ok) {
        return {
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Invalid webhook signature.' }),
        };
      }
    }

    const reservation = parsed.reservationId
      ? await this.store.prisma.reservation.findUnique({ where: { id: parsed.reservationId } })
      : null;

    if (reservation) {
      const [callerId, callRow] = await Promise.all([
        this.store.prisma.callerIdNumber.findUnique({
          where: { id: reservation.callerIdId },
          select: { phoneE164: true },
        }),
        reservation.callId
          ? this.store.prisma.call.findUnique({ where: { id: reservation.callId } })
          : Promise.resolve(null),
      ]);
      const call = callRow ? mapCallRow(callRow) : null;
      const policy = call?.consent
        ? await this.store.prisma.recordingPolicy.findFirst({
            where: {
              workspaceId: reservation.workspaceId,
              jurisdiction: call.consent.jurisdiction,
            },
            select: { announcementText: true },
          })
        : null;
      return adapter.buildVoiceAnswerResponse({
        reservationId: reservation.id,
        callerIdE164: callerId?.phoneE164,
        destinationE164: reservation.destinationE164,
        maxDurationSeconds: reservation.maxDurationSeconds,
        recordEnabled: Boolean(call?.recording && call.recording.status === 'recording'),
        consentAnnouncementText: policy?.announcementText || undefined,
        webhookBaseUrl: input.webhookBaseUrl,
      });
    }

    // Inbound call path: route using real PostgreSQL history and workspace fallback.
    if (parsed.fromE164 && parsed.toE164 && conn) {
      try {
        await routeIncomingCall(this.store, {
          workspaceId: conn.workspaceId,
          fromRaw: parsed.fromE164,
          toCallerIdE164: parsed.toE164,
          providerId: input.providerId,
        });
      } catch (err) {
        logger.error('Failed to route live inbound call webhook', {
          providerId: input.providerId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const wsRow = conn
      ? await this.store.prisma.workspace.findUnique({ where: { id: conn.workspaceId } })
      : null;
    const ws = wsRow ? mapWorkspaceRow(wsRow) : null;
    return adapter.buildVoiceAnswerResponse({
      recordEnabled: false,
      webhookBaseUrl: input.webhookBaseUrl,
      inboundGreetingText: ws?.settings.voicemailGreetingText || 'Thank you for calling.',
    });
  }
}
