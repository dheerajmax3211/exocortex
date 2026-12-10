import assert from 'node:assert/strict';
import {
  DEMO_CLUSTER_SPECS,
  DEMO_EDGES,
  DEMO_ENTITIES,
  DEMO_FACTS,
  buildDemoEntries,
  buildDemoMindState,
} from '../src/lib/demo-brain';
import { DOMAIN_HUB_DEFINITIONS } from '../src/lib/graph-hierarchy';
import {
  BRAIN_LOBE_LIST,
  mapEntityToBrainLobe,
  type BrainLobeId,
  type EntityCitation,
} from '../src/lib/graph/neural-atlas';
import {
  computeDeterministicPatternsAndErrors,
  computeReconsolidationDiffs,
  getOrRefreshMindState,
  runSubconsciousSynthesis,
  type CognitiveTension,
  type LifeVectors,
  type MindState,
  type PatternAlert,
  type PredictionErrorAlert,
  type ReconsolidationDiff,
} from '../src/lib/subconscious-engine';
import {
  simulateScenario,
  type DecisionSimulationResult,
} from '../src/lib/decision-simulator';

const VALID_LOBES: ReadonlySet<BrainLobeId> = new Set([
  'frontal',
  'temporal',
  'parietal',
  'occipital',
  'limbic',
  'cerebellum',
]);

async function runTest(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  console.log(`✅ ${name}`);
}

