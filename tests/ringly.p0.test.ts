import axios from 'axios';
import crypto from 'crypto';
import twilio from 'twilio';
import plivo from 'plivo';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encryptSecret, sanitizeCsvCell, signJwt, signJwtRs256, verifyJwtRs256 } from '../server/utils/crypto.ts';
import { normalizePhoneE164 } from '../server/utils/phone.ts';
import { getProviderAdapter } from '../server/providers/adapters.ts';
import type { RinglyStore } from '../server/database/index.ts';
import { createTestWorkspace } from './helpers.ts';
import { TestInMemoryStore } from './inMemoryStore.ts';
import {
  authorizeAndReserveCall,
  initiateCallFromReservation,
  routeIncomingCall,
  runReservationExpiryJob,
} from '../server/modules/call/call.service.ts';
import { importContactsRows } from '../server/modules/contact/contact.service.ts';
import { deactivateAndOffboardUser } from '../server/modules/user/user.service.ts';
import { processProviderWebhook } from '../server/modules/webhook/webhook.service.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

async function setupWorkspace() {
  const rawStore = new TestInMemoryStore();
  const store = rawStore as unknown as RinglyStore;
  const { workspace, admin, users } = await createTestWorkspace(rawStore, 'Test Sales Org');
  const rep1 = users[1];
  const rep2 = users[2];
  const callerIds = await store.prisma.callerIdNumber.findMany({
    where: { workspaceId: workspace.id },
  });
  const contacts = await store.prisma.contact.findMany({
    where: { workspaceId: workspace.id },
  });
  return { store, workspace, admin, rep1, rep2, callerIds, contacts };
}

async function configureLiveSignalWireForTest(
  store: RinglyStore,
  workspaceId: string
) {
  await store.prisma.providerConnection.update({
    where: { workspaceId_providerId: { workspaceId, providerId: 'signalwire' } },
    data: {
      status: 'connected',
      encryptedCredentials: encryptSecret(
        JSON.stringify({
          projectId: 'proj_unit_test',
          apiToken: 'token_unit_test',
          spaceUrl: 'unit-test.signalwire.com',
          signingKey: 'test_sw_secret',
        })
      ),
    },
  });
}

function mockLiveSignalWireAccepted() {
  return vi.spyOn(axios, 'post').mockResolvedValue({
    data: { sid: 'sw_live_test_sid_001', status: 'queued' },
  });
}

function mockLiveProviderTimeout() {
  const err = new axios.AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED');
  return vi.spyOn(axios, 'post').mockRejectedValue(err);
}

