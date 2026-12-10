import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
// @ts-expect-error d3-force-3d does not ship TypeScript declarations
import { forceSimulation, forceLink, forceManyBody, forceCenter } from 'd3-force-3d';
import { StreamingTagFilter, stripReasoningAndDSML } from '../src/lib/stream-tag-filter';
import {
  BRAIN_LOBES,
  BRAIN_LOBE_LIST,
  clampNodeToBrainLobe,
  clampPointToBrainShell,
  createSeededRandom,
  isInsideBrainShell,
  mapEntityToBrainLobe,
  type BrainLobeId,
} from '../src/lib/graph/neural-atlas';
import {
  DEMO_ENTITIES,
  DEMO_EDGES,
  DEMO_FACTS,
  buildDemoEntries,
} from '../src/lib/demo-brain';
import {
  runSubconsciousSynthesis,
  getOrRefreshMindState,
} from '../src/lib/subconscious-engine';
import { simulateScenario } from '../src/lib/decision-simulator';

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function getNodeRole(node: any): 'user' | 'hub' | 'category' | 'leaf' {
  if (node.isUser) return 'user';
  if (node.isDomainHub || node.props?.is_domain_hub) return 'hub';
  if (node.isCategory || node.props?.is_category) return 'category';
  return 'leaf';
}