function testDemoBrainExports(): void {
  assert.ok(Array.isArray(DEMO_ENTITIES) && DEMO_ENTITIES.length >= 35, `Expected >= 35 DEMO_ENTITIES, got ${DEMO_ENTITIES.length}`);
  assert.ok(Array.isArray(DEMO_EDGES) && DEMO_EDGES.length >= 40, `Expected >= 40 DEMO_EDGES, got ${DEMO_EDGES.length}`);
  assert.ok(Array.isArray(DEMO_FACTS) && DEMO_FACTS.length >= 15, `Expected >= 15 DEMO_FACTS, got ${DEMO_FACTS.length}`);
  assert.ok(Array.isArray(DEMO_CLUSTER_SPECS) && DEMO_CLUSTER_SPECS.length >= 3);

  // Unique entity keys and normalized names
  const entityKeys = new Set<string>();
  const entityNames = new Set<string>();
  for (const ent of DEMO_ENTITIES) {
    assert.ok(ent.key && ent.name, 'Every DEMO_ENTITY must have key and name');
    assert.ok(!entityKeys.has(ent.key), `Duplicate entity key: ${ent.key}`);
    const norm = ent.name.toLowerCase().trim();
    assert.ok(!entityNames.has(norm), `Duplicate entity name: ${ent.name}`);
    entityKeys.add(ent.key);
    entityNames.add(norm);
    assert.ok(VALID_LOBES.has(ent.lobe), `Invalid lobe on ${ent.key}: ${ent.lobe}`);
  }

  // All 10 canonical domain hubs covered
  const expectedHubNames = DOMAIN_HUB_DEFINITIONS.map((d) => d.name);
  assert.equal(expectedHubNames.length, 10, 'Expected 10 canonical DOMAIN_HUB_DEFINITIONS');

  const demoHubNames = new Set(
    DEMO_ENTITIES.filter((e) => e.props?.is_domain_hub).map((e) => e.name)
  );
  for (const hubName of expectedHubNames) {
    assert.ok(demoHubNames.has(hubName), `Missing canonical domain hub in DEMO_ENTITIES: ${hubName}`);
  }

  // All 6 anatomical lobes covered via mapEntityToBrainLobe
  const coveredLobes = new Set<BrainLobeId>();
  for (const ent of DEMO_ENTITIES) {
    const mapped = mapEntityToBrainLobe({
      name: ent.name,
      type: ent.type,
      isUser: Boolean(ent.props?.is_user),
      isDomainHub: Boolean(ent.props?.is_domain_hub),
      domainName: typeof ent.props?.domain === 'string' ? ent.props.domain : undefined,
    });
    assert.equal(mapped, ent.lobe, `DEMO_ENTITY ${ent.key} lobe mismatch: expected ${mapped}, got ${ent.lobe}`);
    coveredLobes.add(mapped);
  }
  for (const lobe of BRAIN_LOBE_LIST) {
    assert.ok(coveredLobes.has(lobe.id), `Lobe ${lobe.id} not covered by DEMO_ENTITIES`);
  }

  // Edge referential integrity
  const validNodeKeys = new Set(['me', ...entityKeys]);
  for (const edge of DEMO_EDGES) {
    assert.ok(validNodeKeys.has(edge.srcKey), `Unknown edge srcKey: ${edge.srcKey}`);
    assert.ok(validNodeKeys.has(edge.dstKey), `Unknown edge dstKey: ${edge.dstKey}`);
    assert.notEqual(edge.srcKey, edge.dstKey, `Self-loop in DEMO_EDGES: ${edge.srcKey}`);
    assert.ok(edge.relation.trim().length > 0, 'Edge relation must be non-empty');
  }

  // Camera entity present for Ask citation flow
  assert.ok(
    DEMO_ENTITIES.some((e) => /nikon|camera/i.test(e.name)),
    'DEMO_ENTITIES should include a camera node for Ask query verification'
  );

  // Entries validation
  const entries = buildDemoEntries();
  assert.ok(entries.length >= 10, `Expected >= 10 demo entries, got ${entries.length}`);
  for (const entry of entries) {
    assert.ok(entry.raw_text.trim().length > 10, `Empty raw_text in ${entry.key}`);
    assert.match(entry.event_date, /^\d{4}-\d{2}-\d{2}$/, `Invalid event_date in ${entry.key}: ${entry.event_date}`);
    for (const k of entry.entityKeys) {
      assert.ok(validNodeKeys.has(k), `Entry ${entry.key} references unknown entityKey: ${k}`);
    }
  }

  // At least 3 invalidated historical facts have matching active superseding facts
  const invalidated = DEMO_FACTS.filter((f) => Boolean(f.invalidated_at));
  const activeFacts = DEMO_FACTS.filter((f) => !f.invalidated_at);
  assert.ok(invalidated.length >= 3, `Expected >= 3 invalidated historical facts, got ${invalidated.length}`);

  let pairedCount = 0;
  for (const oldFact of invalidated) {
    assert.ok(validNodeKeys.has(oldFact.entityKey), `Invalidated fact references unknown entityKey: ${oldFact.entityKey}`);
    const superseding = activeFacts.find(
      (f) =>
        f.entityKey === oldFact.entityKey &&
        f.key === oldFact.key &&
        f.supersedesPrevious === true &&
        f.value.trim() !== oldFact.value.trim()
    );
    assert.ok(
      superseding,
      `Invalidated fact ${oldFact.entityKey}.${oldFact.key} lacks matching active superseding fact`
    );
    pairedCount++;
  }
  assert.ok(pairedCount >= 3, `Expected >= 3 paired reconsolidation facts, got ${pairedCount}`);

  // buildDemoMindState contract
  const idMap = new Map<string, string>();
  idMap.set('me', 'uuid-me');
  for (const ent of DEMO_ENTITIES) {
    idMap.set(ent.key, `uuid-${ent.key}`);
  }
  const mindState = buildDemoMindState(idMap);
  assertMindStateShape(mindState, { requirePopulatedAutonomous: true });
  assert.ok(
    (mindState.reconsolidation_diffs?.length || 0) >= 3,
    `Expected >= 3 reconsolidation_diffs in buildDemoMindState`
  );
}

