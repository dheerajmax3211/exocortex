/**
 * Launch-Readiness Test Suite (Pillars 1, 2, 3)
 *
 * Verifies:
 *   1. Zero-Knowledge AES-256-GCM Vault Encryption (.exocortex archive + sync envelopes + tamper rejection)
 *   2. Passive Life Importers (Apple Health export.xml -> Symbolic Solver, Calendar .ics, Photo EXIF bytes)
 *   3. Conflict-Safe Multi-Device Sync Last-Write-Wins resolution
 *
 * Run with: npx tsx scripts/test-launch-readiness.ts
 */

import assert from 'node:assert/strict';
import {
  decryptSyncPayload,
  decryptVaultSnapshot,
  encryptSyncPayload,
  encryptVaultSnapshot,
  EXOCORTEX_ARCHIVE_MAGIC,
  generateRecoveryKey,
} from '../src/lib/crypto/vault-crypto';
import {
  extractExifDateFromBytes,
  parseAppleHealthExport,
  parseIcsCalendarEvents,
} from '../src/lib/importers/passive-importers';
import { resolveEntryConflictLWW } from '../src/lib/storage/sync-engine';
import { solveQuerySymbolically } from '../src/lib/neuro-symbolic';
import type { PortableBrainSnapshot } from '../src/lib/storage/memory-store';