function runD3ContainmentSimulation(rawNodes: any[], rawLinks: any[], label: string): void {
  const rootNode = rawNodes.find((n) => n.isUser) || rawNodes[0];
  const rootId = rootNode?.id;
  const adj = new Map<string, string[]>();

  for (const l of rawLinks) {
    const s = typeof l.source === 'object' ? l.source.id : String(l.source);
    const t = typeof l.target === 'object' ? l.target.id : String(l.target);
    if (!adj.has(s)) adj.set(s, []);
    if (!adj.has(t)) adj.set(t, []);
    adj.get(s)!.push(t);
    adj.get(t)!.push(s);
  }

  const nodeLobeMap = new Map<string, BrainLobeId>();
  const lobeQueue: string[] = [];
  if (rootId) nodeLobeMap.set(rootId, 'limbic');

  for (const n of rawNodes) {
    const role = getNodeRole(n);
    if (role === 'hub') {
      const hubLobe = mapEntityToBrainLobe({
        name: n.name,
        type: n.type,
        isDomainHub: true,
        domainName: n.name,
      });
      nodeLobeMap.set(n.id, hubLobe);
      lobeQueue.push(n.id);
    }
  }

  while (lobeQueue.length > 0) {
    const currId = lobeQueue.shift()!;
    const currLobe = nodeLobeMap.get(currId)!;
    for (const neighborId of adj.get(currId) || []) {
      if (neighborId === rootId || nodeLobeMap.has(neighborId)) continue;
      nodeLobeMap.set(neighborId, currLobe);
      lobeQueue.push(neighborId);
    }
  }

  const nodes = rawNodes.map((n) => {
    const role = getNodeRole(n);
    const lobeId: BrainLobeId =
      nodeLobeMap.get(n.id) ??
      mapEntityToBrainLobe({
        name: n.name,
        type: n.type,
        isUser: n.isUser,
        isDomainHub: role === 'hub',
        domainName: n.props?.domain,
      });
    nodeLobeMap.set(n.id, lobeId);

    const pos = { x: 0, y: 0, z: 0 };
    if (role !== 'user') {
      const lobe = BRAIN_LOBES[lobeId] ?? BRAIN_LOBES.frontal;
      const rand = createSeededRandom(hashString(n.id || n.name || 'node'));
      const spread = role === 'hub' ? 0.28 : role === 'category' ? 0.55 : 0.78;
      pos.x = lobe.center.x + (rand() * 2 - 1) * lobe.radii.rx * spread;
      pos.y = lobe.center.y + (rand() * 2 - 1) * lobe.radii.ry * spread;
      pos.z = lobe.center.z + (rand() * 2 - 1) * lobe.radii.rz * spread;
    }
    clampNodeToBrainLobe(pos, lobeId, role);

    return {
      ...n,
      lobeId,
      nodeRole: role,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      ...(role === 'user' ? { fx: 0, fy: 0, fz: 0 } : {}),
    };
  });

  const links = rawLinks.map((l: any) => ({
    ...l,
    source: typeof l.source === 'object' ? l.source.id : String(l.source),
    target: typeof l.target === 'object' ? l.target.id : String(l.target),
  }));

  const clampAll = () => {
    for (const node of nodes) {
      const role = node.nodeRole ?? getNodeRole(node);
      const lobeId: BrainLobeId = node.lobeId ?? 'frontal';
      const pos = {
        x: Number.isFinite(node.x) ? node.x : 0,
        y: Number.isFinite(node.y) ? node.y : 0,
        z: Number.isFinite(node.z) ? node.z : 0,
      };
      clampNodeToBrainLobe(pos, lobeId, role);
      if (!isInsideBrainShell(pos, lobeId)) {
        clampPointToBrainShell(pos, lobeId, 0.84);
      }
      node.x = pos.x;
      node.y = pos.y;
      node.z = pos.z;
    }
  };

  const sim = forceSimulation(nodes, 3)
    .force(
      'link',
      forceLink(links)
        .id((d: any) => d.id)
        .distance((link: any) => {
          const src = typeof link.source === 'object' ? link.source : null;
          const tgt = typeof link.target === 'object' ? link.target : null;
          if (src?.isUser || tgt?.isUser) return 48;
          if (src?.isDomainHub || tgt?.isDomainHub) return 28;
          if (src?.isCategory || tgt?.isCategory) return 18;
          return 14;
        })
    )
    .force(
      'charge',
      forceManyBody().strength((node: any) => {
        if (node.isUser) return -120;
        if (node.nodeRole === 'hub' || node.isDomainHub) return -75;
        if (node.nodeRole === 'category' || node.isCategory) return -40;
        return -22 - Math.min(18, (node.connectionCount || 0) * 2);
      })
    )
    .force('center', forceCenter().strength(0.02))
    .stop();

  const brainLobeForce = (() => {
    let nodesRef: any[] = [];
    const force = (alpha: number) => {
      for (const node of nodesRef) {
        const role = node.nodeRole ?? getNodeRole(node);
        const lobeId: BrainLobeId = node.lobeId ?? 'frontal';
        if (role === 'user') {
          node.x = node.y = node.z = node.vx = node.vy = node.vz = 0;
          continue;
        }
        const lobe = BRAIN_LOBES[lobeId] ?? BRAIN_LOBES.frontal;
        const pull = role === 'hub' ? 0.26 : role === 'category' ? 0.16 : 0.08;
        const k = pull * alpha;
        node.vx = (node.vx || 0) + (lobe.center.x - node.x) * k;
        node.vy = (node.vy || 0) + (lobe.center.y - node.y) * k;
        node.vz = (node.vz || 0) + (lobe.center.z - node.z) * k;
        const pos = { x: node.x, y: node.y, z: node.z };
        clampNodeToBrainLobe(pos, lobeId, role);
        node.x = pos.x;
        node.y = pos.y;
        node.z = pos.z;
      }
    };
    force.initialize = (initNodes: any[]) => {
      nodesRef = initNodes || [];
      clampAll();
    };
    return force;
  })();

  sim.force('brainLobe', brainLobeForce as any);

  for (let tick = 0; tick < 250; tick++) {
    sim.tick();
    clampAll();
    for (const n of nodes) {
      assert.ok(
        isInsideBrainShell(n, n.lobeId) && isInsideBrainShell(n),
        `[${label}] Node "${n.name}" (${n.lobeId}) escaped brain shell on tick ${tick}: (${n.x}, ${n.y}, ${n.z})`
      );
      if (n.isUser) {
        assert.deepEqual({ x: n.x, y: n.y, z: n.z }, { x: 0, y: 0, z: 0 });
      }
    }
  }

  // Extreme drag boundary check across all nodes
  for (const n of nodes) {
    const role = n.nodeRole ?? getNodeRole(n);
    const lobeId: BrainLobeId = n.lobeId ?? 'frontal';
    for (const extreme of [
      { x: 1000, y: 1000, z: 1000 },
      { x: -1000, y: -1000, z: -1000 },
    ]) {
      const pos = { ...extreme };
      clampNodeToBrainLobe(pos, lobeId, role);
      assert.ok(
        isInsideBrainShell(pos, lobeId) && isInsideBrainShell(pos),
        `[${label}] Extreme drag escaped brain shell for ${n.name} (${lobeId})`
      );
    }
  }

  console.log(`✅ D3 containment verified (${label}: ${nodes.length} nodes, ${links.length} links, 250 ticks + extreme drags, 0 violations)`);
}

