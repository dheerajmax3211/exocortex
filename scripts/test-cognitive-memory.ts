import assert from 'node:assert/strict';
import {
  analyzeEmotionalAffect,
  buildCognitiveFingerprint,
  computeEbbinghausRecency,
  computeNodeCognitiveMetrics,
  applySaliencePromotionGate,
  runSpreadingActivation,
  extractOpenLoopsFromEntries,
  detectPredictiveAbsences,
  generateSleepProposals,
} from '../src/lib/cognitive-memory';

const nowMs = new Date('2026-06-15T12:00:00Z').getTime();

// 1. Ebbinghaus retention + Recall LTP + Amygdala Flashbulb protection
const freshRecency = computeEbbinghausRecency('2026-06-15T06:00:00Z', 1, nowMs);
const oldSingleRecency = computeEbbinghausRecency('2025-01-01T00:00:00Z', 1, nowMs);
const oldRepeatedRecency = computeEbbinghausRecency('2025-12-01T00:00:00Z', 6, nowMs);
const oldUnrepeatedRecency = computeEbbinghausRecency('2025-12-01T00:00:00Z', 1, nowMs);
const oldRecalledLtpRecency = computeEbbinghausRecency('2025-12-01T00:00:00Z', 1, nowMs, 0, 5);
const oldFlashbulbRecency = computeEbbinghausRecency('2024-01-01T00:00:00Z', 1, nowMs, 0.85, 0);

assert(freshRecency > 0.95, `Fresh memory should be bright (>0.95), got ${freshRecency}`);
assert(oldSingleRecency >= 0.25 && oldSingleRecency < 0.35, `Old neutral memory should settle near 0.25, got ${oldSingleRecency}`);
assert(oldRepeatedRecency > oldUnrepeatedRecency, 'Spaced repetition must increase retention stability');
assert(oldRecalledLtpRecency > oldUnrepeatedRecency, 'Recall LTP must strengthen retention even with 1 logged mention');
assert(oldFlashbulbRecency >= 0.74, `Flashbulb memory must resist fading (>=0.74), got ${oldFlashbulbRecency}`);

// 2. Amygdala emotional affect analysis
const joyAffect = analyzeEmotionalAffect('Best day ever! Loved the magical sunset in Ooty — unforgettable turning point.');
const stressAffect = analyzeEmotionalAffect('Feeling completely burnt out, anxious, and overwhelmed by the blocked deadline.');
const neutralAffect = analyzeEmotionalAffect('Picked up groceries near the corner store.');

assert(joyAffect.valence > 0.5 && joyAffect.isFlashbulb, `Expected joyful flashbulb affect, got ${JSON.stringify(joyAffect)}`);
assert(stressAffect.valence < -0.4 && stressAffect.emotion === 'stress', `Expected stress affect, got ${JSON.stringify(stressAffect)}`);
assert.equal(neutralAffect.emotion, 'neutral');
assert.equal(neutralAffect.isFlashbulb, false);

// 3. Node cognitive metrics: Recall LTP + Flashbulb prevent episodic trivia folding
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
const flashbulbDish = computeNodeCognitiveMetrics(
  {
    id: 'dish-2',
    name: 'First Anniversary Dinner',
    type: 'dish',
    summary: 'Unforgettable magical night, best day of my life',
    connectionCount: 1,
    mentionCount: 1,
    createdAt: '2024-05-01T00:00:00Z',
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
    recallCount: 3,
    lastMentionAt: '2026-06-14T00:00:00Z',
  },
  nowMs
);

assert.equal(dishMetrics.isEpisodicDetail, true, 'One-off neutral dish should be episodic detail');
assert.equal(flashbulbDish.isEpisodicDetail, false, 'Flashbulb memory must never be demoted to episodic trivia');
assert.equal(flashbulbDish.affect.isFlashbulb, true, 'Flashbulb dish must detect flashbulb flag');
assert(personMetrics.salience > dishMetrics.salience, 'Recurring recalled person must have higher salience');

// 4. Salience Promotion Gate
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