function assertMindStateShape(
  state: MindState,
  opts: { requirePopulatedAutonomous?: boolean } = {}
): void {
  assert.ok(state && typeof state === 'object', 'MindState must be an object');
  assert.ok(state.vectors && typeof state.vectors === 'object', 'MindState.vectors missing');

  const scoreKeys: (keyof Pick<
    LifeVectors,
    'career_score' | 'finance_score' | 'fitness_score' | 'execution_score' | 'mindset_score'
  >)[] = ['career_score', 'finance_score', 'fitness_score', 'execution_score', 'mindset_score'];

  for (const key of scoreKeys) {
    const val = state.vectors[key];
    assert.ok(
      typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 100,
      `Invalid vector ${key}: ${val}`
    );
  }
  assert.ok(
    typeof state.vectors.daily_thought === 'string' && state.vectors.daily_thought.trim().length > 0,
    'vectors.daily_thought must be a non-empty string'
  );
  assert.ok(typeof state.lastSynthesized === 'string' && state.lastSynthesized.length > 0);

  assert.ok(Array.isArray(state.tensions), 'tensions must be an array');
  assert.ok(Array.isArray(state.prediction_errors), 'prediction_errors must be an array');
  assert.ok(Array.isArray(state.pattern_alerts), 'pattern_alerts must be an array');
  assert.ok(Array.isArray(state.reconsolidation_diffs), 'reconsolidation_diffs must be an array');

  if (opts.requirePopulatedAutonomous) {
    assert.ok(state.tensions.length >= 1, 'Expected at least 1 cognitive tension');
    assert.ok(state.prediction_errors!.length >= 1, 'Expected at least 1 prediction_error');
    assert.ok(state.pattern_alerts!.length >= 1, 'Expected at least 1 pattern_alert');
    assert.ok(state.reconsolidation_diffs!.length >= 1, 'Expected at least 1 reconsolidation_diff');
  }

  for (const t of state.tensions as CognitiveTension[]) {
    assert.ok(t.id && t.headline && t.analysis && t.actionable_directive);
  }
  for (const pe of (state.prediction_errors || []) as PredictionErrorAlert[]) {
    assert.ok(pe.id && pe.title && pe.expected && pe.observed);
    assert.ok(['high', 'medium', 'low'].includes(pe.delta_severity));
  }
  for (const pa of (state.pattern_alerts || []) as PatternAlert[]) {
    assert.ok(pa.id && pa.pattern_name && pa.signal_strength && pa.summary);
    if (pa.lobe) {
      assert.ok(VALID_LOBES.has(pa.lobe), `Invalid pattern_alert lobe: ${pa.lobe}`);
    }
  }
  for (const diff of (state.reconsolidation_diffs || []) as ReconsolidationDiff[]) {
    assert.ok(diff.id && diff.entity_name && diff.key && diff.previous_value && diff.current_value);
  }
}

function testSubconsciousDeterministicEngine(): void {
  // Verify required function exports exist
  assert.equal(typeof computeDeterministicPatternsAndErrors, 'function');
  assert.equal(typeof computeReconsolidationDiffs, 'function');
  assert.equal(typeof runSubconsciousSynthesis, 'function');
  assert.equal(typeof getOrRefreshMindState, 'function');

  // Empty input safety
  const emptyRes = computeDeterministicPatternsAndErrors([], [], [], [], []);
  assert.deepEqual(emptyRes.prediction_errors, []);
  assert.deepEqual(emptyRes.pattern_alerts, []);

  // Synthetic graph exercising all deterministic detectors:
  // reconsolidation diff, friction edge, unverified goal, dormant hub, recurring mentions, cross-lobe bridge, dominant lobe
  const idFor = (k: string) => `id-${k}`;
  const entities = [
    { id: idFor('me'), name: 'Me', type: 'person', props: { is_user: true } },
    ...DEMO_ENTITIES.map((e) => ({
      id: idFor(e.key),
      name: e.name,
      type: e.type,
      summary: e.summary,
      props: e.props,
    })),
  ];

  const edges = DEMO_EDGES.map((ed) => ({
    src: idFor(ed.srcKey),
    dst: idFor(ed.dstKey),
    relation: ed.relation,
    occurred_on: ed.occurred_on || null,
    props: ed.props || {},
  }));

  const entries = buildDemoEntries().map((e) => ({
    raw_text: e.raw_text,
    event_date: e.event_date,
    entered_at: `${e.event_date}T10:00:00.000Z`,
  }));

  const activeFacts = DEMO_FACTS.filter((f) => !f.invalidated_at).map((f) => ({
    entity_id: idFor(f.entityKey),
    key: f.key,
    value: f.value,
    as_of: f.as_of,
  }));

  const diffs: ReconsolidationDiff[] = [
    {
      id: 'diff-test-1',
      entity_id: idFor('me'),
      entity_name: 'Me',
      key: 'relocation_timeline',
      previous_value: 'Explore London engineering roles in 2025',
      current_value: 'Target Tokyo AI & Systems roles in Q4 2026',
      changed_at: '2026-08-20T18:00:00.000Z',
    },
  ];

  const res = computeDeterministicPatternsAndErrors(entities, activeFacts, edges, entries, diffs);
  assert.ok(res.prediction_errors.length >= 2 && res.prediction_errors.length <= 4);
  assert.ok(res.pattern_alerts.length >= 2 && res.pattern_alerts.length <= 5);

  // Should surface reconsolidation recalibration prediction error with high severity
  const diffAlert = res.prediction_errors.find((p) => p.id.startsWith('pe-diff-'));
  assert.ok(diffAlert, 'Expected pe-diff-* prediction error');
  assert.equal(diffAlert.delta_severity, 'high');

  // Should surface friction edge around Gold's Gym
  const frictionAlert = res.prediction_errors.find((p) => p.id.startsWith('pe-friction-'));
  assert.ok(frictionAlert, 'Expected pe-friction-* prediction error');

  // Should surface recurring anchor, cross-lobe bridge, and dominant lobe pattern alerts
  assert.ok(res.pattern_alerts.some((p) => p.id.startsWith('pat-rec-')), 'Expected pat-rec-* recurring alert');
  assert.ok(res.pattern_alerts.some((p) => p.id.startsWith('pat-bridge-')), 'Expected pat-bridge-* cross-lobe alert');
  assert.ok(res.pattern_alerts.some((p) => p.id.startsWith('pat-lobe-')), 'Expected pat-lobe-* dominant lobe alert');
}