function testSyntheticMultiLobeD3(): void {
  const nodes: any[] = [
    { id: 'me', name: 'Me', type: 'person', isUser: true, connectionCount: 10 },
  ];
  const links: any[] = [];

  for (const lobe of BRAIN_LOBE_LIST) {
    const hubId = `hub-${lobe.id}`;
    nodes.push({
      id: hubId,
      name: lobe.domains[0] || lobe.name,
      type: 'other',
      isDomainHub: true,
      connectionCount: 6,
    });
    links.push({ source: 'me', target: hubId });

    for (let c = 0; c < 3; c++) {
      const catId = `cat-${lobe.id}-${c}`;
      nodes.push({
        id: catId,
        name: `Cat ${lobe.id} ${c}`,
        type: 'other',
        isCategory: true,
        connectionCount: 6,
      });
      links.push({ source: hubId, target: catId });

      for (let l = 0; l < 6; l++) {
        const leafId = `leaf-${lobe.id}-${c}-${l}`;
        nodes.push({
          id: leafId,
          name: `Leaf ${lobe.id} ${c}-${l}`,
          type: 'other',
          connectionCount: 2,
        });
        links.push({ source: catId, target: leafId });
      }
    }
  }

  links.push({ source: 'leaf-frontal-0-0', target: 'leaf-cerebellum-0-0' });
  links.push({ source: 'leaf-temporal-1-2', target: 'leaf-occipital-2-1' });
  links.push({ source: 'leaf-parietal-2-3', target: 'leaf-limbic-1-4' });

  runD3ContainmentSimulation(nodes, links, 'synthetic-133-multi-lobe');
}

function getCol(row: any, col: string): any {
  if (col.includes('->>')) {
    const [jsonCol, key] = col.split('->>');
    const val = row?.[jsonCol]?.[key];
    return val === undefined || val === null ? null : String(val);
  }
  return row?.[col];
}