assert.equal(gated.foldedCount, 3);
assert(keptIds.has('ev1') && keptIds.has('p1') && keptIds.has('pl1') && keptIds.has('i2'));
assert(!keptIds.has('d1') && !keptIds.has('d2') && !keptIds.has('i1'));
assert.equal(gated.facts.length, 3);
assert(gated.facts.every((f) => f.entity_temp_id === 'ev1'));

// 5. 2-Hop Spreading Activation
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
assert.equal(spreadMap.get('n2')?.hop, 1);
assert.equal(spreadMap.get('n3')?.hop, 2);
assert(!spreadMap.has('n4'));

// 6. Open Loops (Prospective Memory)
const entries = [
  {
    id: 'entry-12345678',
    raw_text: 'Had a great catchup with Rahul today. I need to send Rahul the Exocortex deck by Friday. Also remember to renew my passport next month.',
    event_date: '2026-06-14',
    entered_at: '2026-06-14T18:00:00Z',
  },
];
const loops = extractOpenLoopsFromEntries(entries, ['Rahul', 'Exocortex'], new Set(), 5);
assert.equal(loops.length, 2);
assert.equal(loops[0].triggerEntity, 'Rahul');

// 7. Predictive Absence Detection (Karl Friston Prediction Error)
const absences = detectPredictiveAbsences({
  entities: [
    { id: 'me', name: 'Dheeraj', type: 'person' },
    { id: 'photo', name: 'Photography', type: 'other', created_at: '2026-01-01T00:00:00Z' },
    { id: 'active', name: 'Daily Standup', type: 'event', created_at: '2026-06-10T00:00:00Z' },
  ],
  entryLinks: [
    { entity_id: 'photo', entry_id: 'e1' },
    { entity_id: 'photo', entry_id: 'e2' },
    { entity_id: 'photo', entry_id: 'e3' },
    { entity_id: 'active', entry_id: 'e4' },
  ],
  entries: [
    { id: 'e1', event_date: '2026-03-01', entered_at: '2026-03-01T10:00:00Z' },
    { id: 'e2', event_date: '2026-03-11', entered_at: '2026-03-11T10:00:00Z' },
    { id: 'e3', event_date: '2026-03-21', entered_at: '2026-03-21T10:00:00Z' },
    { id: 'e4', event_date: '2026-06-14', entered_at: '2026-06-14T10:00:00Z' },
  ],
  degreeMap: new Map([['photo', 4], ['active', 2]]),
  meId: 'me',
  nowMs,
  limit: 2,
});

assert.equal(absences.length, 1, `Expected 1 predictive absence for Photography, got ${absences.length}`);
assert.equal(absences[0].entityName, 'Photography');
assert.equal(absences[0].baselineDays, 10);
assert(absences[0].silentDays >= 80, `Expected silentDays >= 80, got ${absences[0].silentDays}`);

// 8. Real Sleep Consolidation 1-Tap Proposals (Merge + Cross-Lobe Bridge + Distilled Heuristic)
const sleepProposals = generateSleepProposals({
  entities: [
    { id: 'me', name: 'Dheeraj', type: 'person', lobeId: 'limbic', lobeName: 'Limbic Core' },
    { id: 'e-ooty', name: 'Ooty Trip', type: 'event', summary: 'Peaceful mountain travel with parents, wonderful clarity', lobeId: 'parietal', lobeName: 'Parietal Lobe' },
    { id: 'e-reset', name: 'Personal Reset', type: 'other', summary: 'Seeking clarity and discipline in travel and career habits', lobeId: 'frontal', lobeName: 'Frontal Lobe' },
    { id: 'e-rahul', name: 'Rahul', type: 'person', summary: 'Close friend', lobeId: 'limbic', lobeName: 'Limbic Core' },
    { id: 'e-rahul-dup', name: 'Rahull', type: 'person', summary: '', lobeId: 'limbic', lobeName: 'Limbic Core' },
  ],
  edges: [
    { src: 'me', dst: 'e-ooty', relation: 'experienced' },
    { src: 'me', dst: 'e-reset', relation: 'reflected_on' },
    { src: 'me', dst: 'e-rahul', relation: 'knows' },
  ],
  entries: [
    { id: 'ent1', raw_text: 'Ooty Trip gave me wonderful clarity and I felt so grateful. Also reflected on Personal Reset for habits.' },
    { id: 'ent2', raw_text: 'Frustrated by 3 hours of wait time and blocked database dependency today.' },
  ],
  duplicateCandidates: [
    { aId: 'e-rahul', aName: 'Rahul', bId: 'e-rahul-dup', bName: 'Rahull', type: 'person', similarity: 0.91 },
  ],
  degreeMap: new Map([
    ['e-ooty', 3],
    ['e-reset', 3],
    ['e-rahul', 4],
    ['e-rahul-dup', 1],
  ]),
  meId: 'me',
  limit: 3,
});