function testDecisionSimulatorExports(): void {
  assert.equal(typeof simulateScenario, 'function', 'simulateScenario must be exported as a function');
  // Type-level shape sanity check
  const sampleResult: DecisionSimulationResult = {
    scenario: 'Relocate to Tokyo in Q4 2026',
    verdict: 'CONDITIONAL GO',
    success_probability: 74,
    financial_impact: 'Manageable with runway buffer',
    career_trajectory: 'Strong alignment with AI systems focus',
    wellbeing_and_psychology: 'Keep 6:30 AM routine',
    tactical_steps: ['Pilot 2-week stay'],
    blindspots: ['JLPT study cadence'],
    alter_ego_quote: 'Protect the morning reps.',
    timestamp: new Date().toISOString(),
  };
  assert.equal(sampleResult.success_probability, 74);
}

// --- Live HTTP Black-Box Helpers ---

class CookieJar {
  private cookies = new Map<string, string>();

  ingest(res: Response): void {
    const headersAny = res.headers as unknown as { getSetCookie?: () => string[] };
    const setCookies: string[] =
      typeof headersAny.getSetCookie === 'function'
        ? headersAny.getSetCookie()
        : res.headers.get('set-cookie')
          ? [res.headers.get('set-cookie') as string]
          : [];

    for (const raw of setCookies) {
      const firstSemi = raw.indexOf(';');
      const pair = (firstSemi === -1 ? raw : raw.slice(0, firstSemi)).trim();
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        const name = pair.slice(0, eqIdx).trim();
        const value = pair.slice(eqIdx + 1).trim();
        if (value) {
          this.cookies.set(name, value);
        } else {
          this.cookies.delete(name);
        }
      }
    }
  }

  header(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  get size(): number {
    return this.cookies.size;
  }
}

async function fetchWithJar(
  jar: CookieJar,
  url: string,
  init: RequestInit = {},
  maxRedirects = 5
): Promise<Response> {
  let currentUrl = url;
  let currentInit: RequestInit = { ...init, redirect: 'manual' };

  for (let i = 0; i <= maxRedirects; i++) {
    const headers = new Headers(currentInit.headers);
    const cookieHeader = jar.header();
    if (cookieHeader) {
      headers.set('cookie', cookieHeader);
    }
    const res = await fetch(currentUrl, { ...currentInit, headers });
    jar.ingest(res);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      currentUrl = new URL(location, currentUrl).toString();
      currentInit = { method: 'GET', redirect: 'manual' };
      continue;
    }
    return res;
  }

  throw new Error(`Exceeded max redirects (${maxRedirects}) for ${url}`);
}

export async function authenticateDevLogin(baseUrl: string): Promise<CookieJar> {
  const jar = new CookieJar();
  const res = await fetchWithJar(jar, `${baseUrl}/api/auth/dev-login`);
  assert.ok(
    res.status >= 200 && res.status < 400,
    `Expected /api/auth/dev-login to succeed, got ${res.status} (${res.url})`
  );
  assert.ok(!res.url.includes('/auth/login?error='), `Dev login redirected to error URL: ${res.url}`);
  assert.ok(jar.size > 0, 'Expected /api/auth/dev-login to set auth cookies in cookie jar');
  return jar;
}