function createInMemorySupabase() {
  const meId = '00000000-0000-0000-0000-000000000001';
  const entities = [
    { id: meId, user_id: 'u1', name: 'Dheeraj', type: 'person', props: { is_user: true }, summary: 'Software Engineer', deleted_at: null },
    ...DEMO_ENTITIES.map((e, idx) => ({
      id: `10000000-0000-0000-0000-${String(idx + 2).padStart(12, '0')}`,
      user_id: 'u1',
      name: e.name,
      type: e.type,
      summary: e.summary,
      props: e.props,
      start_date: e.start_date || null,
      deleted_at: null,
    })),
  ];
  const idByKey = new Map<string, string>([['me', meId]]);
  DEMO_ENTITIES.forEach((e, idx) => idByKey.set(e.key, entities[idx + 1].id));

  const tables: Record<string, any[]> = {
    entities,
    edges: DEMO_EDGES.map((ed, idx) => ({
      id: `edge-${idx}`,
      user_id: 'u1',
      src: idByKey.get(ed.srcKey),
      dst: idByKey.get(ed.dstKey),
      relation: ed.relation,
      occurred_on: ed.occurred_on || null,
      props: ed.props || {},
      deleted_at: null,
    })),
    entries: buildDemoEntries().map((en, idx) => ({
      id: `entry-${idx}`,
      user_id: 'u1',
      raw_text: en.raw_text,
      event_date: en.event_date,
      entered_at: `${en.event_date}T10:00:00Z`,
    })),
    facts: DEMO_FACTS.map((f, idx) => ({
      id: `fact-${idx}`,
      user_id: 'u1',
      entity_id: idByKey.get(f.entityKey),
      key: f.key,
      value: f.value,
      as_of: f.as_of,
      valid_from: f.valid_from || f.as_of,
      valid_to: f.valid_to || null,
      invalidated_at: f.invalidated_at || null,
      learned_at: f.as_of,
      supersedes_fact_id: null,
    })),
    entity_state_ledger: [],
  };

  const makeBuilder = (tableName: string) => {
    let rows = [...(tables[tableName] || [])];
    let op: 'select' | 'update' = 'select';
    let payloadData: any = null;
    let singleMode: 'single' | 'maybeSingle' | null = null;

    const builder: any = {
      select() { return builder; },
      eq(col: string, val: any) { rows = rows.filter((r) => getCol(r, col) === val); return builder; },
      neq(col: string, val: any) { rows = rows.filter((r) => getCol(r, col) !== val); return builder; },
      in(col: string, vals: any[]) { rows = rows.filter((r) => vals.includes(getCol(r, col))); return builder; },
      is(col: string, val: any) { rows = rows.filter((r) => (getCol(r, col) ?? null) === val); return builder; },
      not(col: string, opStr: string, val: any) {
        if (opStr === 'is' && val === null) {
          rows = rows.filter((r) => getCol(r, col) !== null && getCol(r, col) !== undefined);
        }
        return builder;
      },
      or() { return builder; },
      order() { return builder; },
      limit(n: number) { rows = rows.slice(0, n); return builder; },
      update(payload: any) { op = 'update'; payloadData = payload; return builder; },
      single() { singleMode = 'single'; return builder; },
      maybeSingle() { singleMode = 'maybeSingle'; return builder; },
      then(resolve: any) {
        if (op === 'update') {
          for (const r of rows) Object.assign(r, payloadData);
          return resolve({ data: rows, error: null });
        }
        if (singleMode === 'single') return resolve({ data: rows[0] || null, error: null });
        if (singleMode === 'maybeSingle') return resolve({ data: rows[0] || null, error: null });
        return resolve({ data: rows, error: null, count: rows.length });
      },
    };
    return builder;
  };

  return {
    auth: {
      getUser: async () => ({ data: { user: { id: 'u1' } } }),
    },
    from: (table: string) => makeBuilder(table),
    rpc: async () => ({ data: [], error: { message: 'rpc disabled in mock' } }),
  } as any;
}

async function testOfflineLLMFallbacks(): Promise<void> {
  const prevProvider = process.env.LLM_PROVIDER;
  const prevKey = process.env.LLM_API_KEY;
  const prevBase = process.env.LLM_BASE_URL;

  try {
    for (const badKey of ['', 'invalid-api-key']) {
      process.env.LLM_PROVIDER = 'openai';
      process.env.LLM_BASE_URL = 'http://127.0.0.1:59999';
      process.env.LLM_API_KEY = badKey;

      const mockSupabase = createInMemorySupabase();
      const mindState = await runSubconsciousSynthesis(mockSupabase, 'u1');
      assert.ok(mindState.vectors.career_score >= 0 && mindState.vectors.career_score <= 100);
      assert.ok((mindState.reconsolidation_diffs?.length || 0) >= 3);
      assert.ok((mindState.prediction_errors?.length || 0) >= 1);
      assert.ok((mindState.pattern_alerts?.length || 0) >= 1);

      const cachedState = await getOrRefreshMindState(mockSupabase, 'u1', false);
      assert.ok(cachedState.vectors.daily_thought.length > 0);

      const simResult = await simulateScenario('Should I relocate to Tokyo this year?', mockSupabase, 'u1');
      assert.ok(simResult.verdict.length > 0);
      assert.ok(simResult.success_probability >= 0 && simResult.success_probability <= 100);
      assert.ok(simResult.tactical_steps.length >= 1);

      console.log(`✅ Offline LLM fallback verified (LLM_API_KEY=${JSON.stringify(badKey)})`);
    }
  } finally {
    process.env.LLM_PROVIDER = prevProvider;
    process.env.LLM_API_KEY = prevKey;
    process.env.LLM_BASE_URL = prevBase;
  }
}

