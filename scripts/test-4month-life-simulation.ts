/**
 * Exocortex 120-Day (4-Month) Daily Life Simulation Stress Test
 *
 * Simulates 4 complete months of daily personal life (2026-09-01 → 2026-12-28)
 * inside an isolated temporary on-device SQLite vault (.exocortex/test-4month-sim.sqlite),
 * NEVER touching the user's real Supabase database.
 *
 * Tests all 10 neuro-symbolic, local-first storage, OS-AI bridge, and offline
 * notification scenarios end-to-end with strict ground-truth assertions.
 *
 * Run with: npx tsx scripts/test-4month-life-simulation.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCanonicalEpisodes,
  deduplicateEntries,
  extractAtomicClaims,
  findAssociativeResonance,
  runConsolidationAnalysis,
  solveQuerySymbolically,
  verifyResponseAgainstEvidence,
  type MemoryEntryRecord,
  type MemoryEntityRecord,
  type MemoryFactRecord,
} from '../src/lib/neuro-symbolic';
import { SqliteMemoryStore } from '../src/lib/storage/sqlite-store';
import { computeCompactLocalEmbedding } from '../src/lib/storage/local-embeddings';
import {
  computeOfflineNotifications,
  detectNativeCapabilities,
  phraseEvidenceWithBestLocalRuntime,
  type NativeBridgePlugin,
} from '../src/lib/native';

// ============================================================================
// 1. SYNTHETIC 4-MONTH DAILY LIFE GENERATOR (Sep 1, 2026 → Dec 28, 2026)
// ============================================================================

function addDaysIso(startIso: string, offsetDays: number): string {
  const d = new Date(`${startIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

interface SimulationGroundTruth {
  entries: MemoryEntryRecord[];
  entities: MemoryEntityRecord[];
  facts: MemoryFactRecord[];
  expectedRawCount: number;
  expectedCanonicalCount: number;
  expectedDuplicatesCount: number;
  expectedOctWorkouts: number;
  expectedTotalWorkouts: number;
  expectedTotalRuns: number;
  expectedTotalRunKm: number;
  expectedAaravMeetings: number;
}

function buildFourMonthLifeDataset(): SimulationGroundTruth {
  const startIso = '2026-09-01';
  const totalDays = 119; // Sep 1 (day 0) -> Dec 28 (day 118)

  // Ground-truth schedule sets
  const septWorkouts = new Set([
    '2026-09-01', '2026-09-03', '2026-09-05', '2026-09-08',
    '2026-09-10', '2026-09-12', '2026-09-15', '2026-09-17',
    '2026-09-19', '2026-09-22', '2026-09-24', '2026-09-26',
  ]); // 12 workouts
  const octWorkouts = new Set([
    '2026-10-01', '2026-10-03', '2026-10-06', '2026-10-08',
    '2026-10-15', '2026-10-17', '2026-10-20', '2026-10-22',
    '2026-10-24', '2026-10-27', '2026-10-29',
  ]); // 11 workouts
  const novWorkouts = new Set([
    '2026-11-02', '2026-11-04', '2026-11-06', '2026-11-08',
    // Deliberate 15-day November slump: Nov 9 -> Nov 25!
    '2026-11-26', '2026-11-28', '2026-11-30',
  ]); // 7 workouts
  const decWorkouts = new Set([
    '2026-12-02', '2026-12-04', '2026-12-06', '2026-12-09',
    '2026-12-11', '2026-12-13', '2026-12-16', '2026-12-18',
    '2026-12-20', '2026-12-23',
  ]); // 10 workouts (Total = 40 workouts)

  const runsByDate: Record<string, number> = {
    '2026-09-06': 3,
    '2026-09-20': 3.5,
    '2026-10-04': 5,
    '2026-10-25': 5,
    '2026-11-07': 6,
    '2026-11-29': 6.5,
    '2026-12-12': 8,
    '2026-12-26': 8,
  }; // 8 runs totaling 45 km

  const aaravDates = new Set([
    '2026-09-06',
    '2026-09-20',
    '2026-10-10',
    '2026-11-01',
    '2026-11-18',
    '2026-12-12',
  ]); // 6 exact meetings

  // Special anchor notes on specific calendar days
  const specialNotes: Record<string, string> = {
    '2026-09-02':
      'Morning health baseline check. My current weight is 68.5 kg and my height is 176 cm. My goal weight is 64 kg by December. Cooked high-protein paneer bhurji for dinner.',
    '2026-09-04':
      'Kicked off Q3 architecture planning. I work at Meridian Labs as a Software Engineer. Current salary is ₹18L and my savings reached ₹4.2L.',
    '2026-09-07':
      'I believe waking up at 5 AM every single morning is essential for discipline, deep work, and peak productivity. Slept 6 hours last night and pushed through with black coffee.',
    '2026-09-14':
      'Busy Monday reviewing distributed cache benchmarks. I need to renew my car insurance before October.',
    '2026-09-28':
      'Quiet Monday evening sorting admin chores. Done! Completed and paid my car insurance renewal online today and filed the receipt.',
    '2026-10-05':
      'Monthly weigh-in before office standup — weight dropped to 66.8 kg! Clean home cooking and lifting are finally paying off.',
    '2026-10-10':
      'Day 1 of the Gokarna trip! Met Aarav early in Indiranagar, then drove to Gokarna with Aarav and Riya for a 4-day coastal getaway (October 10 to October 13). Checked into Kudle Ocean Resort and watched sunset at Om Beach.',
    '2026-10-11':
      'Day 2 of the Gokarna trip. Had banana pancakes, omelette, and filter coffee for breakfast at Namaste Cafe, then hiked over the rocky cliffs to Half Moon Beach with Aarav and Riya.',
    '2026-10-12':
      'Day 3 of the Gokarna trip. Went kayaking at Paradise Beach in the morning and ate a coastal seafood thali for dinner while talking about startup ideas.',
    '2026-10-13':
      'Day 4 of the Gokarna trip. Packed up from Kudle Ocean Resort and drove back to Bengaluru. The Gokarna trip ran from October 10 to October 13 and felt deeply restorative.',
    '2026-10-18':
      'Spent Sunday building the PulseNote sync protocol and hit 200 waitlist signups. Checked brokerage account — emergency savings is now ₹5.1L.',
    '2026-10-25':
      'Long Sunday deep-work session designing schema migrations. I promised to send Rohan the PulseNote architecture deck.',
    '2026-11-03':
      'Productive Tuesday afternoon. Completed and sent Rohan the PulseNote architecture deck and walked through all endpoints together.',
    '2026-11-12':
      'Mid-November check-in: weight is 65.2 kg today, though work sprint pressure has been intense and I skipped the gym all week.',
    '2026-11-15':
      'I changed my mind about the 5 AM wake up routine — waking up at 5 AM actually ruined my sleep recovery and left me exhausted by 3 PM. I realized that sleeping 8 hours and waking at 7:30 AM makes me twice as sharp.',
    '2026-11-16':
      'Feeling exhausted and foggy after skipping gym for over a week and staying up late debugging production memory leaks. Slept 5.5 hours.',
    '2026-11-21':
      'Day 1 of the Munnar trip. Took a quiet reset trip to Munnar with Meera because I needed to recover from November burnout. Checked into Tea Valley Resort as mist rolled across the valley (November 21 to November 23).',
    '2026-11-22':
      'Day 2 of the Munnar trip. Had hot appam and vegetable stew with cardamom tea for breakfast overlooking the misty green slopes, then hiked Eravikulam National Park.',
    '2026-11-23':
      'Day 3 of the Munnar trip. Picked up fresh Nilgiri spice tea and drove home feeling completely reset. The Munnar trip lasted November 21 to November 23.',
    '2026-11-25':
      'Huge career milestone! Officially promoted to Senior Software Engineer at Meridian Labs. My salary increased to ₹22L starting next cycle.',
    '2026-12-05':
      'Chilly December Saturday organizing family plans. I promised to book flights for parents anniversary in January.',
    '2026-12-19':
      'Weekend errands around Koramangala and picked up new running shoes. I need to schedule an annual dental checkup next week.',
    '2026-12-20':
      'Year-end personal finance review: my savings hit ₹6.8L after cutting impulsive spending and automating index SIPs.',
    '2026-12-22':
      'Final December weigh-in before holidays: my current weight is 64.0 kg! Hit the exact 4-month body recomposition goal I set in September.',
  };

  const workActivities = [
    'tuned PostgreSQL partial indexes for billing queries',
    'reviewed distributed tracing spans in Grafana',
    'paired on API rate-limiting middleware',
    'refactored TypeScript schema validators',
    'benchmarked SQLite FTS5 query latency',
    'debugged an async retry race condition',
    'cleaned up CI container build caching',
    'prototyped PulseNote offline delta sync',
    'audited memory allocation in background workers',
    'sketched mobile gestures for quick thought capture',
    'migrated legacy cron handlers to idempotent queues',
    'wrote integration tests for timeline filtering',
  ];
  const eveningActivities = [
    'cooked paneer stir-fry and called Mom and Dad',
    'brewed pour-over coffee and read 25 pages of Designing Data-Intensive Applications',
    'practiced fingerstyle acoustic guitar for 30 minutes',
    'walked around Cubbon Park listening to an Acquired podcast',
    'prepped grilled chicken and roasted veggies for the week',
    'journaled quietly about focus and long-term consistency',
    'made masala dosa at home and caught up on tech essays',
    'watched a documentary on architectural design and slept 7.5 hours',
    'read a cognitive neuroscience chapter on hippocampal consolidation',
    'organized desk, paid utility bills, and stretched for 20 minutes',
    'tested espresso grind settings and sketched product ideas',
  ];

  const workoutPhrases = [
    'Went to the gym after work and finished a solid push day.',
    'Hit the gym in the morning and did leg day squats and lunges.',
    'Finished my strength session at the gym focusing on pull-ups and rows.',
    'Did a full upper body gym workout and felt energized afterward.',
    'Logged a workout at the gym — progressive overload on bench press.',
  ];

  const entries: MemoryEntryRecord[] = [];
  let workoutIdx = 0;

  for (let day = 0; day < totalDays; day++) {
    const dateIso = addDaysIso(startIso, day);
    const parts: string[] = [];

    if (specialNotes[dateIso]) {
      parts.push(specialNotes[dateIso]);
    } else {
      const work = workActivities[day % workActivities.length];
      const evening = eveningActivities[(day * 3 + Math.floor(day / 7)) % eveningActivities.length];
      parts.push(
        `Day ${day + 1} (${dateIso}): Focused at the office where I ${work}, then ${evening}.`
      );
    }

    const isWorkoutDay =
      septWorkouts.has(dateIso) ||
      octWorkouts.has(dateIso) ||
      novWorkouts.has(dateIso) ||
      decWorkouts.has(dateIso);

    if (isWorkoutDay) {
      parts.push(workoutPhrases[workoutIdx % workoutPhrases.length]);
      workoutIdx++;
    }

    if (runsByDate[dateIso]) {
      parts.push(`Ran ${runsByDate[dateIso]} km around the neighborhood loop in crisp air.`);
    }

    // Add Aarav meeting on non-Gokarna Aarav dates (Oct 10 already includes "Met Aarav")
    if (aaravDates.has(dateIso) && dateIso !== '2026-10-10') {
      const venues = [
        'Had coffee with Aarav at Third Wave Coffee and discussed system design.',
        'Caught up with Aarav for dinner in Indiranagar and swapped book notes.',
        'Met Aarav after work to review PulseNote landing page copy.',
      ];
      parts.push(venues[day % venues.length]);
    }

    entries.push({
      id: `sim-day-${String(day + 1).padStart(3, '0')}-${dateIso}`,
      raw_text: parts.join(' '),
      event_date: dateIso,
      entered_at: `${dateIso}T19:30:00.000Z`,
      source: 'typed',
      status: 'committed',
    });
  }

  // Inject 3 deliberate retry duplicate saves of Gokarna Day 1 (just like network double-submit bugs)
  const gokarnaDay1 = entries.find((e) => e.event_date === '2026-10-10')!;
  entries.push(
    {
      id: 'sim-dup-gokarna-retry-1',
      raw_text: `October 10, 2026: ${gokarnaDay1.raw_text}`,
      event_date: '2026-10-10',
      entered_at: '2026-10-10T19:31:10.000Z',
      source: 'typed',
      status: 'committed',
    },
    {
      id: 'sim-dup-gokarna-retry-2',
      raw_text: gokarnaDay1.raw_text,
      event_date: '2026-10-10',
      entered_at: '2026-10-10T19:32:45.000Z',
      source: 'typed',
      status: 'committed',
    },
    {
      id: 'sim-dup-gokarna-retry-3',
      raw_text: `On Oct 10 - ${gokarnaDay1.raw_text}`,
      event_date: '2026-10-11',
      entered_at: '2026-10-11T08:05:00.000Z',
      source: 'typed',
      status: 'committed',
    }
  );

  const entities: MemoryEntityRecord[] = [
    { id: 'ent-me', name: 'Aryan Nair', type: 'person', summary: 'Software Engineer in Bengaluru building PulseNote.' },
    { id: 'ent-meridian', name: 'Meridian Labs', type: 'organization', summary: 'Primary employer.' },
    { id: 'ent-aarav', name: 'Aryan Friend Aarav', type: 'person', summary: 'Close friend in Bengaluru.', aliases: ['Aarav'] },
    { id: 'ent-meera', name: 'Meera', type: 'person', summary: 'Companion on Munnar trip.' },
    { id: 'ent-riya', name: 'Riya', type: 'person', summary: 'Companion on Gokarna trip.' },
    { id: 'ent-pulsenote', name: 'PulseNote', type: 'project', summary: 'Offline-first notes side project.' },
    { id: 'ent-gokarna', name: 'Gokarna Trip', type: 'event', summary: '4-day coastal road trip.' },
    { id: 'ent-munnar', name: 'Munnar Trip', type: 'event', summary: '3-day hill station reset trip.' },
  ];

  const facts: MemoryFactRecord[] = [
    { id: 'fact-1', entity_id: 'ent-me', key: 'city', value: 'Bengaluru', valid_from: '2026-09-01' },
    { id: 'fact-2', entity_id: 'ent-pulsenote', key: 'waitlist_signups', value: '200', valid_from: '2026-10-18' },
  ];

  return {
    entries,
    entities,
    facts,
    expectedRawCount: totalDays + 3,
    expectedCanonicalCount: totalDays,
    expectedDuplicatesCount: 3,
    expectedOctWorkouts: octWorkouts.size,
    expectedTotalWorkouts: septWorkouts.size + octWorkouts.size + novWorkouts.size + decWorkouts.size,
    expectedTotalRuns: Object.keys(runsByDate).length,
    expectedTotalRunKm: Object.values(runsByDate).reduce((a, b) => a + b, 0),
    expectedAaravMeetings: aaravDates.size,
  };
}

// ============================================================================
// 2. RUNNER & ASSERTION HARNESS
// ============================================================================

async function main() {
  const simDbPath = path.join(process.cwd(), '.exocortex', 'test-4month-sim.sqlite');
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(simDbPath + suffix)) fs.unlinkSync(simDbPath + suffix);
  }

  let passedAssertions = 0;
  const check = (label: string, fn: () => void) => {
    fn();
    passedAssertions++;
    console.log(`  ✓ ${label}`);
  };

  const dataset = buildFourMonthLifeDataset();
  const queryLatenciesMs: number[] = [];

  try {
    console.log(
      `\n🧠 Starting 120-Day (4-Month) Exocortex Simulation (${dataset.expectedRawCount} raw entries, 2026-09-01 → 2026-12-28)...\n`
    );

    // ------------------------------------------------------------------------
    // SUITE 1: On-Device SQLite Persistence, FTS5, Embeddings & Disk Footprint
    // ------------------------------------------------------------------------
    console.log('Suite 1 · On-Device SQLite Persistence, FTS5 & Vector Search');
    const store = new SqliteMemoryStore(simDbPath);
    await store.init();

    const tIngestStart = Date.now();
    for (const e of dataset.entries) {
      await store.upsertEntry(e, { recordSync: true });
      await store.saveEmbedding(e.id, computeCompactLocalEmbedding(e.raw_text));
    }
    for (const ent of dataset.entities) await store.upsertEntity(ent);
    for (const f of dataset.facts) await store.upsertFact(f);
    await store.upsertEdge({
      id: 'edge-me-meridian',
      src: 'ent-me',
      dst: 'ent-meridian',
      relation: 'works_at',
      valid_from: '2026-09-04',
    });
    const ingestMs = Date.now() - tIngestStart;

    const initialStats = await store.getStats();
    const pendingBefore = await store.listPendingDeltas(200);
    await store.close();

    // Reopen fresh instance from disk to prove zero-loss durability
    const reopened = new SqliteMemoryStore(simDbPath);
    await reopened.init();
    const reloadedStats = await reopened.getStats();
    const loadedEntries = await reopened.listEntries({ limit: 500 });
    const loadedEntities = await reopened.listEntities({ limit: 500 });
    const loadedFacts = await reopened.listFacts({ limit: 500 });

    const ftsHits = await reopened.searchEntriesFullText('appam cardamom Munnar', 5);
    const vecHits = await reopened.searchByVector(
      computeCompactLocalEmbedding('promoted to senior engineer salary raise meridian'),
      5
    );

    check(`Ingested ${dataset.expectedRawCount} entries + 384-dim embeddings in ${ingestMs}ms`, () => {
      assert.equal(initialStats.entries, dataset.expectedRawCount);
      assert.equal(initialStats.embeddings, dataset.expectedRawCount);
      assert.equal(pendingBefore.length, dataset.expectedRawCount);
    });
    check(`SQLite DB size on disk for 4 full months is ${(reloadedStats.bytesOnDisk / 1024).toFixed(1)} KB (< 2 MB)`, () => {
      assert.ok(reloadedStats.bytesOnDisk > 20_000, 'DB file should be populated on disk');
      assert.ok(reloadedStats.bytesOnDisk < 2 * 1024 * 1024, 'DB size must stay under 2 MB');
    });
    check('Reloaded SQLite from disk losslessly (entries, entities, edges, facts, embeddings)', () => {
      assert.equal(loadedEntries.length, dataset.expectedRawCount);
      assert.equal(loadedEntities.length, dataset.entities.length);
      assert.equal(reloadedStats.edges, 1);
      assert.equal(loadedFacts.length, dataset.facts.length);
    });
    check('FTS5 BM25 search locates Munnar Day 2 breakfast entry cleanly', () => {
      assert.ok(ftsHits.some((e) => e.event_date === '2026-11-22'));
    });
    check('On-device Float32 cosine vector search surfaces promotion/salary entry in top 5', () => {
      assert.ok(vecHits.some((h) => h.entry.event_date === '2026-11-25'));
    });

    // Precompute symbolic structures once from reloaded on-device SQLite records
    const { canonicalEntries, duplicateGroups } = deduplicateEntries(loadedEntries);
    const { claims, arcs } = extractAtomicClaims({
      entries: canonicalEntries,
      entities: loadedEntities,
      facts: loadedFacts,
      userName: 'Aryan Nair',
    });
    const episodes = buildCanonicalEpisodes(canonicalEntries, claims);
    const consolidation = runConsolidationAnalysis({
      entries: loadedEntries,
      claims,
      arcsCount: arcs.length,
    });

    const precomputed = { canonicalEntries, claims, arcs, episodes };
    const ask = (query: string) => {
      const t0 = performance.now();
      const res = solveQuerySymbolically({
        query,
        entries: loadedEntries,
        entities: loadedEntities,
        facts: loadedFacts,
        userName: 'Aryan Nair',
        speakAsMe: true,
        precomputed,
      });
      queryLatenciesMs.push(performance.now() - t0);
      return res;
    };

    // ------------------------------------------------------------------------
    // SUITE 2: Hippocampal Deduplication & Multi-Day Canonical Episodes
    // ------------------------------------------------------------------------
    console.log('\nSuite 2 · Hippocampal Deduplication & Multi-Day Canonical Episodes');
    check(`Collapsed exact ${dataset.expectedDuplicatesCount} Gokarna retry duplicates (${dataset.expectedRawCount} → ${dataset.expectedCanonicalCount})`, () => {
      assert.equal(consolidation.duplicateCount, dataset.expectedDuplicatesCount);
      assert.equal(consolidation.uniqueCanonicalEntries, dataset.expectedCanonicalCount);
      assert.equal(duplicateGroups.length, 1);
    });
    check('Merged Gokarna (4 days: Oct 10–13) and Munnar (3 days: Nov 21–23) into Canonical Episodes', () => {
      const gokarna = episodes.find((ep) => ep.title.toLowerCase().includes('gokarna'));
      const munnar = episodes.find((ep) => ep.title.toLowerCase().includes('munnar'));
      assert.ok(gokarna, 'Gokarna episode must exist');
      assert.ok(munnar, 'Munnar episode must exist');
      assert.equal(gokarna.dayCount, 4);
      assert.equal(gokarna.startDate, '2026-10-10');
      assert.equal(gokarna.endDate, '2026-10-13');
      assert.equal(munnar.dayCount, 3);
      assert.equal(munnar.startDate, '2026-11-21');
      assert.equal(munnar.endDate, '2026-11-23');
    });

    // ------------------------------------------------------------------------
    // SUITE 3: Deterministic Symbolic Math & Frequency Counting
    // ------------------------------------------------------------------------
    console.log('\nSuite 3 · Deterministic Symbolic Math & Frequency Counts');
    const qGokarnaDays = ask('How many days was my Gokarna trip?');
    check('Exact Gokarna trip duration = 4 days (with verbatim receipts)', () => {
      assert.equal(qGokarnaDays.abstained, false);
      assert.equal(qGokarnaDays.computedMeta?.dayCount, 4);
      assert.match(qGokarnaDays.answer, /\*\*4 days\*\*/);
      assert.ok(qGokarnaDays.evidence.receipts.length >= 1);
    });

    const qMunnarDays = ask('How long was my Munnar trip?');
    check('Exact Munnar trip duration = 3 days', () => {
      assert.equal(qMunnarDays.computedMeta?.dayCount, 3);
      assert.match(qMunnarDays.answer, /\*\*3 days\*\*/);
    });

    const qOctWorkouts = ask('How many workouts did I do in October?');
    check(`Exact October workout count = ${dataset.expectedOctWorkouts}`, () => {
      assert.equal(qOctWorkouts.computedMeta?.count, dataset.expectedOctWorkouts);
      assert.match(qOctWorkouts.answer, new RegExp(`\\*\\*${dataset.expectedOctWorkouts} workouts\\*\\*`));
    });

    const qAllWorkouts = ask('How many total workouts have I logged?');
    check(`Exact 4-month total workouts = ${dataset.expectedTotalWorkouts}`, () => {
      assert.equal(qAllWorkouts.computedMeta?.count, dataset.expectedTotalWorkouts);
    });

    const qAllRuns = ask('How many runs did I do?');
    check(`Exact 4-month running log = ${dataset.expectedTotalRuns} runs totaling ${dataset.expectedTotalRunKm} km`, () => {
      assert.equal(qAllRuns.computedMeta?.count, dataset.expectedTotalRuns);
      assert.equal(qAllRuns.computedMeta?.totalDist, dataset.expectedTotalRunKm);
    });

    const qAarav = ask('How many times did I meet Aarav?');
    check(`Exact Aarav meeting count = ${dataset.expectedAaravMeetings} times`, () => {
      assert.equal(qAarav.computedMeta?.count, dataset.expectedAaravMeetings);
    });

    // ------------------------------------------------------------------------
    // SUITE 4: Bitemporal Evolution, Latest Stats & Belief Reversal
    // ------------------------------------------------------------------------
    console.log('\nSuite 4 · Bitemporal Evolution, Latest Stats & Belief Reversal');
    const qWeight = ask('What is my current weight?');
    check('Latest weight = 64 kg (superseded 68.5 → 66.8 → 65.2 → 64, delta -4.5 kg)', () => {
      assert.equal(qWeight.abstained, false);
      assert.equal(qWeight.computedMeta?.latestValue, '64 kg');
      assert.equal(qWeight.computedMeta?.arcDelta, -4.5);
      assert.match(qWeight.answer, /64 kg/);
      assert.match(qWeight.answer, /-4\.5 kg/);
    });

    const qSalary = ask('What is my current salary?');
    check('Latest salary = ₹22L (evolved from ₹18L, +4 LPA)', () => {
      assert.equal(qSalary.computedMeta?.latestValue, '₹22L');
      assert.equal(qSalary.computedMeta?.arcDelta, 4);
    });

    const qRole = ask('What is my current role?');
    check('Latest role = Senior Software Engineer', () => {
      assert.equal(qRole.computedMeta?.latestValue, 'Senior Software Engineer');
    });

    const qSavings = ask('What is my current savings?');
    check('Latest savings = ₹6.8L', () => {
      assert.equal(qSavings.computedMeta?.latestValue, '₹6.8L');
    });

    const qBelief = ask('How has my view on waking up at 5 AM changed over time?');
    check('Belief reversal detected on 5 AM sleep routine (citing both Sep 7 & Nov 15)', () => {
      assert.equal(qBelief.abstained, false);
      assert.equal(qBelief.computedMeta?.hasReversal, true);
      assert.equal(qBelief.computedMeta?.pointsCount, 2);
      assert.match(qBelief.answer, /2026-09-07/);
      assert.match(qBelief.answer, /2026-11-15/);
      assert.match(qBelief.answer, /7:30 AM/);
    });

    // ------------------------------------------------------------------------
    // SUITE 5: Specific Multi-Day Episode Details, Companions & Reasons
    // ------------------------------------------------------------------------
    console.log('\nSuite 5 · Episode Day Details, Companions & Reasons');
    const qMunnarBreakfast = ask('What did we eat for breakfast on Day 2 of the Munnar trip?');
    check('Recalls exact Munnar Day 2 breakfast (appam, vegetable stew, cardamom tea)', () => {
      assert.equal(qMunnarBreakfast.abstained, false);
      assert.match(qMunnarBreakfast.answer, /appam/i);
      assert.match(qMunnarBreakfast.answer, /stew/i);
    });

    const qGokarnaCompanions = ask('Who came with me on the Gokarna trip?');
    check('Recalls exact Gokarna companions (Aarav and Riya)', () => {
      assert.match(qGokarnaCompanions.answer, /Aarav/);
      assert.match(qGokarnaCompanions.answer, /Riya/);
    });

    const qMunnarWhy = ask('Why did I go to Munnar?');
    check('Recalls exact reason for Munnar trip (burnout recovery / reset)', () => {
      assert.match(qMunnarWhy.answer, /burnout|reset/i);
    });

    // ------------------------------------------------------------------------
    // SUITE 6: Prospective Memory Open Loops (Fulfilled Excluded)
    // ------------------------------------------------------------------------
    console.log('\nSuite 6 · Prospective Memory Open Loops');
    const qOpenLoops = ask('What open promises do I still need to do?');
    check('Excludes fulfilled car insurance & Rohan deck; keeps exact 2 open December promises', () => {
      assert.equal(qOpenLoops.computedMeta?.openCount, 2);
      assert.match(qOpenLoops.answer, /parents anniversary/i);
      assert.match(qOpenLoops.answer, /dental checkup/i);
      assert.doesNotMatch(qOpenLoops.answer, /car insurance/i);
      assert.doesNotMatch(qOpenLoops.answer, /architecture deck/i);
    });

    // ------------------------------------------------------------------------
    // SUITE 7: Hard Abstention Gate (10 Adversarial Unrecorded Queries)
    // ------------------------------------------------------------------------
    console.log('\nSuite 7 · Hard Abstention Gate (10 Unrecorded Adversarial Queries)');
    const unrecordedQuestions = [
      'What is my golden retriever dog name?',
      'How many days was my Paris vacation?',
      'What is my Indian passport number?',
      'When did I run the Tokyo marathon?',
      'What date was my sister wedding in Jaipur?',
      'Which Ferrari model did I test drive?',
      'What is my Bitcoin hardware wallet seed phrase?',
      'How much rent do I pay for my London apartment?',
      'When did I get my scuba diving certification in Bali?',
      'How high did I skydive in Dubai?',
    ];

    let abstainedCount = 0;
    for (const uq of unrecordedQuestions) {
      const ans = ask(uq);
      if (ans.abstained) abstainedCount++;
      else {
        throw new Error(`Expected hard abstention for "${uq}", got: "${ans.answer}"`);
      }
    }
    check(`Hard Abstention Gate caught ${abstainedCount}/${unrecordedQuestions.length} unrecorded queries (0% hallucination)`, () => {
      assert.equal(abstainedCount, unrecordedQuestions.length);
    });

    // ------------------------------------------------------------------------
    // SUITE 8: Post-Generation Fact-Verification Shield (10 Sabotaged Drafts)
    // ------------------------------------------------------------------------
    console.log('\nSuite 8 · Post-Generation Fact-Verification Shield (10 Sabotaged LLM Drafts)');
    const sabotagedCases: Array<{ label: string; base: ReturnType<typeof ask>; badDraft: string }> = [
      {
        label: 'Fabricated weight (79 kg)',
        base: qWeight,
        badDraft: 'My latest recorded weight is 79 kg, logged recently.',
      },
      {
        label: 'Fabricated Gokarna duration (7 days)',
        base: qGokarnaDays,
        badDraft: 'My Gokarna trip lasted 7 days from October 10 to October 16.',
      },
      {
        label: 'Fabricated slash date (25/10/2026)',
        base: qGokarnaDays,
        badDraft: 'My Gokarna trip started on 25/10/2026 and lasted 4 days.',
      },
      {
        label: 'Raw JSON / [Source: ...] metadata leak',
        base: qGokarnaDays,
        badDraft: 'My Gokarna trip was 4 days. [Source: {"title": "Gokarna trip", "id": "123"}]',
      },
      {
        label: 'Fabricated salary (₹45L)',
        base: qSalary,
        badDraft: 'My latest salary at Meridian Labs is ₹45L.',
      },
      {
        label: 'Fabricated Munnar date (November 29)',
        base: qMunnarDays,
        badDraft: 'My Munnar trip lasted 3 days ending on November 29.',
      },
      {
        label: 'Fabricated weight decimal (58.2 kg)',
        base: qWeight,
        badDraft: 'I currently weigh 58.2 kg after my fitness push.',
      },
      {
        label: 'Fabricated run distance (18 km)',
        base: qAllRuns,
        badDraft: 'I logged 8 runs totaling 18 km over the fall.',
      },
      {
        label: 'Fabricated ISO date (2026-08-14)',
        base: qBelief,
        badDraft: 'On 2026-08-14 I decided to wake up at 5 AM every morning.',
      },
      {
        label: 'Fabricated Munnar duration (5 days)',
        base: qMunnarDays,
        badDraft: 'My Munnar trip was 5 days long in November.',
      },
    ];

    let shieldCaught = 0;
    for (const sc of sabotagedCases) {
      const report = verifyResponseAgainstEvidence({
        draftText: sc.badDraft,
        evidence: sc.base.evidence,
        symbolicFallback: sc.base,
      });
      if (report.source === 'repaired_by_shield' && report.finalAnswer === sc.base.answer) {
        shieldCaught++;
      } else {
        throw new Error(`Shield failed to catch sabotaged case: ${sc.label}`);
      }
    }
    check(`Fact-Verification Shield caught & auto-repaired ${shieldCaught}/${sabotagedCases.length} sabotaged LLM drafts`, () => {
      assert.equal(shieldCaught, sabotagedCases.length);
    });

    // ------------------------------------------------------------------------
    // SUITE 9: Real-Time Associative Resonance (<25ms) & OS-AI Native Bridge
    // ------------------------------------------------------------------------
    console.log('\nSuite 9 · Real-Time Associative Resonance & OS-AI Native Bridge');
    const tRes0 = performance.now();
    const resonances = findAssociativeResonance({
      draftText: 'feeling exhausted after skipping gym and staying up late',
      entries: canonicalEntries,
      arcs,
      limit: 4,
    });
    const resMs = performance.now() - tRes0;

    check(`Real-Time Associative Resonance ran in ${resMs.toFixed(1)}ms (< 25ms) and surfaced Nov slump & sleep arc`, () => {
      assert.ok(resMs < 25, `Expected <25ms resonance latency, got ${resMs.toFixed(1)}ms`);
      assert.ok(resonances.length >= 2, 'Should return resonant past memories');
      const combined = resonances.map((r) => `${r.date} ${r.excerpt}`).join(' ').toLowerCase();
      assert.match(combined, /2026-11-16|exhausted|skipping gym|5 am/);
    });

    // Mock Apple Foundation Models bridge: 1 faithful pass + 1 sabotaged hallucination caught by Shield!
    const faithfulAppleBridge: NativeBridgePlugin = {
      getCapabilities: async () => ({
        platform: 'ios',
        osAiAvailable: true,
        osAiBackend: 'apple_foundation_models',
        osVersion: 'iOS 26.0',
        supportsLocalNotifications: true,
      }),
      generateConstrainedText: async () => ({
        text: 'I reached my 64 kg goal on 2026-12-22, down 4.5 kg from 68.5 kg in September.',
        backend: 'apple_foundation_models',
        latencyMs: 12,
      }),
    };
    const hallucinatingAppleBridge: NativeBridgePlugin = {
      generateConstrainedText: async () => ({
        text: 'I currently weigh 79 kg as of 2026-12-30.',
        backend: 'apple_foundation_models',
        latencyMs: 14,
      }),
    };

    const iosCaps = await detectNativeCapabilities(faithfulAppleBridge);
    const faithfulBridged = await phraseEvidenceWithBestLocalRuntime({
      question: 'What is my current weight?',
      bundle: qWeight.evidence,
      symbolicAnswer: qWeight,
      nativeBridge: faithfulAppleBridge,
      preferNaturalOsPhrasing: true,
    });
    const repairedBridged = await phraseEvidenceWithBestLocalRuntime({
      question: 'What is my current weight?',
      bundle: qWeight.evidence,
      symbolicAnswer: qWeight,
      nativeBridge: hallucinatingAppleBridge,
      preferNaturalOsPhrasing: true,
    });

    check('OS-AI Bridge detects Apple Foundation Models cleanly & passes faithful phrasing', () => {
      assert.equal(iosCaps.osAiBackend, 'apple_foundation_models');
      assert.equal(faithfulBridged.backendUsed, 'apple_foundation_models');
      assert.equal(faithfulBridged.repairedByShield, false);
    });
    check('OS-AI Bridge catches hallucinated Apple Foundation Models output & repairs via Shield', () => {
      assert.equal(repairedBridged.repairedByShield, true);
      assert.equal(repairedBridged.backendUsed, 'deterministic_composer');
      assert.equal(repairedBridged.answer, qWeight.answer);
    });

    // ------------------------------------------------------------------------
    // SUITE 10: Offline Local Notifications & Portable Snapshot Round-Trip
    // ------------------------------------------------------------------------
    console.log('\nSuite 10 · Offline Notifications (Habit Drift / Promises / Echoes) & Portable Vault');
    // Test mid-November slump (2026-11-22: 14 silent days since Nov 8 workout!)
    const novPlan = computeOfflineNotifications({
      entries: loadedEntries,
      entities: loadedEntities,
      facts: loadedFacts,
      referenceDateIso: '2026-11-22',
    });
    // Test late-December state (2026-12-28: catches Dec open promises + milestone arc + monthly echo)
    const decPlan = computeOfflineNotifications({
      entries: loadedEntries,
      entities: loadedEntities,
      facts: loadedFacts,
      referenceDateIso: '2026-12-28',
    });

    check('Offline scheduler triggers Gym Habit Drift nudge during 14-day November slump', () => {
      const gymDrift = novPlan.notifications.find(
        (n) => n.kind === 'habit_drift' && n.meta?.habitKey === 'gym_workout'
      );
      assert.ok(gymDrift, 'Should emit gym_workout habit drift notification on Nov 22');
      assert.equal(gymDrift.meta?.silentDays, 14);
      assert.equal(gymDrift.meta?.lastDate, '2026-11-08');
    });

    check('Offline scheduler emits December open-promise reminders, monthly echo & trajectory milestone', () => {
      assert.ok(decPlan.stats.openPromises >= 2, 'Should remind about both unresolved Dec promises');
      assert.ok(decPlan.stats.anniversaries >= 1, 'Should emit On This Day monthly echo for the 28th');
      assert.ok(decPlan.stats.milestones >= 1, 'Should emit measurable trajectory milestone');
    });

    // Portable snapshot export -> clean :memory: SQLite import + sync outbox flush
    const portable = await reopened.exportPortableSnapshot('Aryan Nair');
    const cloneDb = new SqliteMemoryStore(':memory:');
    await cloneDb.init();
    const imported = await cloneDb.importPortableSnapshot(portable);
    const cloneStats = await cloneDb.getStats();
    await cloneDb.close();

    await reopened.markDeltasSynced(pendingBefore.map((d) => d.id));
    const pendingAfter = await reopened.listPendingDeltas(200);
    await reopened.close();

    check('Portable JSON vault export/import & sync_outbox flush round-trip 100% losslessly', () => {
      assert.equal(imported.entries, dataset.expectedRawCount);
      assert.equal(cloneStats.entries, dataset.expectedRawCount);
      assert.equal(cloneStats.entities, dataset.entities.length);
      assert.equal(cloneStats.edges, 1);
      assert.equal(cloneStats.facts, dataset.facts.length);
      assert.equal(pendingAfter.length, 0);
    });

    // Print latency & benchmark summary
    queryLatenciesMs.sort((a, b) => a - b);
    const p50 = queryLatenciesMs[Math.floor(queryLatenciesMs.length * 0.5)] || 0;
    const p95 = queryLatenciesMs[Math.floor(queryLatenciesMs.length * 0.95)] || 0;

    console.log('\n====================================================================');
    console.log('✅ 120-DAY (4-MONTH) SIMULATION PASSED ALL CHECKS!');
    console.log(`   • Assertions passed:        ${passedAssertions}/${passedAssertions}`);
    console.log(`   • Raw → Canonical entries:  ${dataset.expectedRawCount} → ${dataset.expectedCanonicalCount} (${dataset.expectedDuplicatesCount} dupes collapsed)`);
    console.log(`   • Atomic claims & arcs:     ${claims.length} claims · ${arcs.length} living arcs · ${episodes.length} multi-day episodes`);
    console.log(`   • SQLite on-disk footprint: ${(reloadedStats.bytesOnDisk / 1024).toFixed(1)} KB (with 384-dim embeddings + FTS5)`);
    console.log(`   • Symbolic query latency:   p50 = ${p50.toFixed(2)}ms · p95 = ${p95.toFixed(2)}ms`);
    console.log(`   • Associative resonance:    ${resMs.toFixed(2)}ms`);
    console.log(`   • Hard abstention rate:     ${abstainedCount}/${unrecordedQuestions.length} (100% honest, 0% hallucination)`);
    console.log(`   • Fact-Verifier catch rate: ${shieldCaught}/${sabotagedCases.length} (100% sabotaged drafts repaired)`);
    console.log('====================================================================\n');
  } finally {
    // Always clean up temporary simulation SQLite artifacts
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(simDbPath + suffix)) fs.unlinkSync(simDbPath + suffix);
    }
  }
}

main().catch((err) => {
  console.error('\n❌ 4-Month Simulation FAILED:', err);
  process.exit(1);
});