function assertNoRawModelTags(text: string, context: string): void {
  assert.ok(!/<\s*\|\s*DSML\s*\|/i.test(text), `${context} leaked raw <|DSML| tag: ${text.slice(0, 200)}`);
  assert.ok(!/<\/?think>/i.test(text), `${context} leaked raw <think> tag: ${text.slice(0, 200)}`);
}

async function runLiveHttpTests(baseUrl: string): Promise<void> {
  console.log(`\n🌐 Running Live M2 HTTP Black-Box Tests against ${baseUrl}...\n`);

  const jar = await authenticateDevLogin(baseUrl);
  console.log(`✅ Authenticated via /api/auth/dev-login (${jar.size} cookies stored)`);

  await runTest('POST /api/demo/seed returns 200 with valid counts without overwriting populated brain', async () => {
    // Never pass force: true in automated checks so existing user data is preserved cleanly
    const res = await fetchWithJar(jar, `${baseUrl}/api/demo/seed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 200, `Expected 200 from POST /api/demo/seed, got ${res.status}`);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(typeof body.nodeCount, 'number');
    assert.equal(typeof body.edgeCount, 'number');
    if (!body.alreadySeeded) {
      assert.ok(body.nodeCount >= 35, `Expected nodeCount >= 35 after seed, got ${body.nodeCount}`);
    } else {
      assert.ok(body.nodeCount >= 8, `Expected alreadySeeded nodeCount >= 8, got ${body.nodeCount}`);
    }
    console.log(
      `   ↳ alreadySeeded=${Boolean(body.alreadySeeded)}, nodeCount=${body.nodeCount}, edgeCount=${body.edgeCount}`
    );
  });

  await runTest('GET /api/mind-state returns 200 with vectors, tensions, prediction_errors, pattern_alerts, reconsolidation_diffs', async () => {
    const res = await fetchWithJar(jar, `${baseUrl}/api/mind-state`);
    assert.equal(res.status, 200, `Expected 200 from GET /api/mind-state, got ${res.status}`);
    const body = (await res.json()) as MindState;
    assertMindStateShape(body, { requirePopulatedAutonomous: false });
    console.log(
      `   ↳ tensions=${body.tensions.length}, prediction_errors=${body.prediction_errors?.length ?? 0}, pattern_alerts=${body.pattern_alerts?.length ?? 0}, reconsolidation_diffs=${body.reconsolidation_diffs?.length ?? 0}`
    );
  });

  await runTest('POST /api/ask (stream: false) returns 200 JSON with entityCitations containing lobe and no raw tags', async () => {
    const res = await fetchWithJar(jar, `${baseUrl}/api/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: 'What camera do I use?', stream: false }),
    });
    assert.equal(res.status, 200, `Expected 200 from POST /api/ask (JSON), got ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    assert.ok(ct.includes('application/json'), `Expected application/json content-type, got ${ct}`);

    const body = await res.json();
    assert.equal(typeof body.content, 'string');
    assert.equal(typeof body.answer, 'string');
    assert.ok(body.content.trim().length > 0, 'Ask response content must be non-empty');
    assert.ok(Array.isArray(body.citations), 'citations must be an array');
    assert.ok(Array.isArray(body.entityCitations), 'entityCitations must be an array');
    assert.equal(typeof body.isNotRecorded, 'boolean');

    assertNoRawModelTags(body.content, 'POST /api/ask JSON content');

    const withLobe = (body.entityCitations as EntityCitation[]).filter(
      (c) => c.lobe && VALID_LOBES.has(c.lobe)
    );
    assert.ok(
      withLobe.length >= 1,
      `Expected at least one entityCitation with valid lobe, got: ${JSON.stringify(body.entityCitations)}`
    );
    console.log(
      `   ↳ entityCitations=${body.entityCitations.length} (${withLobe.map((c) => `${c.name}:${c.lobe}`).join(', ')})`
    );
  });

  await runTest('POST /api/ask (stream: true) returns text/event-stream with delta + done frames, entityCitations, and no raw tags', async () => {
    const res = await fetchWithJar(jar, `${baseUrl}/api/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: 'What camera do I use?', stream: true }),
    });
    assert.equal(res.status, 200, `Expected 200 from POST /api/ask (SSE), got ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    assert.ok(ct.includes('text/event-stream'), `Expected text/event-stream content-type, got ${ct}`);

    const rawText = await res.text();
    const dataLines = rawText
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data: '))
      .map((line) => line.slice('data: '.length).trim())
      .filter(Boolean);

    assert.ok(dataLines.length >= 2, `Expected >= 2 SSE data frames, got ${dataLines.length}`);

    const frames = dataLines.map((line) => JSON.parse(line));
    const deltaFrames = frames.filter((f) => f.type === 'delta');
    const doneFrames = frames.filter((f) => f.type === 'done');
    const errorFrames = frames.filter((f) => f.type === 'error');

    assert.equal(errorFrames.length, 0, `Unexpected SSE error frames: ${JSON.stringify(errorFrames)}`);
    assert.ok(deltaFrames.length >= 1, 'Expected at least 1 SSE delta frame');
    assert.equal(doneFrames.length, 1, `Expected exactly 1 SSE done frame, got ${doneFrames.length}`);

    const streamedText = deltaFrames.map((f) => String(f.text || '')).join('');
    assert.ok(streamedText.trim().length > 0, 'Streamed delta text must be non-empty');
    assertNoRawModelTags(streamedText, 'POST /api/ask SSE delta stream');

    const done = doneFrames[0];
    assert.equal(typeof done.content, 'string');
    assertNoRawModelTags(done.content, 'POST /api/ask SSE done.content');
    assert.ok(Array.isArray(done.entityCitations), 'SSE done frame must include entityCitations array');

    const withLobe = (done.entityCitations as EntityCitation[]).filter(
      (c) => c.lobe && VALID_LOBES.has(c.lobe)
    );
    assert.ok(
      withLobe.length >= 1,
      `Expected SSE done.entityCitations to contain at least one citation with lobe, got: ${JSON.stringify(done.entityCitations)}`
    );
    console.log(
      `   ↳ deltas=${deltaFrames.length}, chars=${streamedText.length}, entityCitations=${done.entityCitations.length}`
    );
  });

  await runTest('GET /api/insights returns 200 with insights array and rawStats (never 500)', async () => {
    const res = await fetchWithJar(jar, `${baseUrl}/api/insights`);
    assert.equal(res.status, 200, `Expected 200 from GET /api/insights, got ${res.status}`);
    const body = await res.json();
    assert.ok(Array.isArray(body.insights) && body.insights.length >= 1, 'Expected non-empty insights array');
    assert.ok(body.rawStats && typeof body.rawStats === 'object', 'Expected rawStats object');
    assert.equal(typeof body.rawStats.totalEntries, 'number');
    console.log(`   ↳ insights=${body.insights.length}, totalEntries=${body.rawStats.totalEntries}`);
  });
}

async function main(): Promise<void> {
  console.log('🧪 Running M2 Black-Box Acceptance & Regression Test Suite...\n');

  await runTest('demo-brain exports cover all 10 hubs, all 6 lobes, >=3 superseded facts, and rich MindState', () => {
    testDemoBrainExports();
  });

  await runTest('subconscious-engine deterministic analyzers detect errors, patterns, and handle empty graphs', () => {
    testSubconsciousDeterministicEngine();
  });

  await runTest('decision-simulator exports simulateScenario and DecisionSimulationResult contract', () => {
    testDecisionSimulatorExports();
  });

  const args = process.argv.slice(2);
  if (args.includes('--live')) {
    const baseUrlArg = args.find((a) => a.startsWith('--url='));
    const baseUrl = (baseUrlArg ? baseUrlArg.slice('--url='.length) : process.env.TEST_BASE_URL) || 'http://localhost:3001';
    await runLiveHttpTests(baseUrl);
  } else {
    console.log('\nℹ️  Skipped live HTTP checks (pass --live to test against http://localhost:3001)');
  }

  console.log('\n🎉 ALL M2 BLACK-BOX TESTS PASSED!');
}

main().catch((err) => {
  console.error('\n❌ M2 BLACK-BOX TEST FAILED:', err);
  process.exit(1);
});
