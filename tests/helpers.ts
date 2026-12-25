import crypto from 'crypto';
import { hashPassword } from '../server/utils/crypto.ts';
import {
  createDefaultProviderConnections,
  createDefaultRecordingPolicies,
  defaultWorkspaceSettings,
} from '../server/database/defaults.ts';
import { asJson, asNullableJson, toDate, toDateOrNull } from '../server/database/mappers.ts';
import type { TestInMemoryStore } from './inMemoryStore.ts';
import {
  CallerIdNumber,
  CallRecord,
  CallScript,
  Category,
  Contact,
  ProviderConnection,
  SuppressionEntry,
  TargetRecord,
  User,
  Workspace,
} from '../server/database/types.ts';

/**
 * Isolated in-memory test workspace fixture used exclusively by the automated Vitest suite.
 * Never exposed to the production server, API routes, or runtime UI.
 */
export async function createTestWorkspace(
  store: TestInMemoryStore,
  name = 'Test Sales Org'
): Promise<{ workspace: Workspace; admin: User; users: User[] }> {
  return store.withDbTransaction(async (tx) => {
    const now = new Date();
    const iso = now.toISOString();
    const wsId = `ws_${crypto.randomUUID().slice(0, 8)}`;
    const adminId = `usr_${crypto.randomUUID().slice(0, 8)}`;
    const rep1Id = `usr_${crypto.randomUUID().slice(0, 8)}`;
    const rep2Id = `usr_${crypto.randomUUID().slice(0, 8)}`;

    const settings = defaultWorkspaceSettings();
    settings.incomingFallbackUserId = adminId;

    const workspace: Workspace = {
      id: wsId,
      name,
      type: 'COMPANY',
      ownerUserId: adminId,
      outboundSuspended: false,
      outboundSuspendedReason: null,
      settings,
      companyProfile: {
        name,
        address: '450 Market St, Suite 1200, San Francisco, CA',
        email: 'ops@test-company.example',
        phone: '+1 (415) 555-0190',
        website: 'https://test-company.example',
        logoUrl: '',
        updatedAt: iso,
        updatedByUserId: adminId,
      },
      createdAt: iso,
      updatedAt: iso,
    };

    const makePw = () => hashPassword(crypto.randomBytes(24).toString('base64url'));

    const admin: User = {
      id: adminId,
      workspaceId: wsId,
      email: `admin@${wsId}.test.local`,
      name: 'Sarah Chen',
      jobTitle: 'VP of Sales (Admin)',
      role: 'ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      passwordHash: makePw(),
      sessionVersion: 1,
      themePreference: 'system',
      timezone: 'America/New_York',
      defaultCallerIdId: null,
      dailyTarget: 25,
      dailyMeetingTarget: 3,
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      recoveryCodeHashes: [],
      notificationsEnabled: true,
      createdAt: iso,
      updatedAt: iso,
      deletedAt: null,
    };

    const rep1: User = {
      id: rep1Id,
      workspaceId: wsId,
      email: `marcus@${wsId}.test.local`,
      name: 'Marcus Rivera',
      jobTitle: 'Account Executive',
      role: 'USER',
      status: 'ACTIVE',
      emailVerified: true,
      passwordHash: makePw(),
      sessionVersion: 1,
      themePreference: 'system',
      timezone: 'America/Chicago',
      defaultCallerIdId: null,
      dailyTarget: 40,
      dailyMeetingTarget: 3,
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      recoveryCodeHashes: [],
      notificationsEnabled: true,
      createdAt: iso,
      updatedAt: iso,
      deletedAt: null,
    };

    const rep2: User = {
      id: rep2Id,
      workspaceId: wsId,
      email: `priya@${wsId}.test.local`,
      name: 'Priya Nair',
      jobTitle: 'Senior SDR',
      role: 'USER',
      status: 'ACTIVE',
      emailVerified: true,
      passwordHash: makePw(),
      sessionVersion: 1,
      themePreference: 'system',
      timezone: 'America/Los_Angeles',
      defaultCallerIdId: null,
      dailyTarget: 45,
      dailyMeetingTarget: 3,
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      recoveryCodeHashes: [],
      notificationsEnabled: true,
      createdAt: iso,
      updatedAt: iso,
      deletedAt: null,
    };

    const providers = createDefaultProviderConnections(wsId);
    const byProv = (p: ProviderConnection['providerId']) => providers.find((x) => x.providerId === p)!;

    const callerIds: CallerIdNumber[] = [
      {
        id: `cid_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: wsId,
        providerConnectionId: byProv('signalwire').id,
        providerId: 'signalwire',
        phoneE164: '+14155550101',
        label: 'West Coast Direct (SignalWire)',
        country: 'US',
        numberType: 'local',
        inboundCapable: true,
        outboundCapable: true,
        approvedForOutbound: true,
        approvedByUserId: adminId,
        approvedAt: iso,
        status: 'active',
        assignedUserIds: [adminId, rep1Id, rep2Id],
        isSharedPool: true,
        permittedCountries: ['US', 'CA', 'GB'],
        providerPermittedCountries: ['US', 'CA', 'GB', 'AU'],
        rateVerified: true,
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: `cid_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: wsId,
        providerConnectionId: byProv('twilio').id,
        providerId: 'twilio',
        phoneE164: '+12125550148',
        label: 'East Coast Sales (Twilio)',
        country: 'US',
        numberType: 'local',
        inboundCapable: true,
        outboundCapable: true,
        approvedForOutbound: true,
        approvedByUserId: adminId,
        approvedAt: iso,
        status: 'active',
        assignedUserIds: [adminId, rep1Id, rep2Id],
        isSharedPool: true,
        permittedCountries: ['US', 'CA', 'GB', 'DE'],
        providerPermittedCountries: ['US', 'CA', 'GB', 'DE'],
        rateVerified: true,
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: `cid_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: wsId,
        providerConnectionId: byProv('telnyx').id,
        providerId: 'telnyx',
        phoneE164: '+442079460821',
        label: 'London UK Line (Telnyx)',
        country: 'GB',
        numberType: 'local',
        inboundCapable: true,
        outboundCapable: true,
        approvedForOutbound: true,
        approvedByUserId: adminId,
        approvedAt: iso,
        status: 'active',
        assignedUserIds: [adminId, rep1Id, rep2Id],
        isSharedPool: true,
        permittedCountries: ['GB', 'DE', 'IE', 'US'],
        providerPermittedCountries: ['GB', 'DE', 'IE', 'US'],
        rateVerified: true,
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: `cid_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: wsId,
        providerConnectionId: byProv('plivo').id,
        providerId: 'plivo',
        phoneE164: '+13125550174',
        label: 'Midwest Backup (Plivo)',
        country: 'US',
        numberType: 'local',
        inboundCapable: true,
        outboundCapable: true,
        approvedForOutbound: true,
        approvedByUserId: adminId,
        approvedAt: iso,
        status: 'active',
        assignedUserIds: [adminId, rep2Id],
        isSharedPool: false,
        permittedCountries: ['US', 'CA'],
        providerPermittedCountries: ['US', 'CA'],
        rateVerified: true,
        createdAt: iso,
        updatedAt: iso,
      },
      {
        id: `cid_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: wsId,
        providerConnectionId: byProv('vonage').id,
        providerId: 'vonage',
        phoneE164: '+61280001234',
        label: 'APAC Sydney Line (Vonage)',
        country: 'AU',
        numberType: 'local',
        inboundCapable: true,
        outboundCapable: true,
        approvedForOutbound: true,
        approvedByUserId: adminId,
        approvedAt: iso,
        status: 'active',
        assignedUserIds: [adminId, rep1Id],
        isSharedPool: false,
        permittedCountries: ['AU', 'SG', 'GB'],
        providerPermittedCountries: ['AU', 'SG', 'GB'],
        rateVerified: true,
        createdAt: iso,
        updatedAt: iso,
      },
    ];

    admin.defaultCallerIdId = callerIds[0].id;
    rep1.defaultCallerIdId = callerIds[0].id;
    rep2.defaultCallerIdId = callerIds[1].id;

    const categories: Category[] = [
      { id: `cat_${crypto.randomUUID().slice(0, 6)}`, workspaceId: wsId, name: 'Solar', description: 'Commercial solar installers', archived: false, createdAt: iso, updatedAt: iso },
      { id: `cat_${crypto.randomUUID().slice(0, 6)}`, workspaceId: wsId, name: 'Roofing', description: 'Commercial roofing contractors', archived: false, createdAt: iso, updatedAt: iso },
      { id: `cat_${crypto.randomUUID().slice(0, 6)}`, workspaceId: wsId, name: 'Insurance', description: 'Independent agencies', archived: false, createdAt: iso, updatedAt: iso },
      { id: `cat_${crypto.randomUUID().slice(0, 6)}`, workspaceId: wsId, name: 'Construction', description: 'General contractors', archived: false, createdAt: iso, updatedAt: iso },
    ];

    const contactSeeds: Array<{
      company: string; name: string; title: string; phone: string; email: string;
      city: string; state: string; country: string; tz: string; catIdx: number;
      stage: Contact['stage']; assignee: string | null; note: string; recentHoursAgo?: number;
    }> = [
      { company: 'Sunridge Energy Co', name: 'David Kowalski', title: 'Director of Operations', phone: '+15125550114', email: 'd.kowalski@sunridge.example', city: 'Austin', state: 'TX', country: 'US', tz: 'America/Chicago', catIdx: 0, stage: 'Talked', assignee: rep1Id, note: 'Evaluating fleet consolidation.', recentHoursAgo: 18 },
      { company: 'Pacific Peak Roofing', name: 'Elena Morales', title: 'Managing Partner', phone: '+14155550188', email: 'elena@pacificpeak.example', city: 'San Francisco', state: 'CA', country: 'US', tz: 'America/Los_Angeles', catIdx: 1, stage: 'Follow-up', assignee: rep2Id, note: 'California two-party consent jurisdiction.' },
      { company: 'Apex Mutual Advisors', name: 'Jonathan Blake', title: 'Principal Broker', phone: '+12125550162', email: 'jblake@apexmutual.example', city: 'New York', state: 'NY', country: 'US', tz: 'America/New_York', catIdx: 2, stage: 'New', assignee: null, note: 'Shared inbound inquiry.' },
      { company: 'Thames Commercial Build', name: 'Hannah Gallagher', title: 'Head of Growth', phone: '+442079460331', email: 'hannah@thamesbuild.example', city: 'London', state: 'LDN', country: 'GB', tz: 'Europe/London', catIdx: 3, stage: 'Meeting', assignee: rep1Id, note: 'UK + US multi-provider routing.' },
      { company: 'Maple Leaf Solar', name: 'Benoit Tremblay', title: 'VP Sales', phone: '+14165550139', email: 'benoit@mapleleafsolar.example', city: 'Toronto', state: 'ON', country: 'CA', tz: 'America/Toronto', catIdx: 0, stage: 'Qualified', assignee: rep2Id, note: 'Expanding outbound team.' },
      { company: 'Hanseatic Property Group', name: 'Lukas Weber', title: 'Operations Lead', phone: '+493012345678', email: 'l.weber@hanseatic.example', city: 'Berlin', state: 'BE', country: 'DE', tz: 'Europe/Berlin', catIdx: 3, stage: 'New', assignee: null, note: 'Strict German GDPR recording rules.' },
      { company: 'Southern Cross Builders', name: 'Rachel Nguyen', title: 'General Manager', phone: '+61298765432', email: 'rachel@southerncross.example', city: 'Sydney', state: 'NSW', country: 'AU', tz: 'Australia/Sydney', catIdx: 3, stage: 'Contacted', assignee: rep1Id, note: 'Ask about compliance verification.' },
      { company: 'Redwood Realty Partners', name: 'Tyler Dawson', title: 'Team Lead', phone: '+13035550129', email: 'tyler@redwoodrealty.example', city: 'Denver', state: 'CO', country: 'US', tz: 'America/Denver', catIdx: 2, stage: 'New', assignee: null, note: 'Follow-up tracking.' },
    ];

    const contacts: Contact[] = contactSeeds.map((s) => ({
      id: `cnt_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId: wsId,
      company: s.company,
      name: s.name,
      jobTitle: s.title,
      phoneRaw: s.phone,
      phoneE164: s.phone,
      mobileRaw: '',
      mobileE164: null,
      additionalNumbers: [],
      email: s.email,
      city: s.city,
      state: s.state,
      country: s.country,
      timezone: s.tz,
      website: `https://${s.company.toLowerCase().replace(/[^a-z0-9]/g, '')}.example`,
      linkedinUrl: '',
      categoryId: categories[s.catIdx].id,
      categoryNameSnapshot: categories[s.catIdx].name,
      stage: s.stage,
      assignedUserId: s.assignee,
      sharedNotes: [{ id: `note_${crypto.randomUUID().slice(0, 6)}`, authorUserId: adminId, authorName: admin.name, text: s.note, createdAt: iso }],
      lastContactedAt: s.recentHoursAgo ? new Date(now.getTime() - s.recentHoursAgo * 3600_000).toISOString() : null,
      archived: false,
      createdAt: iso,
      updatedAt: iso,
    }));

    const suppressionEntries: SuppressionEntry[] = [
      {
        id: `sup_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: wsId,
        phoneE164: '+18005550199',
        reason: 'ASKED_NOT_TO_CALL',
        note: 'Prospect requested opt-out.',
        addedByUserId: rep1Id,
        addedByName: rep1.name,
        externalLegalBlock: false,
        active: true,
        removedByUserId: null,
        removedReason: null,
        removedAt: null,
        createdAt: new Date(now.getTime() - 72 * 3600_000).toISOString(),
      },
    ];

    const calls: CallRecord[] = [];
    const outcomes: CallRecord['outcome'][] = ['meeting_booked', 'talked_no_booking', 'voicemail', 'no_answer', 'gatekeeper', 'callback'];
    for (let i = 0; i < 12; i++) {
      const caller = i % 3 === 0 ? admin : i % 3 === 1 ? rep1 : rep2;
      const contact = contacts[i % contacts.length];
      const cid = callerIds[i % callerIds.length];
      const outcome = outcomes[i % outcomes.length];
      const started = new Date(now.getTime() - (i + 1) * 3600_000);
      const dur = outcome === 'no_answer' ? 0 : 120;
      const ended = new Date(started.getTime() + dur * 1000);

      calls.push({
        id: `call_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: wsId,
        reservationId: null,
        direction: 'outbound',
        userId: caller.id,
        userName: caller.name,
        userNameSnapshot: caller.name,
        contactId: contact.id,
        contactName: contact.name,
        contactNameSnapshot: contact.name,
        companyName: contact.company,
        companyNameSnapshot: contact.company,
        categoryId: contact.categoryId,
        categoryNameSnapshot: contact.categoryNameSnapshot ?? null,
        callerIdId: cid.id,
        callerIdE164: cid.phoneE164,
        providerId: cid.providerId,
        providerConnectionId: cid.providerConnectionId,
        providerCallId: `${cid.providerId}_test_${i}`,
        destinationE164: contact.phoneE164,
        destinationCountry: contact.country,
        status: outcome === 'no_answer' ? 'missed' : outcome === 'voicemail' ? 'voicemail' : 'completed',
        statusHistory: [
          { status: 'authorized', source: 'backend', at: started.toISOString() },
          { status: 'completed', source: 'webhook', at: ended.toISOString() },
        ],
        startedAt: started.toISOString(),
        answeredAt: dur > 0 ? new Date(started.getTime() + 4000).toISOString() : null,
        endedAt: ended.toISOString(),
        durationSeconds: dur,
        outcome,
        privateNotes: `Private note #${i + 1}`,
        estimatedRatePerMinuteUsd: 0.018,
        heldAmountUsd: 0.27,
        actualCostUsd: Number(((dur / 60) * 0.018).toFixed(4)),
        billedReconciled: true,
        recording:
          dur > 60
            ? {
                id: `rec_${crypto.randomUUID().slice(0, 6)}`,
                providerRecordingId: `pr_${i}`,
                controlId: `ctrl_${i}`,
                status: 'completed',
                durationSeconds: dur - 5,
                format: 'wav',
                channels: 'dual',
                hasRealAudio: false,
                startedAt: started.toISOString(),
                segments: [],
                events: [],
                retentionExpiresAt: new Date(started.getTime() + 90 * 86400_000).toISOString(),
                createdAt: started.toISOString(),
                stoppedConfirmedAt: ended.toISOString(),
                deletedAt: null,
              }
            : null,
        consent: null,
        callbackRoutingReason: null,
        deletedAt: null,
        createdAt: started.toISOString(),
        updatedAt: ended.toISOString(),
      });
    }

    const scripts: CallScript[] = [admin, rep1, rep2].map((u) => ({
      id: `scr_${crypto.randomUUID().slice(0, 8)}`,
      workspaceId: wsId,
      ownerUserId: u.id,
      title: `${u.name} Intro Script`,
      categoryId: categories[0].id,
      opening: `Hi {{name}}, this is ${u.name}.`,
      sections: [{ title: 'Discovery', content: 'Understand needs.', prompts: ['What is your timeline?'] }],
      objections: [{ trigger: 'Busy', response: 'Happy to schedule a quick callback.' }],
      closing: 'Does Thursday work?',
      archived: false,
      createdAt: iso,
      updatedAt: iso,
    }));

    const targets: TargetRecord[] = [
      { id: `tgt_${crypto.randomUUID().slice(0, 6)}`, workspaceId: wsId, scope: 'team', userId: null, period: 'daily', callTarget: 110, meetingTarget: 8, updatedAt: iso },
    ];

    await tx.workspace.create({
      data: {
        id: workspace.id,
        name: workspace.name,
        type: workspace.type,
        ownerUserId: workspace.ownerUserId,
        outboundSuspended: workspace.outboundSuspended,
        outboundSuspendedReason: workspace.outboundSuspendedReason,
        settingsJson: asJson(workspace.settings),
        companyProfileJson: asNullableJson(workspace.companyProfile),
        createdAt: now,
        updatedAt: now,
      },
    });

    await tx.user.createMany({
      data: [admin, rep1, rep2].map((u) => ({
        ...u,
        createdAt: toDate(u.createdAt),
        updatedAt: toDate(u.updatedAt),
        deletedAt: toDateOrNull(u.deletedAt),
      })),
    });

    await tx.providerConnection.createMany({
      data: providers.map((p) => ({
        id: p.id,
        workspaceId: p.workspaceId,
        providerId: p.providerId,
        displayName: p.displayName,
        mode: p.mode,
        enabled: p.enabled,
        status: p.status,
        encryptedCredentials: p.encryptedCredentials,
        credentialFieldsConfigured: p.credentialFieldsConfigured,
        webhookUrlPath: p.webhookUrlPath,
        answerUrlPath: p.answerUrlPath ?? `${p.webhookUrlPath}/answer`,
        voiceCapabilitiesJson: asNullableJson(p.voiceCapabilitiesJson ?? null),
        providerSpendCapUsd: p.providerSpendCapUsd,
        geoPermissionsConfigured: p.geoPermissionsConfigured,
        lastVerifiedAt: toDateOrNull(p.lastVerifiedAt),
        lastError: p.lastError,
        createdAt: now,
        updatedAt: now,
      })),
    });

    await tx.callerIdNumber.createMany({
      data: callerIds.map((c) => ({
        id: c.id,
        workspaceId: c.workspaceId,
        providerConnectionId: c.providerConnectionId,
        providerId: c.providerId,
        phoneE164: c.phoneE164,
        label: c.label,
        country: c.country,
        numberType: c.numberType,
        providerNumberSid: c.providerNumberSid ?? null,
        webhookConfigured: c.webhookConfigured ?? false,
        voiceCapabilitiesJson: asNullableJson(c.voiceCapabilitiesJson ?? null),
        inboundCapable: c.inboundCapable,
        outboundCapable: c.outboundCapable,
        approvedForOutbound: c.approvedForOutbound,
        approvedByUserId: c.approvedByUserId,
        approvedAt: toDateOrNull(c.approvedAt),
        status: c.status,
        isSharedPool: c.isSharedPool,
        assignedUserIds: c.assignedUserIds,
        permittedCountries: c.permittedCountries,
        providerPermittedCountries: c.providerPermittedCountries,
        rateVerified: c.rateVerified,
        createdAt: now,
        updatedAt: now,
      })),
    });

    await tx.recordingPolicy.createMany({
      data: createDefaultRecordingPolicies(wsId).map((p) => ({
        ...p,
        updatedAt: toDate(p.updatedAt),
      })),
    });

    await tx.category.createMany({
      data: categories.map((c) => ({
        ...c,
        createdAt: toDate(c.createdAt),
        updatedAt: toDate(c.updatedAt),
      })),
    });

    await tx.contact.createMany({
      data: contacts.map((c) => ({
        id: c.id,
        workspaceId: c.workspaceId,
        company: c.company,
        name: c.name,
        jobTitle: c.jobTitle,
        phoneRaw: c.phoneRaw,
        phoneE164: c.phoneE164,
        mobileRaw: c.mobileRaw,
        mobileE164: c.mobileE164,
        additionalNumbers: c.additionalNumbers,
        email: c.email,
        city: c.city,
        state: c.state,
        country: c.country,
        timezone: c.timezone,
        website: c.website,
        linkedinUrl: c.linkedinUrl,
        categoryId: c.categoryId,
        categoryNameSnapshot: c.categoryNameSnapshot ?? null,
        stage: c.stage,
        assignedUserId: c.assignedUserId,
        sharedNotesJson: asJson(c.sharedNotes),
        lastContactedAt: toDateOrNull(c.lastContactedAt),
        archived: c.archived,
        createdAt: now,
        updatedAt: now,
      })),
    });

    await tx.suppressionEntry.createMany({
      data: suppressionEntries.map((s) => ({
        ...s,
        removedAt: toDateOrNull(s.removedAt),
        createdAt: toDate(s.createdAt),
      })),
    });

    await tx.call.createMany({
      data: calls.map((c) => ({
        id: c.id,
        workspaceId: c.workspaceId,
        reservationId: c.reservationId,
        direction: c.direction,
        userId: c.userId,
        userName: c.userName,
        userNameSnapshot: c.userNameSnapshot ?? null,
        contactId: c.contactId,
        contactName: c.contactName,
        contactNameSnapshot: c.contactNameSnapshot ?? null,
        companyName: c.companyName,
        companyNameSnapshot: c.companyNameSnapshot ?? null,
        categoryId: c.categoryId,
        categoryNameSnapshot: c.categoryNameSnapshot ?? null,
        callerIdId: c.callerIdId,
        callerIdE164: c.callerIdE164,
        providerId: c.providerId,
        providerConnectionId: c.providerConnectionId,
        providerCallId: c.providerCallId,
        destinationE164: c.destinationE164,
        destinationCountry: c.destinationCountry,
        status: c.status,
        statusHistoryJson: asJson(c.statusHistory),
        startedAt: toDate(c.startedAt),
        answeredAt: toDateOrNull(c.answeredAt),
        endedAt: toDateOrNull(c.endedAt),
        durationSeconds: c.durationSeconds,
        outcome: c.outcome,
        privateNotes: c.privateNotes,
        estimatedRatePerMinuteUsd: c.estimatedRatePerMinuteUsd,
        heldAmountUsd: c.heldAmountUsd,
        actualCostUsd: c.actualCostUsd,
        billedReconciled: c.billedReconciled,
        recordingJson: asNullableJson(c.recording),
        consentJson: asNullableJson(c.consent),
        callbackRoutingReason: c.callbackRoutingReason ?? null,
        deletedAt: toDateOrNull(c.deletedAt),
        createdAt: toDate(c.createdAt),
        updatedAt: toDate(c.updatedAt),
      })),
    });

    await tx.callScript.createMany({
      data: scripts.map((s) => ({
        id: s.id,
        workspaceId: s.workspaceId,
        ownerUserId: s.ownerUserId,
        title: s.title,
        categoryId: s.categoryId,
        opening: s.opening,
        sections: asJson(s.sections),
        objections: asJson(s.objections),
        closing: s.closing,
        archived: s.archived,
        createdAt: now,
        updatedAt: now,
      })),
    });

    await tx.target.createMany({
      data: targets.map((t) => ({
        ...t,
        updatedAt: toDate(t.updatedAt),
      })),
    });

    await tx.auditLog.create({
      data: {
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: wsId,
        actorUserId: adminId,
        actorName: admin.name,
        actorRole: 'ADMIN',
        action: 'test.workspace_created',
        resourceType: 'workspace',
        resourceId: wsId,
        metadataJson: asJson({ providersCount: 5, callerIdsCount: callerIds.length }),
        requestContext: 'unit-test-fixture',
        createdAt: now,
      },
    });

    return { workspace, admin, users: [admin, rep1, rep2] };
  });
}
