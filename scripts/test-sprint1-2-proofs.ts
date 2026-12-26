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
import { verifyStripeWebhookSignature } from '../src/lib/server/billing';
import { POST as billingWebhookPost } from '../src/app/api/billing/webhook/route';

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`✅ ${name}`);
}

async function main() {
  console.log('🧪 Running Sprint 1–6 Data Integrity, Security, Briefs & Billing Proof Suite...\n');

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
    assert.match(md, /# Pre-Call Brief — Sarah Chen/);
    assert.match(md, /## Open Promises/);
    assert.match(md, /## What Changed/);
    assert.match(md, /## Source Receipts/);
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

  console.log(`\n🎉 ALL ${passed}/${passed} SPRINT 1–6 PROOF ASSERTIONS PASSED!`);
}

main().catch((err) => {
  console.error('❌ Proof suite failed:', err);
  process.exit(1);
});
