import { execFileSync, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getOrCreateMeEntity } from '@/lib/db';
import { isCategoryName, isDomainHubName } from '@/lib/graph-hierarchy';
import { computeAndCacheFingerprint } from '@/lib/server/fingerprint';
import {
  compileHippocampusDataset,
  serializeExamplesToJsonl,
} from '@/lib/neocortex/dataset-compiler';
import {
  NEOCORTEX_BASE_MODELS,
  type CompiledNeocortexDataset,
  type NeocortexHardwareInfo,
  type NeocortexJobStatus,
  type NeocortexPreferences,
  type NeocortexServerStatus,
  type NeocortexSnapshotManifest,
} from '@/lib/neocortex/types';

export const NEOCORTEX_DEFAULT_PORT = 8787;
export const NEOCORTEX_DEFAULT_URL = `http://127.0.0.1:${NEOCORTEX_DEFAULT_PORT}`;

const SNAPSHOT_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;

export function sanitizeNeocortexUserScope(userId: string): string {
  const safe = String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (safe.length < 4) {
    throw new Error('Valid userId is required for Neocortex isolation.');
  }
  return safe;
}

export function isLocalNeocortexRuntimeAllowed(): boolean {
  return process.env.NODE_ENV === 'development' || process.env.EXOCORTEX_ENABLE_LOCAL_MLX === '1';
}

export function getNeocortexPaths(userId?: string) {
  const root = path.join(process.cwd(), '.neocortex');
  const sharedJobsDir = path.join(root, 'jobs');
  const userBase = userId ? path.join(root, 'users', sanitizeNeocortexUserScope(userId)) : root;
  return {
    root,
    userBase,
    venvPython: path.join(root, 'venv', 'bin', 'python'),
    datasetsDir: path.join(userBase, 'datasets'),
    snapshotsDir: path.join(userBase, 'snapshots'),
    jobsDir: path.join(userBase, 'jobs'),
    statusPath: path.join(userBase, 'jobs', 'current-status.json'),
    serverPidPath: path.join(sharedJobsDir, 'server.pid'),
    serverOwnerPath: path.join(sharedJobsDir, 'server-owner.json'),
    serverLogPath: path.join(sharedJobsDir, 'server.log'),
    trainScript: path.join(process.cwd(), 'scripts', 'neocortex', 'train.py'),
    serveScript: path.join(process.cwd(), 'scripts', 'neocortex', 'serve.py'),
    setupScript: path.join(process.cwd(), 'scripts', 'neocortex', 'setup.sh'),
  };
}

export function ensureNeocortexDirs(userId?: string) {
  const p = getNeocortexPaths(userId);
  fs.mkdirSync(p.datasetsDir, { recursive: true });
  fs.mkdirSync(p.snapshotsDir, { recursive: true });
  fs.mkdirSync(p.jobsDir, { recursive: true });
  fs.mkdirSync(path.dirname(p.serverPidPath), { recursive: true });
}

export function getNeocortexServerOwner(): string | null {
  const { serverOwnerPath } = getNeocortexPaths();
  if (!fs.existsSync(serverOwnerPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(serverOwnerPath, 'utf8'));
    return typeof parsed?.ownerUserId === 'string' && parsed.ownerUserId ? parsed.ownerUserId : null;
  } catch {
    return null;
  }
}

export function isValidSnapshotId(id: string): boolean {
  return SNAPSHOT_ID_RE.test(id);
}

