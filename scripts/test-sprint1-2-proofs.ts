import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildClientMeetingBriefs,
  deduplicateEntries,
  extractNumericSignature,
  formatClientBriefAsMarkdown,
  solveQuerySymbolically,
} from '../src/lib/neuro-symbolic';
import { makeDeterministicUuid } from '../src/lib/local-runtime/local-brain-client';
import {
  getNeocortexPaths,
  getSnapshotById,
  listSnapshots,
} from '../src/lib/server/neocortex-manager';
import {
  cancelStripeSubscription,
  getPlanEntitlements,
  resolveUserIdFromStripeEventObject,
  verifyStripeWebhookSignature,
} from '../src/lib/server/billing';
import { POST as billingWebhookPost } from '../src/app/api/billing/webhook/route';
import { isVerbatimSubstring } from '../src/lib/server/brief-extractor';
import { matchCalendarEventsToBriefs } from '../src/lib/server/google-calendar';
import { buildPreCallDigestEmail } from '../src/lib/server/pre-call-email';
import {
  decryptSecretToken,
  encryptSecretToken,
} from '../src/lib/server/token-crypto';
import {
  checkRateLimit,
  enforceRateLimitResponse,
} from '../src/lib/server/rate-limit';

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`✅ ${name}`);
}

async function main() {
  console.log('🧪 Running Sprint 1–7 Data Integrity, Security, Briefs & Billing Proof Suite...\n');

  // 1. Numeric-safe deduplication (reviewer's exact failing cases!)
  await check('deduplicateEntries NEVER merges "66 kg" and "68 kg" 1 day apart', () => {
    assert.equal(extractNumericSignature('My weight this morning is 66 kg'), '66');
    assert.equal(extractNumericSignature('My weight this morning is 68 kg'), '68');
    const res = deduplicateEntries([
      { id: 'w1', raw_text: 'My weight this morning is 66 kg', event_date: '2026-12-20', entered_at: '2026-12-20T07:00:00Z' },
      { id: 'w2', raw_text: 'My weight this morning is 68 kg', event_date: '2026-12-21', entered_at: '2026-12-21T07:00:00Z' },
    ]);
    assert.equal(res.duplicateEntryIds.size, 0);
    assert.equal(res.canonicalEntries.length, 2);
  });

  await check('deduplicateEntries NEVER merges "Ran 5 km" and "Ran 9 km" 1 day apart', () => {
    const res = deduplicateEntries([
      { id: 'r1', raw_text: 'Ran 5 km before breakfast', event_date: '2026-12-20', entered_at: '2026-12-20T07:00:00Z' },
      { id: 'r2', raw_text: 'Ran 9 km before breakfast', event_date: '2026-12-21', entered_at: '2026-12-21T07:00:00Z' },
    ]);
    assert.equal(res.duplicateEntryIds.size, 0);
    assert.equal(res.canonicalEntries.length, 2);
  });

  await check('deduplicateEntries STILL catches genuine retry duplicates & excludes archived entries', () => {
    const res = deduplicateEntries([
      { id: 'd1', raw_text: 'Ooty Day 1: Drove through Bandipur with parents and stayed at Sterling Resort.', event_date: '2026-10-02', entered_at: '2026-10-02T12:00:00Z', status: 'committed' },
      { id: 'd2', raw_text: 'Ooty Day 1: Drove through Bandipur with parents and stayed at Sterling Resort.', event_date: '2026-10-02', entered_at: '2026-10-02T12:01:00Z', status: 'committed' },
      { id: 'd3', raw_text: 'Oct 2: Ooty Day 1: Drove through Bandipur with parents and stayed at Sterling Resort.', event_date: '2026-10-03', entered_at: '2026-10-03T08:00:00Z', status: 'committed' },
      { id: 'arch1', raw_text: 'Archived old duplicate entry', event_date: '2026-10-04', entered_at: '2026-10-04T08:00:00Z', status: 'archived' },
    ]);
    assert.equal(res.canonicalEntries.length, 1);
    assert.equal(res.duplicateEntryIds.size, 2);
  });

  // 2. Deterministic RFC 4122 UUIDs for idempotent offline->cloud sync
  await check('makeDeterministicUuid emits valid, idempotent RFC 4122 UUIDs', () => {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const a1 = makeDeterministicUuid('local:ent', 'Sarah Chen');
    const a2 = makeDeterministicUuid('local:ent', 'Sarah Chen');
    const b1 = makeDeterministicUuid('local:ent', 'Marcus Vance');
    assert.match(a1, uuidRe);
    assert.equal(a1, a2);
    assert.notEqual(a1, b1);
  });

  // 3. >500-entry recall proof (620 entries)
  await check('Symbolic recall handles >500 entries (entry #615 weight retrieved accurately)', () => {
    const entries = Array.from({ length: 620 }, (_, i) => {
      const d = new Date(Date.UTC(2025, 0, 1) + i * 86400000).toISOString().slice(0, 10);
      return {
        id: `e-${i}`,
        raw_text:
          i === 614
            ? 'Morning check-in: my weight today is 71.2 kg after travelling.'
            : `Daily reflection log number ${i + 1}: reviewed notes and planned tomorrow.`,
        event_date: d,
        entered_at: `${d}T09:00:00Z`,
      };
    });
    const ans = solveQuerySymbolically({
      query: 'What is my latest weight?',
      entries,
      userName: 'Alex',
      speakAsMe: true,
    });
    assert.equal(ans.solved, true);
    assert.match(ans.answer, /71\.2/);
  });

  // 4. Pre-Call Client Brief engine proof
  await check('buildClientMeetingBriefs produces Last Discussed, Open Promises, What Changed & Verbatim Receipts', () => {
    const refDate = new Date('2026-12-26T10:00:00Z');
    const payload = buildClientMeetingBriefs({
      referenceDate: refDate,
      userName: 'Dheeraj',
      entries: [
        {
          id: 'n1',
          event_date: '2026-12-01',
          entered_at: '2026-12-01T10:00:00Z',
          raw_text:
            'Coaching call with Sarah Chen (Founder at Northstar AI). ARR is $45k, team size is 8, runway is 11 months. I promised to send her my B2B onboarding checklist before next call.',
        },
        {
          id: 'n2',
          event_date: '2026-12-24',
          entered_at: '2026-12-24T10:00:00Z',
          raw_text:
            'Follow-up sync with Sarah Chen. Sent the B2B onboarding checklist earlier. ARR grew to $62k, team size is 11, runway is 14 months. Next call with Sarah Chen in 4 days — I need to review her VP Engineering scorecard.',
        },
        {
          id: 'n3',
          event_date: '2026-12-15',
          entered_at: '2026-12-15T10:00:00Z',
          raw_text:
            'Strategy session with Marcus Vance (Ridgeway Capital). Budget is $8k/mo. I will draft the executive summary outline by Friday.',
        },
      ],
    });

    assert.equal(payload.totalClients, 2);
    // Sarah Chen has upcoming call in 2 days (logged Dec 24 + 4d = Dec 28) -> sorted #1
    const sarah = payload.briefs[0];
    assert.equal(sarah.clientName, 'Sarah Chen');
    assert.ok(sarah.nextMeeting, 'Expected upcoming call detected for Sarah Chen');
    assert.equal(sarah.nextMeeting?.dueDate, '2026-12-28');
    assert.equal(sarah.lastDiscussed?.date, '2026-12-24');
    // Fulfilled onboarding checklist promise is filtered out; VP Eng scorecard stays open
    assert.equal(sarah.openPromises.length, 1);
    assert.match(sarah.openPromises[0].text, /VP Engineering scorecard/i);
    // 3 metric deltas tracked (ARR, Team Size, Runway)
    assert.ok(sarah.whatChanged.length >= 3);
    assert.ok(sarah.whatChanged.some((c) => c.metric.includes('ARR') && c.deltaLabel === '+17k'));
    assert.ok(sarah.whatChanged.some((c) => c.metric === 'Team Size' && c.deltaLabel === '+3'));
    assert.equal(sarah.receipts.length, 2);

    const md = formatClientBriefAsMarkdown(sarah);
    assert.match(md, /# Brief — Sarah Chen/);
    assert.match(md, /## Open Promises/);
    assert.match(md, /## What Changed/);
    assert.match(md, /## Source Receipts/);
  });

  // 4b. Adversarial messy real-world coaching notes proof (the exact 5 notes that failed in review!)
  await check('Adversarial coaching notes pass: Raj Patel merge, Jan 4 rollover, ARR/burn deltas, David, Elena, zero New York noise', () => {
    const res = buildClientMeetingBriefs({
      userName: 'Dheeraj',
      referenceDate: new Date('2026-12-26T10:00:00Z'),
      entries: [
        {
          id: 'c1',
          event_date: '2026-12-01',
          entered_at: '2026-12-01T10:00:00Z',
          raw_text:
            'Spoke to Raj about Series A. He is burnt out and thinking of letting his CTO go before Q1. Revenue went from 1.2M to 1.4M ARR, burning 180k/mo. Told him I would intro him to my recruiter Maya by Tuesday.',
        },
        {
          id: 'c2',
          event_date: '2026-12-18',
          entered_at: '2026-12-18T10:00:00Z',
          raw_text:
            'Quick catchup with Raj Patel. Made the Maya intro last week. He decided to keep the CTO and hire a VP Eng instead. Burn is down to 140k/mo, ARR now 1.55M. Next check-in on Jan 4.',
        },
        {
          id: 'c3',
          event_date: '2026-12-10',
          entered_at: '2026-12-10T10:00:00Z',
          raw_text:
            'Had coffee with Elena. Her board is pushing for enterprise pivot. She wants to raise prices 30% in Feb. I should send her the pricing framework doc.',
        },
        {
          id: 'c4',
          event_date: '2026-12-20',
          entered_at: '2026-12-20T10:00:00Z',
          raw_text: 'Met with Board Member David about Acme. Good talk. He asked for 3 references.',
        },
        {
          id: 'c5',
          event_date: '2026-12-22',
          entered_at: '2026-12-22T10:00:00Z',
          raw_text: 'Call with New York client. Discussed Q1 roadmap and hiring.',
        },
      ],
    });

    const names = res.briefs.map((b) => b.clientName);
    assert.ok(names.includes('Raj Patel'), 'Expected Raj + Raj Patel merged into Raj Patel');
    assert.ok(names.includes('Elena'), 'Expected Elena from "Had coffee with Elena"');
    assert.ok(names.includes('David'), 'Expected David from "Board Member David"');
    assert.ok(!names.some((n) => /New York/i.test(n)), 'Must NEVER create fake New York client');

    const raj = res.briefs.find((b) => b.clientName === 'Raj Patel')!;
    assert.equal(raj.totalNotes, 2);
    assert.notEqual(raj.roleOrOrg, 'Series A.');
    assert.equal(raj.nextMeeting?.dueDate, '2027-01-04');
    assert.equal(raj.openPromises.length, 0);
    assert.equal(raj.resolvedPromises.length, 1);
    assert.ok(raj.whatChanged.some((c) => c.metric.includes('ARR') && c.deltaLabel === '+350k'));
    assert.ok(raj.whatChanged.some((c) => c.metric === 'Monthly Burn' && c.deltaLabel === '-40k'));

    const david = res.briefs.find((b) => b.clientName === 'David')!;
    assert.equal(david.roleOrOrg, 'Board Member');
    assert.ok(david.openPromises.some((p) => /3 references/i.test(p.text)));

    const elena = res.briefs.find((b) => b.clientName === 'Elena')!;
    assert.ok(elena.openPromises.some((p) => /pricing framework doc/i.test(p.text)));
  });

  // 4c. Manual controls, substring guard, Calendar matching & Pre-Call Email builder
  await check('Manual client/promise overrides, LLM substring guard, Calendar matcher & Pre-Call Email HTML work cleanly', () => {
    const manualRes = buildClientMeetingBriefs({
      userName: 'Dheeraj',
      referenceDate: new Date('2026-12-26T10:00:00Z'),
      entities: [{ id: 'ent-zara', name: 'Zara Lin', type: 'person', props: { is_client: true, role_or_org: 'CFO, Orbit' } }],
      entries: [
        { id: 'unmatched-1', event_date: '2026-12-25', entered_at: '2026-12-25T10:00:00Z', raw_text: 'Reviewed Q4 board deck. I will send revised forecast Monday.' },
      ],
      manualNoteClients: { 'unmatched-1': 'Zara Lin' },
    });
    assert.equal(manualRes.briefs.length, 1);
    assert.equal(manualRes.briefs[0].clientName, 'Zara Lin');
    assert.equal(manualRes.briefs[0].totalNotes, 1);
    const pId = manualRes.briefs[0].openPromises[0].id;

    // Resolving promise manually moves it to resolvedPromises
    const afterResolve = buildClientMeetingBriefs({
      userName: 'Dheeraj',
      referenceDate: new Date('2026-12-26T10:00:00Z'),
      entities: [{ id: 'ent-zara', name: 'Zara Lin', type: 'person', props: { is_client: true } }],
      entries: [
        { id: 'unmatched-1', event_date: '2026-12-25', entered_at: '2026-12-25T10:00:00Z', raw_text: 'Reviewed Q4 board deck. I will send revised forecast Monday.' },
      ],
      manualNoteClients: { 'unmatched-1': 'Zara Lin' },
      resolvedPromiseIds: [pId],
    });
    assert.equal(afterResolve.briefs[0].openPromises.length, 0);
    assert.equal(afterResolve.briefs[0].resolvedPromises.length, 1);

    // Substring quote verifier rejects hallucinated LLM quotes
    assert.equal(isVerbatimSubstring('ARR grew to $62k this quarter.', 'ARR grew to $62k'), true);
    assert.equal(isVerbatimSubstring('ARR grew to $62k this quarter.', 'ARR grew to $95k'), false);

    // Google Calendar attendee/title matcher
    const matched = matchCalendarEventsToBriefs(
      [
        {
          externalId: 'g1',
          title: 'Weekly Executive Sync',
          startAt: '2026-12-27T15:00:00Z',
          endAt: '2026-12-27T15:45:00Z',
          attendees: [{ email: 'zara.lin@orbit.io', name: 'Zara Lin' }],
          description: null,
        },
        {
          externalId: 'g2',
          title: 'Dentist Appointment',
          startAt: '2026-12-28T10:00:00Z',
          endAt: null,
          attendees: [],
          description: null,
        },
      ],
      manualRes.briefs
    );
    assert.equal(matched[0].matchedClientName, 'Zara Lin');
    assert.equal(matched[1].matchedClientName, null);

    // Pre-Call Email HTML & Text digest builder
    const email = buildPreCallDigestEmail({
      userName: 'Dheeraj',
      briefs: manualRes.briefs,
      appOrigin: 'https://exocortex.example',
      mode: 'pre_call',
    });
    assert.match(email.subject, /Pre-Call Brief: Zara Lin/);
    assert.match(email.html, /https:\/\/exocortex\.example\/brief\?client=Zara%20Lin/);
    assert.match(email.text, /revised forecast Monday/);
  });

  // 4d. Billing entitlements & cancel-on-account-deletion Stripe API proof
  await check('Free vs Pro entitlements & Stripe subscription cancellation on account deletion work cleanly', async () => {
    const freeEnt = getPlanEntitlements('free');
    const proEnt = getPlanEntitlements('pro');
    assert.equal(freeEnt.maxCloudNotes, 50);
    assert.equal(freeEnt.googleCalendarSync, false);
    assert.equal(proEnt.maxCloudNotes, null);
    assert.equal(proEnt.googleCalendarSync, true);

    const prevKey = process.env.STRIPE_SECRET_KEY;
    try {
      process.env.STRIPE_SECRET_KEY = 'sk_test_mock_cancel';
      let calledUrl = '';
      let calledMethod = '';
      const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
        calledUrl = String(url);
        calledMethod = String(init?.method || 'GET');
        return new Response(JSON.stringify({ id: 'sub_123', status: 'canceled' }), { status: 200 });
      }) as typeof fetch;

      const cancelRes = await cancelStripeSubscription('sub_123', mockFetch);
      assert.equal(cancelRes.canceled, true);
      assert.equal(calledMethod, 'DELETE');
      assert.equal(calledUrl, 'https://api.stripe.com/v1/subscriptions/sub_123');
    } finally {
      if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
      else process.env.STRIPE_SECRET_KEY = prevKey;
    }
  });

  // 5. Two-tenant Neocortex filesystem isolation proof
  await check('Neocortex snapshots are strictly isolated per userId on disk and in manifest ownership', () => {
    const userA = 'test-tenant-alpha-1111';
    const userB = 'test-tenant-beta-2222';
    const pathsA = getNeocortexPaths(userA);
    const pathsB = getNeocortexPaths(userB);

    const snapADir = path.join(pathsA.snapshotsDir, 'snap-alpha-v1');
    const snapBDir = path.join(pathsB.snapshotsDir, 'snap-beta-v1');
    const forgedDir = path.join(pathsA.snapshotsDir, 'snap-forged-owner');

    try {
      fs.mkdirSync(snapADir, { recursive: true });
      fs.mkdirSync(snapBDir, { recursive: true });
      fs.mkdirSync(forgedDir, { recursive: true });

      fs.writeFileSync(
        path.join(snapADir, 'manifest.json'),
        JSON.stringify({ id: 'snap-alpha-v1', ownerUserId: userA, version: 1, baseModel: 'test' })
      );
      fs.writeFileSync(path.join(snapADir, 'adapters.safetensors'), 'alpha-bytes');

      fs.writeFileSync(
        path.join(snapBDir, 'manifest.json'),
        JSON.stringify({ id: 'snap-beta-v1', ownerUserId: userB, version: 1, baseModel: 'test' })
      );
      fs.writeFileSync(path.join(snapBDir, 'adapters.safetensors'), 'beta-bytes');

      // Even if a manifest inside userA's directory carries userB as owner, it must be rejected
      fs.writeFileSync(
        path.join(forgedDir, 'manifest.json'),
        JSON.stringify({ id: 'snap-forged-owner', ownerUserId: userB, version: 2, baseModel: 'test' })
      );
      fs.writeFileSync(path.join(forgedDir, 'adapters.safetensors'), 'forged-bytes');

      const listA = listSnapshots(userA);
      const listB = listSnapshots(userB);
      assert.deepEqual(listA.map((s) => s.id), ['snap-alpha-v1']);
      assert.deepEqual(listB.map((s) => s.id), ['snap-beta-v1']);

      assert.ok(getSnapshotById('snap-alpha-v1', userA));
      assert.equal(getSnapshotById('snap-beta-v1', userA), null);
      assert.equal(getSnapshotById('snap-alpha-v1', userB), null);
      assert.equal(getSnapshotById('snap-forged-owner', userA), null);
    } finally {
      fs.rmSync(pathsA.userBase, { recursive: true, force: true });
      fs.rmSync(pathsB.userBase, { recursive: true, force: true });
    }
  });

  // 6. Stripe webhook HMAC-SHA256 verification & fail-closed route behavior
  await check('Stripe HMAC webhook verification accepts valid signature & rejects tampered/expired ones', async () => {
    const secret = 'whsec_test_123456789';
    const body = JSON.stringify({ type: 'ping', data: { object: {} } });
    const now = 1798000000;
    const validSig = crypto
      .createHmac('sha256', secret)
      .update(`${now}.${body}`, 'utf8')
      .digest('hex');

    assert.equal(
      verifyStripeWebhookSignature(body, `t=${now},v1=${validSig}`, secret, 300, now + 10).valid,
      true
    );
    assert.equal(
      verifyStripeWebhookSignature(body + 'tampered', `t=${now},v1=${validSig}`, secret, 300, now + 10).valid,
      false
    );
    assert.equal(
      verifyStripeWebhookSignature(body, `t=${now - 500},v1=${validSig}`, secret, 300, now).valid,
      false
    );

    const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
    try {
      delete process.env.STRIPE_WEBHOOK_SECRET;
      const res503 = await billingWebhookPost(
        new Request('https://app.example/api/billing/webhook', { method: 'POST', body })
      );
      assert.equal(res503.status, 503);

      process.env.STRIPE_WEBHOOK_SECRET = secret;
      const res400 = await billingWebhookPost(
        new Request('https://app.example/api/billing/webhook', {
          method: 'POST',
          headers: { 'stripe-signature': `t=${Math.floor(Date.now() / 1000)},v1=deadbeef` },
          body,
        })
      );
      assert.equal(res400.status, 400);
    } finally {
      if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
      else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
    }
  });

  // 7. Confidentiality collision guard, honorifics, lowercase names, manual promises & hidden clients
  await check('Same-first-name collision guard isolates Sarah Chen vs Sarah Miller, routes ambiguous Sarah, preserves Dr. Mehta & lowercase rajesh', () => {
    const res = buildClientMeetingBriefs({
      userName: 'Dheeraj',
      referenceDate: new Date('2026-12-26T10:00:00Z'),
      entries: [
        {
          id: 'sc1',
          event_date: '2026-12-10',
          entered_at: '2026-12-10T10:00:00Z',
          raw_text: 'Call with Sarah Chen. ARR is $1.2M. Private Series B term sheet is confidential.',
        },
        {
          id: 'sm1',
          event_date: '2026-12-12',
          entered_at: '2026-12-12T10:00:00Z',
          raw_text: 'Coaching sync with Sarah Miller. Planning Q1 hiring budget of $200k.',
        },
        {
          id: 'sa1',
          event_date: '2026-12-15',
          entered_at: '2026-12-15T10:00:00Z',
          raw_text: 'Spoke to Sarah about board prep and executive offsites.',
        },
        {
          id: 'dm1',
          event_date: '2026-12-18',
          entered_at: '2026-12-18T10:00:00Z',
          raw_text: 'Checkup with Dr. Mehta. Blood pressure was 118/76. Follow up in 3 months.',
        },
        {
          id: 'rj1',
          event_date: '2026-12-20',
          entered_at: '2026-12-20T10:00:00Z',
          raw_text: 'quick call with rajesh about vendor pricing and contract renewal.',
        },
      ],
      manualPromises: [
        {
          id: 'mp-1',
          clientName: 'Sarah Chen',
          owner: 'you',
          text: 'Send revised Series B cap table walkthrough',
          date: '2026-12-25',
        },
      ],
      hiddenClientNames: ['Sarah Miller'],
    });

    const chen = res.briefs.find((b) => b.clientName === 'Sarah Chen');
    assert.ok(chen, 'Expected Sarah Chen brief');
    assert.equal(chen.totalNotes, 1, 'Sarah Chen must NEVER absorb Sarah Miller or ambiguous Sarah notes');
    assert.ok(
      !chen.receipts.some((r) => /Sarah Miller|board prep/i.test(r.quote)),
      'Confidentiality breach: Sarah Chen leaked another client note'
    );
    assert.ok(
      chen.openPromises.some((p) => /cap table walkthrough/i.test(p.text)),
      'Manual promise should appear on Sarah Chen brief'
    );

    assert.equal(
      res.briefs.some((b) => b.clientName === 'Sarah Miller'),
      false,
      'Hidden client Sarah Miller should be excluded from active briefs'
    );

    assert.equal(res.ambiguousNotes.length, 1, 'Ambiguous "Sarah" note must route to ambiguousNotes inbox');
    assert.equal(res.ambiguousNotes[0].entryId, 'sa1');
    assert.ok(res.ambiguousNotes[0].candidateClients.includes('Sarah Chen'));
    assert.ok(res.ambiguousNotes[0].candidateClients.includes('Sarah Miller'));

    assert.ok(res.briefs.some((b) => b.clientName === 'Dr. Mehta'), 'Honorific Dr. Mehta must be preserved intact');
    assert.ok(res.briefs.some((b) => b.clientName === 'Rajesh'), 'Lowercase "call with rajesh" must be captured as Rajesh');
  });

  // 8. AES-256-GCM OAuth token encryption proof
  await check('OAuth token crypto encrypts at rest (AES-256-GCM), rejects wrong key & tampering, supports legacy fallback', () => {
    const keyA = 'super-secret-calendar-key-alpha-32bytes';
    const keyB = 'different-wrong-key-beta-32bytes';
    const rawToken = 'ya29.a0AfH6SMBx_test_oauth_refresh_token_987654321';

    const encrypted = encryptSecretToken(rawToken, keyA);
    assert.ok(encrypted.startsWith('enc:v1:'), 'Encrypted token must use enc:v1: envelope');
    assert.equal(encrypted.includes(rawToken), false, 'Encrypted payload must never contain plaintext');
    assert.equal(decryptSecretToken(encrypted, keyA), rawToken);

    // Wrong key must fail authentication tag check
    assert.throws(() => decryptSecretToken(encrypted, keyB));

    // 1-byte tamper in ciphertext must fail GCM auth tag check
    const parts = encrypted.split(':');
    const lastChar = parts[4].slice(-1);
    parts[4] = parts[4].slice(0, -1) + (lastChar === 'a' ? 'b' : 'a');
    assert.throws(() => decryptSecretToken(parts.join(':'), keyA));

    // Legacy plaintext token transparently passes through during rolling upgrades
    assert.equal(decryptSecretToken('legacy_plaintext_token_abc', keyA), 'legacy_plaintext_token_abc');
  });

  // 9. Sliding-window rate limiter proof
  await check('Rate limiter allows up to limit and returns HTTP 429 + Retry-After on burst overflow', () => {
    const testKey = `proof-rate-limit-${Date.now()}`;
    assert.equal(checkRateLimit({ key: testKey, limit: 2, windowMs: 30_000 }).allowed, true);
    assert.equal(checkRateLimit({ key: testKey, limit: 2, windowMs: 30_000 }).allowed, true);
    const blocked = enforceRateLimitResponse({ key: testKey, limit: 2, windowMs: 30_000 });
    assert.ok(blocked, 'Expected 429 NextResponse once limit exceeded');
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('Retry-After')) >= 1);
  });

  // 10. Stripe webhook fallback user resolution proof (invoice.payment_failed without metadata.user_id)
  await check('resolveUserIdFromStripeEventObject falls back to user_subscriptions by subscription & customer ID', async () => {
    const mockAdmin = {
      from: () => ({
        select: () => ({
          eq: (col: string, val: string) => ({
            maybeSingle: async () => {
              if (col === 'stripe_subscription_id' && val === 'sub_live_999') {
                return { data: { user_id: 'user-from-sub-111' } };
              }
              if (col === 'stripe_customer_id' && val === 'cus_live_777') {
                return { data: { user_id: 'user-from-cus-222' } };
              }
              return { data: null };
            },
          }),
        }),
      }),
    } as any;

    const directUser = await resolveUserIdFromStripeEventObject(mockAdmin, {
      metadata: { user_id: 'user-direct-000' },
    });
    assert.equal(directUser, 'user-direct-000');

    const viaSub = await resolveUserIdFromStripeEventObject(mockAdmin, {
      subscription: 'sub_live_999',
      customer: 'cus_unknown',
    });
    assert.equal(viaSub, 'user-from-sub-111');

    const viaCustomer = await resolveUserIdFromStripeEventObject(mockAdmin, {
      subscription: 'sub_unknown',
      customer: 'cus_live_777',
    });
    assert.equal(viaCustomer, 'user-from-cus-222');
  });

  console.log(`\n🎉 ALL ${passed}/${passed} SPRINT 1–7 PROOF ASSERTIONS PASSED!`);
}

main().catch((err) => {
  console.error('❌ Proof suite failed:', err);
  process.exit(1);
});