assert.equal(sleepProposals.length, 3, `Expected 3 sleep proposals (merge+bridge+heuristic), got ${sleepProposals.length}`);
assert(sleepProposals.some((p) => p.kind === 'merge'), 'Expected a 1-click duplicate merge proposal');
assert(sleepProposals.some((p) => p.kind === 'bridge'), 'Expected a cross-lobe bridge proposal');
assert(sleepProposals.some((p) => p.kind === 'heuristic'), 'Expected a distilled personal principle proposal');

// 9. Living Self-Model / Cognitive Fingerprint
const fp = buildCognitiveFingerprint({
  userName: 'Dheeraj',
  meId: 'me',
  entities: [
    { id: 'me', name: 'Dheeraj', type: 'person' },
    {
      id: 'e-ooty',
      name: 'Ooty',
      type: 'place',
      summary: 'Loved the magical mountain trip with parents',
      props: {
        recall_count: 3,
        perspectives: [{ id: 'p1', text: 'Looking back, slowing down with family mattered more than rushing.', mood: 'calm', createdAt: '2026-06-10T00:00:00Z' }],
      },
    },
    { id: 'e-reset', name: 'Desire for a Reset', type: 'other', summary: 'Broad reset across habits and career' },
  ],
  edges: [
    { src: 'me', dst: 'e-ooty', relation: 'visited' },
    { src: 'me', dst: 'e-reset', relation: 'reflected_on' },
  ],
  entries: [
    { id: 'ent1', raw_text: 'I really enjoyed Ooty with parents. Feeling grateful and clear.' },
    { id: 'ent2', raw_text: 'Blocked for 3 hours waiting on an infra fix today, totally drained.' },
  ],
  facts: [
    { entity_id: 'me', key: 'personal_principle', value: 'Focus on one lever at a time.' },
  ],
  savedHeuristics: [
    { id: 'h1', text: 'Protect deep work from unplanned delays.', domain: 'Execution', createdAt: '2026-06-12T00:00:00Z' },
  ],
  tensions: [{ headline: 'The man who plans the trip is not the man who lives the trip' }],
});

assert(fp.coreValues.includes('Ooty'), 'Fingerprint coreValues should include recalled anchor Ooty');
assert(fp.energyGivers.some((g) => g.includes('Ooty')), 'Fingerprint should capture Ooty as energy giver');
assert(fp.energyDrainers.length > 0, 'Fingerprint should capture wait-time stress as energy drainer');
assert.equal(fp.personalPrinciples.length, 2, 'Fingerprint should merge saved heuristics and Me principle facts');
assert.equal(fp.evolvedPerspectives.length, 1, 'Fingerprint should include Looking Back perspectives');
assert(fp.promptBlock.includes('COGNITIVE FINGERPRINT'), 'Prompt block must be formatted for Virtual Twin & MCP');

console.log('ALL COGNITIVE MEMORY TESTS PASSED:', {
  oldRecalledLtpRecency,
  oldFlashbulbRecency,
  joyEmotion: joyAffect.emotion,
  stressEmotion: stressAffect.emotion,
  predictiveAbsence: `${absences[0].entityName} (baseline ${absences[0].baselineDays}d, quiet ${absences[0].silentDays}d)`,
  sleepProposalKinds: sleepProposals.map((p) => p.kind),
  fingerprintStyle: fp.voiceCadence.style,
});