async function fetchDevCookieHeader(baseUrl: string): Promise<string> {
  const cookies = new Map<string, string>();
  let currentUrl = `${baseUrl}/api/auth/dev-login`;
  const currentInit: RequestInit = { method: 'GET', redirect: 'manual' };

  for (let i = 0; i <= 5; i++) {
    const headers = new Headers();
    const cookieStr = Array.from(cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookieStr) headers.set('cookie', cookieStr);

    const res = await fetch(currentUrl, { ...currentInit, headers });
    const headersAny = res.headers as unknown as { getSetCookie?: () => string[] };
    const setCookies: string[] =
      typeof headersAny.getSetCookie === 'function'
        ? headersAny.getSetCookie()
        : res.headers.get('set-cookie')
          ? [res.headers.get('set-cookie') as string]
          : [];

    for (const raw of setCookies) {
      const pair = raw.split(';')[0]?.trim() || '';
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        const name = pair.slice(0, eqIdx).trim();
        const value = pair.slice(eqIdx + 1).trim();
        if (value) cookies.set(name, value);
      }
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) break;
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    break;
  }

  const header = Array.from(cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
  assert.ok(header.length > 0, 'Expected /api/auth/dev-login to set auth cookies');
  return header;
}

function runStreamingFilter(text: string, chunkSize: number): string {
  const filter = new StreamingTagFilter();
  let out = '';
  for (let i = 0; i < text.length; i += chunkSize) {
    out += filter.push(text.slice(i, i + chunkSize));
  }
  out += filter.flush();
  return out;
}

function testStreamingTagFilterBoundaries(): void {
  const cases = [
    {
      name: '<think> block',
      input: 'Hello <think>internal reasoning with <angle> brackets</think> world!',
      expected: 'Hello  world!',
    },
    {
      name: '<|DSML|calls> block with prefix',
      input:
        'Answer: <|DSML|calls><|DSML|invoke name="find_entities"><|DSML|parameter name="q">Nikon</|DSML|parameter></|DSML|invoke></|DSML|calls>Nikon Z50.',
      expected: 'Answer: Nikon Z50.',
    },
    {
      name: 'Standalone <|DSML|invoke> block without <calls> wrapper',
      input:
        'Here is <|DSML|invoke name="find_entities"><|DSML|parameter name="query">Nikon</|DSML|parameter></|DSML|invoke>the answer.',
      expected: 'Here is the answer.',
    },
    {
      name: 'Spaced < | DSML | calls > block',
      input: 'Start < | DSML | calls >secret< / | DSML | calls > End',
      expected: 'Start  End',
    },
    {
      name: 'Spaced standalone < | DSML | invoke > block',
      input: 'Pre < | DSML | invoke name="x" >< | DSML | parameter name="a" >secret< / | DSML | parameter >< / | DSML | invoke > Post',
      expected: 'Pre  Post',
    },
    {
      name: 'Normal math < and > comparisons',
      input: '2 < 3 and 5 > 4 < 10',
      expected: '2 < 3 and 5 > 4 < 10',
    },
  ];

  for (const c of cases) {
    assert.equal(
      stripReasoningAndDSML(c.input),
      c.expected,
      `stripReasoningAndDSML failed for [${c.name}]`
    );
    for (let size = 1; size <= 15; size++) {
      const actual = runStreamingFilter(c.input, size);
      assert.equal(
        actual,
        c.expected,
        `StreamingTagFilter failed for [${c.name}] at chunkSize=${size}: got ${JSON.stringify(actual)}`
      );
    }
  }

  console.log(`✅ StreamingTagFilter & stripReasoningAndDSML verified across ${cases.length} cases x chunk sizes 1..15`);
}

