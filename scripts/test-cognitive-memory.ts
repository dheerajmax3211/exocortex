import assert from 'node:assert/strict';
import {
  computeEbbinghausRecency,
  computeNodeCognitiveMetrics,
  applySaliencePromotionGate,
  runSpreadingActivation,
  extractOpenLoopsFromEntries,
} from '../src/lib/cognitive-memory';

const nowMs = new Date('2026-06-15T12:00:00Z').getTime();

// 1. Ebbinghaus retention decays smoothly over time, stays above soft floor, and strengthens with repeats
const freshRecency = computeEbbinghausRecency('2026-06-15T06:00:00Z', 1, nowMs);
const oldSingleRecency = computeEbbinghausRecency('2025-01-01T00:00:00Z', 1, nowMs);
const oldRepeatedRecency = computeEbbinghausRecency('2025-12-01T00:00:00Z', 6, nowMs);
const oldUnrepeatedRecency = computeEbbinghausRecency('2025-12-01T00:00:00Z', 1, nowMs);

assert(freshRecency > 0.95, `Fresh memory should be bright (>0.95), got ${freshRecency}`);
assert(oldSingleRecency >= 0.25 && oldSingleRecency < 0.35, `Old memory should gently settle near floor 0.25, got ${oldSingleRecency}`);
assert(oldRepeatedRecency > oldUnrepeatedRecency, 'Spaced repetition must increase retention stability');

// 2. Node cognitive metrics identify one-off episodic trivia vs salient entities
const dishMetrics = computeNodeCognitiveMetrics(
  {
    id: 'dish-1',
    name: 'Boiled Sweet Corn',
    type: 'dish',
    connectionCount: 1,
    mentionCount: 1,
    createdAt: '2026-05-01T00:00:00Z',
  },
  nowMs
);
const personMetrics = computeNodeCognitiveMetrics(
  {
    id: 'person-1',
    name: 'Rahul',
    type: 'person',
    connectionCount: 6,
    mentionCount: 4,
    lastMentionAt: '2026-06-14T00:00:00Z',
  },
  nowMs
);

assert.equal(dishMetrics.isEpisodicDetail, true, 'One-off dish should be flagged as episodic detail');
assert.equal(personMetrics.isEpisodicDetail, false, 'Recurring person should never be episodic detail');
assert(personMetrics.salience > dishMetrics.salience, 'Recurring person must have higher salience than one-off dish');

// 3. Salience Promotion Gate folds one-off trivia into parent event facts when entry spawns >6 entities
const rawEntities = [
  { temp_id: 'me', name: 'Dheeraj', type: 'person', match: { existing_id: 'me-id' } },
  { temp_id: 'ev1', name: 'Ooty Trip', type: 'event' },
  { temp_id: 'p1', name: 'Rahul', type: 'person' },
  { temp_id: 'pl1', name: 'Ooty', type: 'place' },
  { temp_id: 'd1', name: 'Boiled Sweet Corn', type: 'dish' },
  { temp_id: 'd2', name: 'Masala Soda', type: 'dish' },
  { temp_id: 'i1', name: 'Box of Chocolates', type: 'item' },
  { temp_id: 'i2', name: 'Repeated Coffee', type: 'item' },
];
const rawEdges = [
  { src_temp_id: 'me', dst_temp_id: 'ev1', relation: 'experienced' },
  { src_temp_id: 'ev1', dst_temp_id: 'p1', relation: 'with' },
  { src_temp_id: 'ev1', dst_temp_id: 'pl1', relation: 'at' },
  { src_temp_id: 'ev1', dst_temp_id: 'd1', relation: 'ate' },
  { src_temp_id: 'ev1', dst_temp_id: 'd2', relation: 'drank' },
  { src_temp_id: 'ev1', dst_temp_id: 'i1', relation: 'bought' },
  { src_temp_id: 'ev1', dst_temp_id: 'i2', relation: 'drank' },
];
const rawText = 'Went on Ooty Trip with Rahul in Ooty. Had boiled sweet corn, masala soda, box of chocolates. Repeated Coffee was amazing, I ordered Repeated Coffee twice.';

const gated = applySaliencePromotionGate(
  rawEntities,
  rawEdges,
  [] as Array<{ entity_temp_id: string; key: string; value: string }>,
  rawText
);
const keptIds = new Set(gated.entities.map((e) => e.temp_id));

assert.equal(gated.foldedCount, 3, `Expected 3 one-off trivia items folded, got ${gated.foldedCount}`);
assert(keptIds.has('ev1') && keptIds.has('p1') && keptIds.has('pl1'), 'Event, person, place must be promoted');
assert(keptIds.has('i2'), 'Repeated item mentioned twice must be promoted');
assert(!keptIds.has('d1') && !keptIds.has('d2') && !keptIds.has('i1'), 'One-off dishes/items must fold into facts');
assert.equal(gated.facts.length, 3, 'Folded items must become facts on parent event');
assert(gated.facts.every((f) => f.entity_temp_id === 'ev1'), 'Folded facts must attach to parent event');

// 4. Spreading Activation propagates 2 hops with fanout damping
const spread = runSpreadingActivation(
  ['n1'],
  [
    { src: 'n1', dst: 'n2', weight: 1.2 },
    { src: 'n2', dst: 'n3', weight: 1.0 },
    { src: 'n3', dst: 'n4', weight: 1.0 },
  ],
  2,
  0.55
);
const spreadMap = new Map(spread.activated.map((a) => [a.id, a]));
assert.equal(spreadMap.get('n1')?.score, 1.0);
assert(spreadMap.has('n2') && spreadMap.get('n2')!.hop === 1);
assert(spreadMap.has('n3') && spreadMap.get('n3')!.hop === 2);
assert(!spreadMap.has('n4'), '3-hop node should not activate when maxHops=2');

// 5. Prospective Memory extracts open loops and skips resolved ones
const entries = [
  {
    id: 'entry-12345678',
    raw_text: 'Had a great catchup with Rahul today. I need to send Rahul the Exocortex deck by Friday. Also remember to renew my passport next month.',
    event_date: '2026-06-14',
    entered_at: '2026-06-14T18:00:00Z',
  },
];
const loops = extractOpenLoopsFromEntries(entries, ['Rahul', 'Exocortex'], new Set(), 5);
assert.equal(loops.length, 2, `Expected 2 open loops, got ${loops.length}`);
assert.equal(loops[0].triggerEntity, 'Rahul', 'Should link open loop to matched entity');

const afterResolve = extractOpenLoopsFromEntries(entries, ['Rahul', 'Exocortex'], new Set([loops[0].id]), 5);
assert.equal(afterResolve.length, 1, 'Resolved loop should be filtered out');

console.log('ALL COGNITIVE MEMORY TESTS PASSED:', {
  freshRecency,
  oldSingleRecency,
  oldRepeatedRecency,
  foldedCount: gated.foldedCount,
  activatedCount: spread.activated.length,
  openLoopsDetected: loops.length,
});