function isPidAlive(pid: number | null | undefined): boolean {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

let cachedHardware: { info: NeocortexHardwareInfo; at: number } | null = null;

export function detectHardwareInfo(forceRefresh = false): NeocortexHardwareInfo {
  if (!forceRefresh && cachedHardware && Date.now() - cachedHardware.at < 30_000) {
    return cachedHardware.info;
  }

  const platform = os.platform();
  const arch = os.arch();
  const isAppleSilicon = platform === 'darwin' && arch === 'arm64';
  const totalMemoryGb = Math.round(os.totalmem() / (1024 * 1024 * 1024));

  let chipName = os.cpus()?.[0]?.model || `${platform} ${arch}`;
  if (platform === 'darwin') {
    try {
      const out = execFileSync('sysctl', ['-n', 'machdep.cpu.brand_string'], {
        encoding: 'utf8',
        timeout: 1500,
      }).trim();
      if (out) chipName = out;
    } catch {
      // keep fallback
    }
  }

  const paths = getNeocortexPaths();
  let pythonPath: string | null = null;
  let mlxInstalled = false;
  let mlxVersion: string | null = null;
  let mlxLmVersion: string | null = null;

  const candidates = [paths.venvPython, 'python3'];
  for (const py of candidates) {
    if (py !== 'python3' && !fs.existsSync(py)) continue;
    try {
      const out = execFileSync(
        py,
        [
          '-c',
          'import json, mlx, mlx_lm; print(json.dumps({"mlx": getattr(mlx, "__version__", "ok"), "mlx_lm": getattr(mlx_lm, "__version__", "ok")}))',
        ],
        { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }
      ).trim();
      const parsed = JSON.parse(out);
      pythonPath = py;
      mlxInstalled = true;
      mlxVersion = parsed.mlx || 'ok';
      mlxLmVersion = parsed.mlx_lm || 'ok';
      break;
    } catch {
      // try next python candidate
    }
  }

  const info: NeocortexHardwareInfo = {
    platform,
    arch,
    isAppleSilicon,
    chipName,
    totalMemoryGb,
    mlxInstalled,
    mlxVersion,
    mlxLmVersion,
    pythonPath,
  };
  cachedHardware = { info, at: Date.now() };
  return info;
}

export function listSnapshots(userId: string): NeocortexSnapshotManifest[] {
  if (!userId) return [];
  const { snapshotsDir } = getNeocortexPaths(userId);
  if (!fs.existsSync(snapshotsDir)) return [];

  const manifests: NeocortexSnapshotManifest[] = [];
  for (const entry of fs.readdirSync(snapshotsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(snapshotsDir, entry.name, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as NeocortexSnapshotManifest;
      // Enforce strict owner verification: reject if manifest belongs to another user
      if (parsed.ownerUserId && parsed.ownerUserId !== userId) continue;
      manifests.push(parsed);
    } catch {
      // skip malformed manifest
    }
  }

  return manifests.sort(
    (a, b) =>
      (b.version || 0) - (a.version || 0) ||
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );
}

export function getSnapshotById(
  snapshotId: string,
  userId: string
): {
  manifest: NeocortexSnapshotManifest;
  dir: string;
  adapterFilePath: string;
} | null {
  if (!userId || !isValidSnapshotId(snapshotId)) return null;
  const { snapshotsDir } = getNeocortexPaths(userId);
  const dir = path.join(snapshotsDir, snapshotId);
  const manifestPath = path.join(dir, 'manifest.json');
  const adapterFilePath = path.join(dir, 'adapters.safetensors');
  if (!fs.existsSync(manifestPath) || !fs.existsSync(adapterFilePath)) return null;
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as NeocortexSnapshotManifest;
    if (manifest.ownerUserId && manifest.ownerUserId !== userId) {
      return null;
    }
    return { manifest, dir, adapterFilePath };
  } catch {
    return null;
  }
}

export function getCurrentJobStatus(userId: string): NeocortexJobStatus | null {
  if (!userId) return null;
  const { statusPath } = getNeocortexPaths(userId);
  if (!fs.existsSync(statusPath)) return null;
  try {
    const status = JSON.parse(fs.readFileSync(statusPath, 'utf8')) as NeocortexJobStatus;
    const activeStates = new Set(['preparing', 'downloading', 'training', 'evaluating']);
    if (activeStates.has(status.state) && status.pid && !isPidAlive(status.pid)) {
      status.state = 'error';
      status.error = 'Background training process exited unexpectedly.';
      status.message = status.error;
      status.updatedAt = new Date().toISOString();
      fs.writeFileSync(statusPath, JSON.stringify(status, null, 2));
    }
    return status;
  } catch {
    return null;
  }
}

export function cancelCurrentTrainingJob(userId: string): { cancelled: boolean; message: string } {
  const status = getCurrentJobStatus(userId);
  if (!status || !['preparing', 'downloading', 'training', 'evaluating'].includes(status.state)) {
    return { cancelled: false, message: 'No active training job running.' };
  }
  if (status.pid && isPidAlive(status.pid)) {
    try {
      process.kill(status.pid, 'SIGTERM');
    } catch {
      // ignore
    }
  }
  const { statusPath, snapshotsDir } = getNeocortexPaths(userId);
  if (status.snapshotId && isValidSnapshotId(status.snapshotId)) {
    const partialDir = path.join(snapshotsDir, status.snapshotId);
    const manifestPath = path.join(partialDir, 'manifest.json');
    if (fs.existsSync(partialDir) && !fs.existsSync(manifestPath)) {
      try {
        fs.rmSync(partialDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }
  const next: NeocortexJobStatus = {
    ...status,
    state: 'cancelled',
    message: 'Sleep consolidation cancelled by user.',
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(statusPath, JSON.stringify(next, null, 2));
  return { cancelled: true, message: 'Training job cancelled.' };
}

export async function getNeocortexPrefs(
  supabase: SupabaseClient,
  userId: string
): Promise<NeocortexPreferences> {
  const me = await getOrCreateMeEntity(supabase, userId);
  const raw = (me.props || {})?.neocortex || {};
  return {
    enabled: Boolean(raw.enabled),
    activeSnapshotId: typeof raw.activeSnapshotId === 'string' ? raw.activeSnapshotId : null,
    serverUrl: typeof raw.serverUrl === 'string' && raw.serverUrl ? raw.serverUrl : NEOCORTEX_DEFAULT_URL,
    baseModel:
      typeof raw.baseModel === 'string' && raw.baseModel
        ? raw.baseModel
        : NEOCORTEX_BASE_MODELS[0].hfRepo,
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

export async function saveNeocortexPrefs(
  supabase: SupabaseClient,
  userId: string,
  patch: Partial<NeocortexPreferences>
): Promise<NeocortexPreferences> {
  const me = await getOrCreateMeEntity(supabase, userId);
  const props = { ...((me.props || {}) as Record<string, any>) };
  const current = await getNeocortexPrefs(supabase, userId);
  const next: NeocortexPreferences = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  props.neocortex = next;
  await supabase.from('entities').update({ props }).eq('id', me.id).eq('user_id', userId);
  return next;
}

export async function loadAndCompileUserDataset(
  supabase: SupabaseClient,
  userId: string,
  options?: { baseModel?: string; loraRank?: number; iters?: number }
): Promise<CompiledNeocortexDataset> {
  const me = await getOrCreateMeEntity(supabase, userId);
  const props = (me.props || {}) as Record<string, any>;

  const [{ data: entities }, { data: edges }, { data: entries }, { data: facts }, fingerprint] =
    await Promise.all([
      supabase
        .from('entities')
        .select('id, name, type, summary, aliases, props')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .limit(1000),
      supabase
        .from('edges')
        .select('src, dst, relation, occurred_on')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .limit(2000),
      supabase
        .from('entries')
        .select('id, raw_text, event_date, entered_at, source')
        .eq('user_id', userId)
        .order('entered_at', { ascending: false })
        .limit(1000),
      supabase
        .from('facts')
        .select('entity_id, key, value, valid_from')
        .eq('user_id', userId)
        .is('invalidated_at', null)
        .limit(1500),
      computeAndCacheFingerprint(supabase, userId).catch(() => null),
    ]);

  return compileHippocampusDataset(
    {
      userName: me.name || 'Me',
      meId: me.id,
      entities: (entities || []).map((e) => ({
        ...e,
        isDomainHub: Boolean(e.props?.is_domain_hub || isDomainHubName(e.name)),
        isCategory: Boolean(e.props?.is_category || isCategoryName(e.name)),
      })),
      edges: edges || [],
      entries: entries || [],
      facts: facts || [],
      fingerprint,
      mindState: props.mind_state || null,
      savedHeuristics: Array.isArray(props.heuristics) ? props.heuristics : [],
    },
    options
  );
}

export async function startTrainingJob(
  supabase: SupabaseClient,
  userId: string,
  params: {
    baseModel?: string;
    loraRank?: number;
    loraLayers?: number;
    iters?: number;
    learningRate?: number;
    label?: string;
  }
): Promise<{ job: NeocortexJobStatus; dataset: CompiledNeocortexDataset }> {
  if (!isLocalNeocortexRuntimeAllowed()) {
    throw new Error('Local MLX Neocortex training is disabled on shared hosted deployments.');
  }

  const hw = detectHardwareInfo(true);
  if (!hw.mlxInstalled || !hw.pythonPath) {
    throw new Error(
      'Apple Silicon MLX runtime is not installed yet. Run `bash scripts/neocortex/setup.sh` first.'
    );
  }

  const active = getCurrentJobStatus(userId);
  if (active && ['preparing', 'downloading', 'training', 'evaluating'].includes(active.state)) {
    throw new Error(`A sleep consolidation job (${active.snapshotId}) is already running.`);
  }

  ensureNeocortexDirs(userId);
  const paths = getNeocortexPaths(userId);

  const baseModel = params.baseModel || NEOCORTEX_BASE_MODELS[0].hfRepo;
  const loraRank = Math.max(4, Math.min(32, Number(params.loraRank || 8)));
  const loraLayers = Math.max(4, Math.min(16, Number(params.loraLayers || 8)));
  const iters = Math.max(15, Math.min(400, Number(params.iters || 45)));
  const learningRate = Number(params.learningRate || 3e-5);

  const dataset = await loadAndCompileUserDataset(supabase, userId, {
    baseModel,
    loraRank,
    iters,
  });

  if (dataset.trainExamples.length < 4) {
    throw new Error('Add at least 5 memories to your graph before training Neocortex weights.');
  }

  const existing = listSnapshots(userId);
  const nextVersion = existing.reduce((max, s) => Math.max(max, s.version || 0), 0) + 1;
  const dateSlug = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const snapshotId = `neocortex-v${nextVersion}-${dateSlug}`;
  const jobId = `job-${Date.now()}`;

  const dataDir = path.join(paths.datasetsDir, snapshotId);
  const snapshotDir = path.join(paths.snapshotsDir, snapshotId);
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(snapshotDir, { recursive: true });

  fs.writeFileSync(path.join(dataDir, 'train.jsonl'), serializeExamplesToJsonl(dataset.trainExamples));
  fs.writeFileSync(path.join(dataDir, 'valid.jsonl'), serializeExamplesToJsonl(dataset.validExamples));
  fs.writeFileSync(path.join(dataDir, 'Modelfile'), dataset.ollamaModelfile);

  const evalPrompts = [
    'Who am I? Summarize my life and core anchors in first person.',
    'What gives me energy vs what drains me?',
    dataset.samplePreviews.find((s) => s.axis === 'episodic')?.prompt ||
      dataset.samplePreviews.find((s) => s.axis === 'relational')?.prompt ||
      'What are my key memories?',
  ];

  const systemPrompt = dataset.trainExamples[0]?.messages[0]?.content || '';
  const jobConfigPath = path.join(paths.jobsDir, `${jobId}.config.json`);
  fs.writeFileSync(
    jobConfigPath,
    JSON.stringify(
      {
        jobId,
        snapshotId,
        ownerUserId: userId,
        version: nextVersion,
        label: params.label?.trim() || `Neocortex v${nextVersion}`,
        userName: dataset.userName,
        baseModel,
        dataDir,
        snapshotDir,
        statusPath: paths.statusPath,
        loraRank,
        loraLayers,
        iters,
        learningRate,
        batchSize: 1,
        maxSeqLength: 1024,
        datasetHash: dataset.datasetHash,
        trainCount: dataset.trainExamples.length,
        validCount: dataset.validExamples.length,
        axisCounts: dataset.axisCounts,
        evalPrompts,
        systemPrompt,
      },
      null,
      2
    )
  );

  const initialStatus: NeocortexJobStatus = {
    jobId,
    snapshotId,
    state: 'preparing',
    pid: null,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    baseModel,
    step: 0,
    totalSteps: iters,
    progressPct: 1,
    trainLoss: null,
    valLoss: null,
    tokensPerSec: null,
    peakMemoryGb: null,
    etaSeconds: null,
    message: 'Launching Apple Silicon MLX LoRA sleep trainer...',
    error: null,
    lossCurve: [],
    logs: ['[neocortex] Spawning MLX consolidation daemon...'],
  };
  fs.writeFileSync(paths.statusPath, JSON.stringify(initialStatus, null, 2));

  const child = spawn(hw.pythonPath, [paths.trainScript, '--config', jobConfigPath], {
    cwd: process.cwd(),
    detached: true,
    stdio: 'ignore',
  });
  child.unref();

  initialStatus.pid = child.pid ?? null;
  fs.writeFileSync(paths.statusPath, JSON.stringify(initialStatus, null, 2));

  return { job: initialStatus, dataset };
}

export async function getServerStatus(serverUrl = NEOCORTEX_DEFAULT_URL): Promise<NeocortexServerStatus> {
  const fallback: NeocortexServerStatus = {
    running: false,
    url: serverUrl,
    pid: null,
    baseModel: null,
    activeSnapshotId: null,
    adapterLoaded: false,
    startedAt: null,
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 700);
    const res = await fetch(`${serverUrl.replace(/\/+$/, '')}/health`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);
    if (!res.ok) return fallback;
    const data = await res.json();
    return {
      running: Boolean(data.ok),
      url: serverUrl,
      pid: typeof data.pid === 'number' ? data.pid : null,
      baseModel: data.baseModel || null,
      activeSnapshotId: data.activeSnapshotId || null,
      adapterLoaded: Boolean(data.adapterLoaded),
      startedAt: data.startedAt || null,
    };
  } catch {
    return fallback;
  }
}

export async function startOrSwitchNeocortexServer(
  snapshotId: string,
  userId: string
): Promise<NeocortexServerStatus> {
  if (!isLocalNeocortexRuntimeAllowed()) {
    throw new Error('Local MLX Neocortex inference server is disabled on shared hosted deployments.');
  }

  const snap = getSnapshotById(snapshotId, userId);
  if (!snap) {
    throw new Error(`Snapshot "${snapshotId}" not found for this account.`);
  }

  const hw = detectHardwareInfo();
  if (!hw.mlxInstalled || !hw.pythonPath) {
    throw new Error('MLX runtime is not installed.');
  }

  ensureNeocortexDirs(userId);
  const paths = getNeocortexPaths(userId);

  const current = await getServerStatus(NEOCORTEX_DEFAULT_URL);
  if (current.running) {
    if (
      getNeocortexServerOwner() === userId &&
      current.activeSnapshotId === snap.manifest.id &&
      current.baseModel === snap.manifest.baseModel &&
      current.adapterLoaded
    ) {
      return current;
    }

    const res = await fetch(`${NEOCORTEX_DEFAULT_URL}/switch-adapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseModel: snap.manifest.baseModel,
        adapterPath: snap.dir,
        snapshotId: snap.manifest.id,
      }),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Failed to switch adapter: ${errBody}`);
    }
    fs.writeFileSync(
      paths.serverOwnerPath,
      JSON.stringify({ ownerUserId: userId, snapshotId: snap.manifest.id, updatedAt: new Date().toISOString() })
    );
    return await getServerStatus(NEOCORTEX_DEFAULT_URL);
  }

  const outFd = fs.openSync(paths.serverLogPath, 'a');

  const child = spawn(
    hw.pythonPath,
    [
      paths.serveScript,
      '--host',
      '127.0.0.1',
      '--port',
      String(NEOCORTEX_DEFAULT_PORT),
      '--model',
      snap.manifest.baseModel,
      '--adapter-path',
      snap.dir,
      '--snapshot-id',
      snap.manifest.id,
    ],
    {
      cwd: process.cwd(),
      detached: true,
      stdio: ['ignore', outFd, outFd],
    }
  );
  child.unref();
  fs.closeSync(outFd);

  if (child.pid) {
    fs.writeFileSync(paths.serverPidPath, String(child.pid));
  }
  fs.writeFileSync(
    paths.serverOwnerPath,
    JSON.stringify({ ownerUserId: userId, snapshotId: snap.manifest.id, updatedAt: new Date().toISOString() })
  );

  // Wait up to 35 seconds for MLX model & safetensors adapter to finish loading onto GPU
  const deadline = Date.now() + 35_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 800));
    const health = await getServerStatus(NEOCORTEX_DEFAULT_URL);
    if (health.running) {
      return health;
    }
    if (child.pid && !isPidAlive(child.pid)) {
      const logTail = fs.existsSync(paths.serverLogPath)
        ? fs.readFileSync(paths.serverLogPath, 'utf8').slice(-500)
        : '';
      throw new Error(`Neocortex server exited during startup. ${logTail}`);
    }
  }

  throw new Error('Timed out waiting for Neocortex MLX server to load weights.');
}

export async function stopNeocortexServer(): Promise<{ stopped: boolean }> {
  const current = await getServerStatus(NEOCORTEX_DEFAULT_URL);
  const { serverPidPath, serverOwnerPath } = getNeocortexPaths();

  const pids = new Set<number>();
  if (current.pid) pids.add(current.pid);
  if (fs.existsSync(serverPidPath)) {
    const raw = parseInt(fs.readFileSync(serverPidPath, 'utf8').trim(), 10);
    if (Number.isInteger(raw) && raw > 0) pids.add(raw);
    try {
      fs.unlinkSync(serverPidPath);
    } catch {
      // ignore
    }
  }
  if (fs.existsSync(serverOwnerPath)) {
    try {
      fs.unlinkSync(serverOwnerPath);
    } catch {
      // ignore
    }
  }

  let killed = false;
  for (const pid of pids) {
    if (isPidAlive(pid)) {
      try {
        process.kill(pid, 'SIGTERM');
        killed = true;
      } catch {
        // ignore
      }
    }
  }
  return { stopped: killed || !current.running };
}

export async function callNeocortexChat(
  serverUrl: string,
  messages: Array<{ role: string; content: any }>,
  options?: { temperature?: number; maxTokens?: number }
): Promise<string> {
  const res = await fetch(`${serverUrl.replace(/\/+$/, '')}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages,
      temperature: options?.temperature ?? 0.5,
      max_tokens: options?.maxTokens ?? 420,
      stream: false,
    }),
  });
  if (!res.ok) {
    throw new Error(`Neocortex local inference error (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return String(data?.choices?.[0]?.message?.content || '').trim();
}

export async function* streamNeocortexChat(
  serverUrl: string,
  messages: Array<{ role: string; content: any }>,
  options?: { temperature?: number; maxTokens?: number }
): AsyncGenerator<string> {
  const res = await fetch(`${serverUrl.replace(/\/+$/, '')}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages,
      temperature: options?.temperature ?? 0.5,
      max_tokens: options?.maxTokens ?? 420,
      stream: true,
    }),
  });

  if (!res.ok || !res.body) {
    throw new Error(`Neocortex local stream error (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          yield delta;
        }
      } catch {
        // ignore partial line
      }
    }
  }
}