async function testLiveMCPGetLifeVectors(): Promise<void> {
  const repoRoot = path.resolve(__dirname, '..');
  await new Promise<void>((resolve, reject) => {
    const child = spawn('npm', ['run', 'mcp', '--silent'], {
      cwd: repoRoot,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });

    const requests = [
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'get_life_vectors', arguments: {} },
      }),
    ];
    for (const r of requests) child.stdin.write(r + '\n');
    child.stdin.end();

    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`MCP server timeout. stdout=${stdout}, stderr=${stderr}`));
    }, 15000);

    child.on('exit', (code) => {
      clearTimeout(timer);
      try {
        assert.equal(code, 0, `MCP exited with ${code}: ${stderr}`);
        const lines = stdout
          .trim()
          .split('\n')
          .filter(Boolean)
          .map((l) => JSON.parse(l));
        const vecResp = lines.find((l) => l.id === 3);
        const text = vecResp?.result?.content?.[0]?.text;
        assert.ok(text, `Expected MCP get_life_vectors content, got: ${JSON.stringify(vecResp)}`);
        const parsed = JSON.parse(text);
        assert.ok(parsed.vectors && typeof parsed.vectors.career_score === 'number', `Expected populated vectors from live DB, got: ${text}`);
        assert.ok(Array.isArray(parsed.tensions) && parsed.tensions.length >= 1, `Expected non-empty tensions from live DB, got: ${text}`);
        console.log(`✅ MCP get_life_vectors verified against live DB (user=${parsed.user}, tensions=${parsed.tensions.length})`);
        resolve();
      } catch (err) {
        reject(err);
      }
    });
  });
}

async function testLiveAskBFSLobeCitations(baseUrl: string, cookieHeader: string): Promise<void> {
  const res = await fetch(`${baseUrl}/api/ask`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie: cookieHeader,
    },
    body: JSON.stringify({
      question: 'What camera and Lighting Equipment do I use?',
      stream: false,
    }),
  });
  assert.equal(res.status, 200, `Expected 200 from POST /api/ask, got ${res.status}`);
  const body = await res.json();
  assert.ok(Array.isArray(body.entityCitations), 'Expected entityCitations array');
  const lightingCit = body.entityCitations.find(
    (c: any) => String(c.name || '').toLowerCase() === 'lighting equipment'
  );
  if (lightingCit) {
    assert.equal(
      lightingCit.lobe,
      'occipital',
      `Expected Lighting Equipment to inherit occipital lobe via Photography hub, got ${lightingCit.lobe}`
    );
  }
  const nikonCit = body.entityCitations.find(
    (c: any) => /nikon/i.test(String(c.name || ''))
  );
  if (nikonCit) {
    assert.equal(nikonCit.lobe, 'occipital');
  }
  assert.ok(lightingCit || nikonCit, `Expected Lighting Equipment or Nikon citation in ${JSON.stringify(body.entityCitations)}`);
  console.log(
    `✅ POST /api/ask BFS parent-hub lobe inheritance verified (${body.entityCitations.map((c: any) => `${c.name}:${c.lobe}`).join(', ')})`
  );
}

async function main(): Promise<void> {
  console.log('🧪 Running Challenger Boundary & Simulation Probes...\n');

  testStreamingTagFilterBoundaries();
  testSyntheticMultiLobeD3();
  await testOfflineLLMFallbacks();

  const args = process.argv.slice(2);
  if (args.includes('--live')) {
    const baseUrlArg = args.find((a) => a.startsWith('--url='));
    const baseUrl = (baseUrlArg ? baseUrlArg.slice('--url='.length) : process.env.TEST_BASE_URL) || 'http://localhost:3001';
    const cookieHeader = await fetchDevCookieHeader(baseUrl);
    const res = await fetch(`${baseUrl}/api/graph`, { headers: { cookie: cookieHeader } });
    assert.equal(res.status, 200);
    const data = await res.json();
    runD3ContainmentSimulation(data.nodes || [], data.links || [], 'live-api-graph');
    await testLiveAskBFSLobeCitations(baseUrl, cookieHeader);
    await testLiveMCPGetLifeVectors();
  }

  console.log('\n🎉 ALL CHALLENGER PROBES COMPLETED!');
}

main().catch((err) => {
  console.error('❌ Challenger probe failed:', err);
  process.exit(1);
});