async function main() {
  console.log('\n🔐 Launch-Readiness Verification Suite (Crypto · Passive Importers · LWW Sync)\n');
  let passed = 0;
  const check = async (name: string, fn: () => Promise<void> | void) => {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  };

  // =========================================================================
  // 1. ZERO-KNOWLEDGE AES-256-GCM VAULT ENCRYPTION
  // =========================================================================
  console.log('Suite 1 · Zero-Knowledge AES-256-GCM Vault Encryption (.exocortex)');
  const key1 = generateRecoveryKey();
  const key2 = generateRecoveryKey();

  await check('Generates unique 256-bit recovery keys in 8 readable groups', () => {
    assert.match(key1, /^[0-9A-F]{4}(-[0-9A-F]{4}){7}$/);
    assert.notEqual(key1, key2);
  });

  const sampleSnapshot: PortableBrainSnapshot = {
    schemaVersion: 1,
    exportedAt: '2026-12-25T10:00:00.000Z',
    userName: 'Dheeraj',
    entries: [
      {
        id: 'e1',
        raw_text: 'Secret Ooty trip journal: weight 64.0 kg and salary ₹22L.',
        event_date: '2026-10-02',
        entered_at: '2026-10-02T12:00:00.000Z',
      },
    ],
    entities: [{ id: 'ent1', name: 'Ooty trip', type: 'event' }],
    edges: [{ id: 'ed1', src: 'me', dst: 'ent1', relation: 'experienced' }],
    facts: [{ id: 'f1', entity_id: 'me', key: 'weight', value: '64.0 kg' }],
  };

  const archive = await encryptVaultSnapshot(sampleSnapshot, key1, { iterations: 50_000 });

  await check('Ciphertext leaks ZERO plaintext (entries, weights, places invisible in archive)', () => {
    assert.equal(archive.magic, EXOCORTEX_ARCHIVE_MAGIC);
    assert.equal(archive.cipher, 'AES-256-GCM');
    const serialized = JSON.stringify(archive);
    assert.doesNotMatch(serialized, /Ooty|64\.0 kg|₹22L|Secret/i);
  });

  await check('Decrypts .exocortex archive bit-for-bit identically with correct recovery key', async () => {
    const restored = await decryptVaultSnapshot(archive, key1);
    assert.deepEqual(restored, sampleSnapshot);
  });

  await check('Rejects wrong passphrase cleanly via AES-256-GCM auth tag', async () => {
    await assert.rejects(() => decryptVaultSnapshot(archive, 'WRONG-PASS-1234'), /Incorrect vault passphrase/);
  });

  await check('Rejects 1-byte tampered ciphertext & tampered AAD cleanly', async () => {
    const tamperedCipher = {
      ...archive,
      ciphertextB64: archive.ciphertextB64.slice(0, -4) + 'AAAA',
    };
    await assert.rejects(() => decryptVaultSnapshot(tamperedCipher, key1), /Incorrect vault passphrase/);
    const tamperedAad = { ...archive, aad: 'EXOCORTEX_VAULT_V1:schema=999' };
    await assert.rejects(() => decryptVaultSnapshot(tamperedAad, key1), /Incorrect vault passphrase/);
  });

  await check('Sync delta envelope encrypt/decrypt round-trips cleanly & blocks wrong key', async () => {
    const env = await encryptSyncPayload({ raw_text: 'Private note', id: 'x1' }, key1, 'entries:x1', {
      iterations: 20_000,
    });
    assert.doesNotMatch(JSON.stringify(env), /Private note/);
    const plain = await decryptSyncPayload<{ raw_text: string; id: string }>(env, key1);
    assert.equal(plain.raw_text, 'Private note');
    await assert.rejects(() => decryptSyncPayload(env, key2), /Failed to decrypt/);
  });

  // =========================================================================
  // 2. PASSIVE LIFE IMPORTERS (APPLE HEALTH, CALENDAR .ICS, PHOTO EXIF)
  // =========================================================================
  console.log('\nSuite 2 · Passive Life Importers (Apple Health · Calendar .ics · Photo EXIF)');

  const mockAppleHealthXml = `<?xml version="1.0" encoding="UTF-8"?>
<HealthData locale="en_IN">
  <Record type="HKQuantityTypeIdentifierHeartRate" unit="count/min" startDate="2026-10-01 08:00:00 +0530" value="72"/>
  <Record type="HKQuantityTypeIdentifierStepCount" unit="count" startDate="2026-10-01 09:00:00 +0530" value="420"/>
  <Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-10-01 07:30:00 +0530" value="69.2"/>
  <Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-11-15 07:45:00 +0530" value="67.4"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" startDate="2026-11-14 23:00:00 +0530" endDate="2026-11-15 04:06:00 +0530" value="HKCategoryValueSleepAnalysisAsleepCore"/>
  <Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" duration="48" totalDistance="0" startDate="2026-10-12 18:10:00 +0530"/>
  <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="33" totalDistance="6.2" totalDistanceUnit="km" startDate="2026-10-14 06:30:00 +0530"/>
  <Workout workoutActivityType="HKWorkoutActivityTypeWalking" duration="4" totalDistance="0.2" startDate="2026-10-15 10:00:00 +0530"/>
</HealthData>`;

  const ahRes = parseAppleHealthExport(mockAppleHealthXml);
  await check('Apple Health parser filters heart-rate/micro-walk noise & feeds exact Symbolic Solver math', () => {
    assert.equal(ahRes.rawRecordsScanned, 8);
    assert.ok(ahRes.skippedNoise >= 3, 'Should filter HR, steps & <10min micro-walk');
    assert.equal(ahRes.memoriesGenerated, 5); // 2 weights + 1 short sleep (<6h) + 1 strength + 1 run

    const entries = ahRes.memories.map((m) => ({
      id: m.id,
      raw_text: m.text,
      event_date: m.eventDate,
      entered_at: `${m.eventDate}T08:00:00.000Z`,
    }));
    const wAns = solveQuerySymbolically({ query: 'What is my current weight?', entries });
    assert.equal(wAns.computedMeta?.latestValue, '67.4 kg');
    assert.equal(wAns.computedMeta?.arcDelta, -1.8);

    const runAns = solveQuerySymbolically({ query: 'How many runs did I do?', entries });
    assert.equal(runAns.computedMeta?.count, 1);
    assert.equal(runAns.computedMeta?.totalDist, 6.2);
  });

  const mockIcs = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
DTSTART;VALUE=DATE:20261110
DTEND;VALUE=DATE:20261114
SUMMARY:Goa Trip with Friends
LOCATION:Anjuna Beach, Goa
ATTENDEE;CN=Aarav:mailto:aarav@example.com
ATTENDEE;CN=Meera:mailto:meera@example.com
END:VEVENT
BEGIN:VEVENT
DTSTART:20261115T093000Z
DTEND:20261115T094500Z
SUMMARY:Daily Standup
END:VEVENT
BEGIN:VEVENT
DTSTART:20261120T190000Z
DTEND:20261120T210000Z
SUMMARY:Anniversary Dinner with Parents
LOCATION:Indiranagar
END:VEVENT
END:VCALENDAR`;

  const icsRes = parseIcsCalendarEvents(mockIcs);
  await check('Calendar .ics parser drops Daily Standup & keeps Goa 4-day inclusive trip + attendees', () => {
    assert.equal(icsRes.skippedNoise, 1);
    assert.equal(icsRes.memoriesGenerated, 2);
    const goa = icsRes.memories.find((m) => m.title.includes('Goa'));
    assert.ok(goa);
    assert.match(goa.text, /2026-11-10 to 2026-11-13/);
    assert.match(goa.text, /Aarav and Meera/);
  });

  await check('Zero-dependency Photo EXIF reader extracts exact capture date from raw JPEG bytes', () => {
    const mockJpegHeader = new TextEncoder().encode('\xff\xd8\xff\xe1Exif\x00\x00Apple iPhone 16 Pro 2026:10:02 18:42:11\x00');
    assert.equal(extractExifDateFromBytes(mockJpegHeader), '2026-10-02');
  });

  // =========================================================================
  // 3. CONFLICT-SAFE LAST-WRITE-WINS MULTI-DEVICE SYNC
  // =========================================================================
  console.log('\nSuite 3 · Conflict-Safe Multi-Device Sync (LWW)');
  await check('LWW preserves newer offline local edit & chooses richer text on exact timestamp tie', () => {
    const r1 = resolveEntryConflictLWW(
      { raw_text: 'Edited offline on plane', entered_at: '2026-12-25T14:00:00Z' },
      { raw_text: 'Older cloud version', entered_at: '2026-12-25T10:00:00Z' }
    );
    assert.equal(r1.winner, 'local');

    const r2 = resolveEntryConflictLWW(
      { raw_text: 'Short', entered_at: '2026-12-25T14:00:00Z' },
      { raw_text: 'Much more detailed remote edit', entered_at: '2026-12-25T14:00:00Z' }
    );
    assert.equal(r2.winner, 'remote');
  });

  console.log(`\n✅ ALL ${passed}/${passed} LAUNCH-READINESS VERIFICATIONS PASSED!\n`);
}

main().catch((err) => {
  console.error('\n❌ Launch-Readiness Verification FAILED:', err);
  process.exit(1);
});
