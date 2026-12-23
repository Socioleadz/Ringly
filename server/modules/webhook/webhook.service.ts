import crypto from 'crypto';
import { RinglyStore } from '../../database/index.ts';
import type { ProviderId } from '../../database/types.ts';
import { getProviderAdapter } from '../../providers/adapters.ts';
import { broadcastDomainEvent } from '../../utils/events.ts';
import { TERMINAL_CALL_STATUSES, UNRELEASED_RESERVATION_STATES } from '../call/call.constants.ts';

export async function processProviderWebhook(
  store: RinglyStore,
  input: {
    providerId: ProviderId;
    url: string;
    rawBody: string;
    headers: Record<string, string | undefined>;
    payload: Record<string, unknown>;
    signingSecret: string;
    publicKeyBase64?: string;
    workspaceIdHint?: string;
  }
): Promise<{ accepted: boolean; deduplicated: boolean; applied: boolean; reason?: string }> {
  const adapter = getProviderAdapter(input.providerId);
  const sigValid = adapter.verifyWebhookSignature({
    url: input.url,
    rawBody: input.rawBody,
    headers: input.headers,
    signingSecret: input.signingSecret,
    publicKeyBase64: input.publicKeyBase64,
  });

  if (!sigValid) {
    return { accepted: false, deduplicated: false, applied: false, reason: 'Invalid webhook signature.' };
  }

  const parsed = adapter.parseWebhookPayload(input.payload, input.headers);

  return store.withTransaction((db) => {
    const existingEvent = db.webhookEvents.find((w) => w.providerEventId === parsed.providerEventId);
    if (existingEvent) {
      db.webhookEvents.unshift({
        id: `whe_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: existingEvent.workspaceId,
        providerId: input.providerId,
        providerEventId: parsed.providerEventId,
        eventType: parsed.eventType,
        signatureValid: true,
        deduplicated: true,
        applied: false,
        rejectedReason: 'duplicate_event_id',
        callId: existingEvent.callId,
        reservationId: existingEvent.reservationId,
        receivedAt: new Date().toISOString(),
      });
      return { accepted: true, deduplicated: true, applied: false, reason: 'Duplicate webhook ignored.' };
    }

    const reservation = parsed.reservationId
      ? db.reservations.find((r) => r.id === parsed.reservationId)
      : undefined;
    const call =
      (parsed.providerCallId ? db.calls.find((c) => c.providerCallId === parsed.providerCallId) : undefined) ||
      (reservation?.callId ? db.calls.find((c) => c.id === reservation.callId) : undefined);

    const workspaceId = call?.workspaceId || reservation?.workspaceId || input.workspaceIdHint || 'unknown';
    let applied = false;
    let rejectedReason: string | null = null;
    const nowIso = new Date().toISOString();

    if (call && parsed.callStatus) {
      if (TERMINAL_CALL_STATUSES.has(call.status)) {
        rejectedReason = `terminal_state_${call.status}_immutable`;
      } else {
        call.status = parsed.callStatus;
        if (parsed.callStatus === 'connected' && !call.answeredAt) call.answeredAt = nowIso;
        if (TERMINAL_CALL_STATUSES.has(parsed.callStatus)) {
          call.endedAt = nowIso;
          if (parsed.durationSeconds !== undefined) call.durationSeconds = parsed.durationSeconds;
          if (parsed.actualCostUsd !== undefined) {
            call.actualCostUsd = parsed.actualCostUsd;
            call.billedReconciled = true;
          }
          if (reservation && UNRELEASED_RESERVATION_STATES.has(reservation.state)) {
            reservation.state = 'released';
            reservation.actualCostUsd = call.actualCostUsd ?? reservation.actualCostUsd;
            reservation.releasedAt = nowIso;
            reservation.releaseReason = `webhook_${parsed.callStatus}`;
            reservation.updatedAt = nowIso;
            broadcastDomainEvent({
              event: 'CallerIDReleased',
              workspaceId: reservation.workspaceId,
              publicToWorkspace: true,
              payload: { reservationId: reservation.id, callerIdId: reservation.callerIdId, state: 'released' },
            });
          }
        }
        call.statusHistory.push({
          status: parsed.callStatus,
          source: 'webhook',
          providerEventId: parsed.providerEventId,
          at: nowIso,
        });
        call.updatedAt = nowIso;
        applied = true;
      }
    }

    db.webhookEvents.unshift({
      id: `whe_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId,
      providerId: input.providerId,
      providerEventId: parsed.providerEventId,
      eventType: parsed.eventType,
      signatureValid: true,
      deduplicated: false,
      applied,
      rejectedReason,
      callId: call?.id ?? null,
      reservationId: reservation?.id ?? null,
      receivedAt: nowIso,
    });

    return { accepted: true, deduplicated: false, applied, reason: rejectedReason ?? undefined };
  });
}

export class WebhookService {
  constructor(private readonly store: RinglyStore) {}

  process(input: Parameters<typeof processProviderWebhook>[1]) {
    return processProviderWebhook(this.store, input);
  }
}