describe('Ringly P0 & P1 Acceptance Suite', () => {
  it('P0 #1: rejects tampered destination or callerId after authorization', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    const auth = await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      callerIdId: callerIds[0].id,
      destinationRaw: '+15125550114',
    });

    await expect(
      initiateCallFromReservation(store, {
        workspaceId: workspace.id,
        userId: rep1.id,
        reservationId: auth.reservation.id,
        tamperedDestinationE164: '+14155559999',
        webhookBaseUrl: 'https://test.ringly.local',
      })
    ).rejects.toThrow(/cannot be changed/i);

    await expect(
      initiateCallFromReservation(store, {
        workspaceId: workspace.id,
        userId: rep1.id,
        reservationId: auth.reservation.id,
        tamperedCallerIdId: callerIds[1].id,
        webhookBaseUrl: 'https://test.ringly.local',
      })
    ).rejects.toThrow(/Caller ID cannot be changed/i);
  });

  it('P0 #2: browser token generation fails closed without credentials and issues real Twilio VoiceGrant JWT with credentials', async () => {
    await expect(getProviderAdapter('twilio').createBrowserToken('usr_1', 'ws_1', null)).rejects.toThrow(/requires/i);
    const tok = await getProviderAdapter('twilio').createBrowserToken('usr_1', 'ws_1', {
       accountSid: ['AC', '0'.repeat(32)].join(''),
      apiKeySid: ['SK', '0'.repeat(32)].join(''),
      apiKeySecret: 'secret_value_for_unit_test_only',
      twimlAppSid: ['AP', '0'.repeat(32)].join(''),
    });
    expect(tok.pstnDirectDialAllowed).toBe(false);
    expect(tok.token.split('.')).toHaveLength(3);
  });

  it('P0 #2b: Vonage RS256 JWT signing & verification works with generated PEM keys', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const jwt = signJwtRs256({ application_id: 'app-123', sub: 'agent_1' }, privateKey, 300);
    const verified = verifyJwtRs256<{ application_id: string; sub: string }>(jwt, publicKey);
    expect(verified?.application_id).toBe('app-123');
    expect(verified?.sub).toBe('agent_1');
  });

  it('P0 #3: suppressed number is blocked before provider call', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    // +18005550199 is seeded as suppressed
    await expect(
      authorizeAndReserveCall(store, {
        workspaceId: workspace.id,
        userId: rep1.id,
        callerIdId: callerIds[0].id,
        destinationRaw: '+18005550199',
      })
    ).rejects.toThrow(/suppression list/i);
  });

  it('P0 #4: two users concurrently calling the same destination — exactly one succeeds', async () => {
    const { store, workspace, rep1, rep2, callerIds } = await setupWorkspace();
    const results = await Promise.allSettled([
      authorizeAndReserveCall(store, {
        workspaceId: workspace.id,
        userId: rep1.id,
        callerIdId: callerIds[0].id,
        destinationRaw: '+13035550129',
      }),
      authorizeAndReserveCall(store, {
        workspaceId: workspace.id,
        userId: rep2.id,
        callerIdId: callerIds[1].id,
        destinationRaw: '+13035550129',
      }),
    ]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const fail = results.filter((r) => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(fail).toHaveLength(1);
  });

  it('P0 #5: two users concurrently requesting the same caller ID — exactly one succeeds', async () => {
    const { store, workspace, rep1, rep2, callerIds } = await setupWorkspace();
    const results = await Promise.allSettled([
      authorizeAndReserveCall(store, {
        workspaceId: workspace.id,
        userId: rep1.id,
        callerIdId: callerIds[0].id,
        destinationRaw: '+13035550129',
      }),
      authorizeAndReserveCall(store, {
        workspaceId: workspace.id,
        userId: rep2.id,
        callerIdId: callerIds[0].id,
        destinationRaw: '+15125550114',
      }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
  });

  it('P0 #6: verifies webhook signatures for all 5 providers & deduplicates repeats', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    await configureLiveSignalWireForTest(store, workspace.id);
    mockLiveSignalWireAccepted();

    const auth = await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      callerIdId: callerIds[0].id,
      destinationRaw: '+15125550114',
    });
    const init = await initiateCallFromReservation(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      reservationId: auth.reservation.id,
      webhookBaseUrl: 'https://test.ringly.local',
    });

    const swSecret = 'test_sw_secret';
    const url = 'https://test.ringly.local/api/webhooks/signalwire';
    const payload = {
      event_id: 'evt_dup_1',
      event_type: 'call.completed',
      reservationId: auth.reservation.id,
      call_id: init.call.providerCallId,
      CallSid: init.call.providerCallId,
      CallStatus: 'completed',
      CallDuration: 60,
      Price: '0.015',
    };
    const rawBody = JSON.stringify(payload);
    const sig = crypto.createHmac('sha256', swSecret).update(url + rawBody).digest('hex');

    const first = await processProviderWebhook(store, {
      providerId: 'signalwire',
      url,
      rawBody,
      headers: { 'x-signalwire-sha256-signature': sig },
      payload,
      signingSecret: swSecret,
    });
    expect(first.accepted).toBe(true);
    expect(first.deduplicated).toBe(false);
    expect(first.applied).toBe(true);

    const dup = await processProviderWebhook(store, {
      providerId: 'signalwire',
      url,
      rawBody,
      headers: { 'x-signalwire-sha256-signature': sig },
      payload,
      signingSecret: swSecret,
    });
    expect(dup.deduplicated).toBe(true);
    expect(dup.applied).toBe(false);

    // Verify Twilio official form-encoded X-Twilio-Signature
    const twUrl = 'https://test.ringly.local/api/webhooks/twilio';
    const twParams = { CallSid: 'CA123', CallStatus: 'completed' };
    const twSig = twilio.getExpectedTwilioSignature('tw_sec', twUrl, twParams);
    expect(
      getProviderAdapter('twilio').verifyWebhookSignature({
        url: twUrl,
        rawBody: new URLSearchParams(twParams).toString(),
        params: twParams,
        headers: {
          'x-twilio-signature': twSig,
          'content-type': 'application/x-www-form-urlencoded',
        },
        signingSecret: 'tw_sec',
      })
    ).toBe(true);

    // Verify Telnyx Ed25519
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const spki = publicKey.export({ format: 'der', type: 'spki' }) as Buffer;
    const rawPubB64 = spki.subarray(spki.length - 32).toString('base64');
    const ts = String(Math.floor(Date.now() / 1000));
    const edSig = crypto.sign(null, Buffer.from(`${ts}|${rawBody}`), privateKey).toString('base64');
    expect(
      getProviderAdapter('telnyx').verifyWebhookSignature({
        url,
        rawBody,
        headers: { 'telnyx-signature-ed25519': edSig, 'telnyx-timestamp': ts },
        signingSecret: '',
        publicKeyBase64: rawPubB64,
      })
    ).toBe(true);

    // Verify Plivo V3 Nonce HMAC-SHA256 via official plivo.validateV3Signature (form-encoded + JSON)
    const plUrl = 'https://test.ringly.local/api/webhooks/plivo';
    const nonce = 'nonce123';
    const plParams = { CallStatus: 'completed', CallUUID: 'pl_1' };
    const plBasePost = `${plUrl}?CallStatuscompletedCallUUIDpl_1.${nonce}`;
    const plSigForm = crypto.createHmac('sha256', 'pl_sec').update(plBasePost).digest('base64');
    expect(plivo.validateV3Signature('POST', plUrl, nonce, 'pl_sec', plSigForm, plParams)).toBe(true);
    expect(
      getProviderAdapter('plivo').verifyWebhookSignature({
        url: plUrl,
        rawBody: new URLSearchParams(plParams).toString(),
        params: plParams,
        headers: {
          'x-plivo-signature-v3': plSigForm,
          'x-plivo-signature-v3-nonce': nonce,
          'content-type': 'application/x-www-form-urlencoded',
        },
        signingSecret: 'pl_sec',
      })
    ).toBe(true);

    // Verify Vonage HS256 JWT Bearer + SHA-256 payload_hash + api_key claim
    const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
    const vJwt = signJwt({ iss: 'vonage', payload_hash: payloadHash, api_key: 'vn_key_1' }, 'vonage_secret', 120);
    expect(
      getProviderAdapter('vonage').verifyWebhookSignature({
        url,
        rawBody,
        headers: { authorization: `Bearer ${vJwt}` },
        signingSecret: 'vonage_secret',
        apiKey: 'vn_key_1',
      })
    ).toBe(true);
    expect(
      getProviderAdapter('vonage').verifyWebhookSignature({
        url,
        rawBody: '{"tampered":true}',
        headers: { authorization: `Bearer ${vJwt}` },
        signingSecret: 'vonage_secret',
        apiKey: 'vn_key_1',
      })
    ).toBe(false);
  });

  it('P0 #7: expired reservation is rejected with no provider call', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    const auth = await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      callerIdId: callerIds[0].id,
      destinationRaw: '+15125550114',
    });
    await store.prisma.reservation.update({
      where: { id: auth.reservation.id },
      data: { expiresAt: new Date(Date.now() - 5000) },
    });
    await expect(
      initiateCallFromReservation(store, {
        workspaceId: workspace.id,
        userId: rep1.id,
        reservationId: auth.reservation.id,
        webhookBaseUrl: 'https://test.ringly.local',
      })
    ).rejects.toThrow(/expired/i);
  });

  it('P0 #8: lost provider response keeps reservation uncertain and expiry job refuses to release it', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    await configureLiveSignalWireForTest(store, workspace.id);
    mockLiveProviderTimeout();

    const auth = await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      callerIdId: callerIds[0].id,
      destinationRaw: '+15125550114',
    });
    const init = await initiateCallFromReservation(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      reservationId: auth.reservation.id,
      webhookBaseUrl: 'https://test.ringly.local',
    });
    expect(init.reservation.state).toBe('uncertain');
    await store.prisma.reservation.update({
      where: { id: auth.reservation.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await runReservationExpiryJob(store);
    const after = await store.prisma.reservation.findUnique({
      where: { id: auth.reservation.id },
    });
    expect(after?.state).toBe('uncertain');
  });

  it('P0 #8b: unconfigured live provider fails closed with PROVIDER_CREDENTIALS_MISSING and zero HTTP calls', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    const postSpy = vi.spyOn(axios, 'post');
    const auth = await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      callerIdId: callerIds[0].id,
      destinationRaw: '+15125550114',
    });
    const init = await initiateCallFromReservation(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      reservationId: auth.reservation.id,
      webhookBaseUrl: 'https://test.ringly.local',
    });
    expect(postSpy).not.toHaveBeenCalled();
    expect(init.call.status).toBe('failed');
    expect(init.reservation.state).toBe('released');
    expect(init.reservation.releaseReason).toBe('PROVIDER_CREDENTIALS_MISSING');
  });

  it('P0 #9: concurrent calls cannot overshoot workspace daily spending cap', async () => {
    const { store, workspace, rep1, rep2, callerIds } = await setupWorkspace();
    await store.withDbTransaction(async (tx) => {
      await tx.call.deleteMany({ where: { workspaceId: workspace.id } });
      const ws = await tx.workspace.findUnique({ where: { id: workspace.id } });
      const nextSettings = {
        ...(ws!.settingsJson as Record<string, unknown>),
        maxCallDurationSeconds: 900, // 15m * $0.015 = $0.225 hold per US call
        workspaceDailySpendCapUsd: 0.3, // fits at most 1 hold ($0.225)
      };
      await tx.workspace.update({
        where: { id: workspace.id },
        data: { settingsJson: nextSettings },
      });
    });
    const results = await Promise.allSettled([
      authorizeAndReserveCall(store, { workspaceId: workspace.id, userId: rep1.id, callerIdId: callerIds[0].id, destinationRaw: '+15125550114' }),
      authorizeAndReserveCall(store, { workspaceId: workspace.id, userId: rep2.id, callerIdId: callerIds[1].id, destinationRaw: '+13035550129' }),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(String(rejected[0].reason?.message || rejected[0].reason)).toMatch(/spending cap/i);
  });

  it('P0 #10: blocks destination restricted by country policy or provider geo permissions', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    await expect(
      authorizeAndReserveCall(store, {
        workspaceId: workspace.id,
        userId: rep1.id,
        callerIdId: callerIds[0].id,
        destinationRaw: '+971501234567', // UAE not permitted
      })
    ).rejects.toThrow(/not permitted/i);
  });

  it('P0 #11: recording consent refusal prevents recording from starting', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    await configureLiveSignalWireForTest(store, workspace.id);
    mockLiveSignalWireAccepted();

    const auth = await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      callerIdId: callerIds[0].id,
      destinationRaw: '+14155550188', // CA two-party consent
    });
    const init = await initiateCallFromReservation(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      reservationId: auth.reservation.id,
      recordingRequested: true,
      consentDecision: 'refused',
      webhookBaseUrl: 'https://test.ringly.local',
    });
    expect(init.call.consent?.consentStatus).toBe('refused');
    expect(init.call.recording?.status).toBe('disabled');
  });

  it('P0 #12: CSV import never removes or overrides active suppression entries', async () => {
    const { store, workspace, admin } = await setupWorkspace();
    const report = await importContactsRows(store, workspace.id, admin, [
      { name: 'Still Blocked', phone: '+18005550199', country: 'US' },
    ]);
    expect(report.suppressedFlagged).toBe(1);
    const active = await store.prisma.suppressionEntry.count({
      where: { workspaceId: workspace.id, phoneE164: '+18005550199', active: true },
    });
    expect(active).toBeGreaterThan(0);
  });

  it('P1: incoming callback routes to most recent outbound rep without blocking outbound reservation', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    // Place active outbound reservation on callerId[0]
    await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      callerIdId: callerIds[0].id,
      destinationRaw: '+13035550129',
    });
    const route = await routeIncomingCall(store, {
      workspaceId: workspace.id,
      fromRaw: '+15125550114',
      toCallerIdE164: callerIds[0].phoneE164,
      providerId: 'signalwire',
    });
    expect(route.didNotBlockOutboundReservation).toBe(true);
    expect(route.routedUserName).toBeTruthy();
  });

  it('P1: deactivation during active call holds reservation until verified & bumps sessionVersion', async () => {
    const { store, workspace, admin, rep1, callerIds } = await setupWorkspace();
    await configureLiveSignalWireForTest(store, workspace.id);
    mockLiveSignalWireAccepted();

    const prevSv = rep1.sessionVersion;
    const auth = await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      callerIdId: callerIds[0].id,
      destinationRaw: '+15125550114',
    });
    await initiateCallFromReservation(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      reservationId: auth.reservation.id,
      webhookBaseUrl: 'https://test.ringly.local',
    });
    const res = await deactivateAndOffboardUser(store, workspace.id, admin, rep1.id, null);
    expect(res.keptReservationsUntilVerified).toBe(1);
    expect(res.user.status).toBe('DEACTIVATED');
    expect(res.user.sessionVersion).toBe(prevSv + 1);
  });

  it('Security: blocks emergency/premium-rate numbers and neutralizes CSV formulas', () => {
    expect(normalizePhoneE164('911').valid).toBe(false);
    expect(normalizePhoneE164('112').valid).toBe(false);
    expect(normalizePhoneE164('+19005550100').valid).toBe(false);
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(sanitizeCsvCell('   +SUM(A1:A2)')).toBe('"\'   +SUM(A1:A2)"');
    expect(sanitizeCsvCell('@HYPERLINK("http://evil")')).toBe('"\'@HYPERLINK(""http://evil"")"');
  });

  it('Global Numbers: any active workspace user can select any approved caller ID', async () => {
    const { store, workspace, rep2, callerIds } = await setupWorkspace();
    await store.prisma.callerIdNumber.update({
      where: { id: callerIds[0].id },
      data: { isSharedPool: false, assignedUserIds: [] },
    });
    const auth = await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep2.id,
      callerIdId: callerIds[0].id,
      destinationRaw: '+15125550114',
    });
    expect(auth.reservation.callerIdId).toBe(callerIds[0].id);
  });

  it('Live Adapters: buildVoiceAnswerResponse generates valid XML/NCCO output', () => {
    const twXml = getProviderAdapter('twilio').buildVoiceAnswerResponse({
      reservationId: 'res_1',
      callerIdE164: '+14155550100',
      destinationE164: '+15125550114',
      maxDurationSeconds: 600,
      recordEnabled: true,
      consentAnnouncementText: 'This call is recorded.',
      webhookBaseUrl: 'https://app.example.com',
    });
    expect(twXml.contentType).toBe('application/xml');
    expect(twXml.body).toContain('<Dial callerId="+14155550100"');

    const vnNcco = getProviderAdapter('vonage').buildVoiceAnswerResponse({
      reservationId: 'res_1',
      callerIdE164: '+14155550100',
      destinationE164: '+15125550114',
      maxDurationSeconds: 600,
      recordEnabled: true,
      webhookBaseUrl: 'https://app.example.com',
    });
    expect(vnNcco.contentType).toBe('application/json');
    expect(JSON.parse(vnNcco.body).some((a: { action: string }) => a.action === 'connect')).toBe(true);
  });

  it('Scripts: assigns independent private scripts per user with no forced sync', async () => {
    const { store, workspace, admin, rep1, rep2 } = await setupWorkspace();
    const adminScripts = await store.prisma.callScript.findMany({
      where: { workspaceId: workspace.id, ownerUserId: admin.id },
    });
    const rep1Scripts = await store.prisma.callScript.findMany({
      where: { workspaceId: workspace.id, ownerUserId: rep1.id },
    });
    const rep2Scripts = await store.prisma.callScript.findMany({
      where: { workspaceId: workspace.id, ownerUserId: rep2.id },
    });

    expect(adminScripts.length).toBeGreaterThan(0);
    expect(rep1Scripts.length).toBeGreaterThan(0);
    expect(rep2Scripts.length).toBeGreaterThan(0);
    expect(adminScripts[0].id).not.toBe(rep1Scripts[0].id);

    const originalRepOpening = rep1Scripts[0].opening;
    await store.prisma.callScript.update({
      where: { id: adminScripts[0].id },
      data: { opening: 'Custom Admin-only opening text' },
    });

    const rep1After = await store.prisma.callScript.findUnique({
      where: { id: rep1Scripts[0].id },
    });
    expect(rep1After?.opening).toBe(originalRepOpening);
  });

  it('Snapshots: renaming or archiving a category preserves historical call & contact snapshots', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    await configureLiveSignalWireForTest(store, workspace.id);
    mockLiveSignalWireAccepted();

    const cat = (await store.prisma.category.findFirst({ where: { workspaceId: workspace.id } }))!;
    const originalCatName = cat.name;

    const contact = (await store.prisma.contact.findFirst({ where: { workspaceId: workspace.id } }))!;
    await store.prisma.contact.update({
      where: { id: contact.id },
      data: { categoryId: cat.id, categoryNameSnapshot: cat.name },
    });

    const auth = await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      callerIdId: callerIds[0].id,
      contactId: contact.id,
      destinationRaw: contact.phoneE164,
    });
    const init = await initiateCallFromReservation(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      reservationId: auth.reservation.id,
      webhookBaseUrl: 'https://test.ringly.local',
    });

    // Rename & soft-archive category
    await store.prisma.category.update({
      where: { id: cat.id },
      data: { name: 'Renamed Completely', archived: true },
    });

    const historicalCall = await store.prisma.call.findUnique({ where: { id: init.call.id } });
    const historicalContact = await store.prisma.contact.findUnique({ where: { id: contact.id } });
    expect(historicalCall?.categoryNameSnapshot).toBe(originalCatName);
    expect(historicalContact?.categoryNameSnapshot).toBe(originalCatName);
  });

  it('Recordings: saved recording segments persist independently of outcome logging', async () => {
    const { store, workspace, rep1, callerIds } = await setupWorkspace();
    await configureLiveSignalWireForTest(store, workspace.id);
    mockLiveSignalWireAccepted();

    const auth = await authorizeAndReserveCall(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      callerIdId: callerIds[0].id,
      destinationRaw: '+15125550114',
    });
    const init = await initiateCallFromReservation(store, {
      workspaceId: workspace.id,
      userId: rep1.id,
      reservationId: auth.reservation.id,
      recordingRequested: true,
      consentDecision: 'granted',
      webhookBaseUrl: 'https://test.ringly.local',
    });

    const nowIso = new Date().toISOString();
    await store.prisma.call.update({
      where: { id: init.call.id },
      data: {
        recordingJson: {
          id: 'rec_test_multi',
          providerRecordingId: null,
          controlId: null,
          status: 'completed',
          durationSeconds: 18,
          format: 'webm',
          channels: 'mono',
          hasRealAudio: true,
          startedAt: nowIso,
          segments: [
            {
              id: 'seg_1',
              index: 0,
              filename: 'call_seg_0.webm',
              mimeType: 'audio/webm',
              sizeBytes: 2048,
              durationSeconds: 10,
              startedAt: nowIso,
              endedAt: nowIso,
            },
            {
              id: 'seg_2',
              index: 1,
              filename: 'call_seg_1.webm',
              mimeType: 'audio/webm',
              sizeBytes: 1536,
              durationSeconds: 8,
              startedAt: nowIso,
              endedAt: nowIso,
            },
          ],
          events: [
            { type: 'start', at: nowIso },
            { type: 'pause', at: nowIso },
            { type: 'resume', at: nowIso },
            { type: 'stop', at: nowIso },
          ],
          retentionExpiresAt: new Date(Date.now() + 90 * 86400_000).toISOString(),
          createdAt: nowIso,
          stoppedConfirmedAt: nowIso,
          deletedAt: null,
        },
      },
    });

    // Even before logging any outcome, recording segments are intact
    const beforeOutcome = await store.prisma.call.findUnique({ where: { id: init.call.id } });
    const rec = beforeOutcome?.recordingJson as {
      segments?: unknown[];
      hasRealAudio?: boolean;
      events?: unknown[];
    } | null;
    expect(beforeOutcome?.outcome).toBeNull();
    expect(rec?.segments).toHaveLength(2);
    expect(rec?.hasRealAudio).toBe(true);
    expect(rec?.events).toHaveLength(4);
  });

  it('Reminders: strictly private per user and due job notifies ONLY the owner', async () => {
    const { store, workspace, admin, rep1 } = await setupWorkspace();
    const { runDueRemindersJob } = await import('../server/modules/reminder/reminder.service.ts');

    const dueId = 'rem_private_test_1';
    const now = new Date();
    await store.prisma.reminder.create({
      data: {
        id: dueId,
        workspaceId: workspace.id,
        ownerUserId: rep1.id,
        title: 'Secret personal check-in',
        notes: 'Private note',
        type: 'custom',
        dueAt: new Date(Date.now() - 60_000),
        timezone: 'UTC',
        status: 'pending',
        contactId: null,
        contactNameSnapshot: null,
        notifiedAt: null,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    });

    const emittedCount = await runDueRemindersJob(store);
    expect(emittedCount).toBeGreaterThanOrEqual(1);

    const repDue = await store.prisma.reminder.findUnique({ where: { id: dueId } });
    expect(repDue?.notifiedAt).toBeTruthy();

    // Notification MUST be strictly addressed to rep1 ONLY (zero Admin leak)
    const dbNotifs = await store.prisma.notification.findMany({
      where: { resourceType: 'reminder', resourceId: dueId },
    });
    expect(dbNotifs).toHaveLength(1);
    expect(dbNotifs[0].userId).toBe(rep1.id);
    expect(dbNotifs[0].userId).not.toBe(admin.id);
  });

  it('Single Company: workspace exposes companyProfile defaults', async () => {
    const { store, workspace } = await setupWorkspace();
    const ws = await store.prisma.workspace.findUnique({ where: { id: workspace.id } });
    const profile = ws?.companyProfileJson as { name?: string } | null;
    expect(profile).toBeDefined();
    expect(profile?.name).toBe('Test Sales Org');
  });
});
