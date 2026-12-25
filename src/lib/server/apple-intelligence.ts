import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface AppleAiStatus {
  available: boolean;
  platform: string;
  osVersion: string;
  detail: string;
  binaryReady: boolean;
}

let cachedStatus: { ts: number; data: AppleAiStatus } | null = null;
const CACHE_TTL_MS = 60_000;

function getProbePaths() {
  const root = process.cwd();
  return {
    sourcePath: path.join(root, 'native', 'macos', 'ExocortexAppleIntelligenceProbe.swift'),
    binaryPath: path.join(root, '.exocortex', 'native-bin', 'apple-ai-probe'),
  };
}

async function ensureCompiledProbeBinary(): Promise<string | null> {
  if (process.platform !== 'darwin') return null;
  const { sourcePath, binaryPath } = getProbePaths();
  if (fs.existsSync(binaryPath)) return binaryPath;
  if (!fs.existsSync(sourcePath)) return null;

  try {
    fs.mkdirSync(path.dirname(binaryPath), { recursive: true });
    await execFileAsync(
      'swiftc',
      ['-O', '-parse-as-library', sourcePath, '-o', binaryPath],
      { timeout: 25_000 }
    );
    return fs.existsSync(binaryPath) ? binaryPath : null;
  } catch {
    return null;
  }
}

export async function getAppleIntelligenceStatus(forceRefresh = false): Promise<AppleAiStatus> {
  if (!forceRefresh && cachedStatus && Date.now() - cachedStatus.ts < CACHE_TTL_MS) {
    return cachedStatus.data;
  }

  if (process.platform !== 'darwin') {
    const data: AppleAiStatus = {
      available: false,
      platform: process.platform,
      osVersion: process.version,
      detail: 'Apple FoundationModels requires macOS 26+ Apple Silicon',
      binaryReady: false,
    };
    cachedStatus = { ts: Date.now(), data };
    return data;
  }

  const bin = await ensureCompiledProbeBinary();
  if (!bin) {
    const data: AppleAiStatus = {
      available: false,
      platform: 'darwin',
      osVersion: 'macOS',
      detail: 'Swift probe unavailable',
      binaryReady: false,
    };
    cachedStatus = { ts: Date.now(), data };
    return data;
  }

  try {
    const { stdout } = await execFileAsync(bin, [], { timeout: 5_000 });
    const parsed = JSON.parse(stdout.trim());
    const data: AppleAiStatus = {
      available: Boolean(parsed.osAiAvailable),
      platform: String(parsed.platform || 'macos'),
      osVersion: String(parsed.osVersion || 'macOS'),
      detail: String(parsed.detail || ''),
      binaryReady: true,
    };
    cachedStatus = { ts: Date.now(), data };
    return data;
  } catch (err: any) {
    const data: AppleAiStatus = {
      available: false,
      platform: 'darwin',
      osVersion: 'macOS',
      detail: err?.message || 'Probe failed',
      binaryReady: true,
    };
    cachedStatus = { ts: Date.now(), data };
    return data;
  }
}

/**
 * Invokes real on-device Apple FoundationModels (0 MB app bloat, 0 API keys)
 * on Apple Silicon Macs running macOS 26/27+. Always wrap output in Stage 4 Fact-Verification Shield!
 */
export async function callAppleFoundationModels(args: {
  systemPrompt: string;
  userPrompt: string;
  timeoutMs?: number;
}): Promise<{ ok: boolean; text: string; latencyMs: number; error?: string }> {
  const status = await getAppleIntelligenceStatus();
  if (!status.available) {
    return { ok: false, text: '', latencyMs: 0, error: status.detail };
  }

  const bin = await ensureCompiledProbeBinary();
  if (!bin) {
    return { ok: false, text: '', latencyMs: 0, error: 'Apple AI binary missing' };
  }

  try {
    const { stdout } = await execFileAsync(
      bin,
      ['--phrase', args.systemPrompt.slice(0, 1600), args.userPrompt.slice(0, 1800)],
      { timeout: args.timeoutMs ?? 15_000 }
    );
    const parsed = JSON.parse(stdout.trim());
    if (parsed.ok && parsed.text) {
      return {
        ok: true,
        text: String(parsed.text).trim(),
        latencyMs: Number(parsed.latencyMs || 0),
      };
    }
    return {
      ok: false,
      text: '',
      latencyMs: Number(parsed.latencyMs || 0),
      error: String(parsed.error || 'Apple FoundationModels declined request'),
    };
  } catch (err: any) {
    return {
      ok: false,
      text: '',
      latencyMs: 0,
      error: err?.message || 'Apple FoundationModels timeout',
    };
  }
}
