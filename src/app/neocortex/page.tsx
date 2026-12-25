'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Navigation from '@/components/ui/Navigation';
import type {
  LossPoint,
  NeocortexBaseModelPreset,
  NeocortexHardwareInfo,
  NeocortexJobStatus,
  NeocortexPreferences,
  NeocortexServerStatus,
  NeocortexSnapshotManifest,
} from '@/lib/neocortex/types';

interface NeocortexDatasetOverview {
  userName: string;
  generatedAt: string;
  datasetHash: string;
  totalExamples: number;
  trainCount: number;
  validCount: number;
  estimatedTokens: number;
  qualityScore: number;
  qualityNotes: string[];
  axisCounts: Record<string, number>;
  sourceStats: {
    entriesUsed: number;
    entitiesUsed: number;
    factsUsed: number;
    heuristicsUsed: number;
    perspectivesUsed: number;
  };
  samplePreviews: Array<{ axis: string; prompt: string; response: string }>;
  mlxTrainCommand: string;
}

interface StatusPayload {
  hardware: NeocortexHardwareInfo;
  server: NeocortexServerStatus;
  preferences: NeocortexPreferences;
  job: NeocortexJobStatus | null;
  snapshots: NeocortexSnapshotManifest[];
  baseModels: NeocortexBaseModelPreset[];
  dataset: NeocortexDatasetOverview | null;
}

const AXIS_LABELS: Record<string, { label: string; color: string }> = {
  identity: { label: 'Identity & Voice', color: '#38bdf8' },
  episodic: { label: 'Episodic Memories', color: '#a855f7' },
  relational: { label: 'People & Graph', color: '#34d399' },
  reconsolidation: { label: 'Evolved Wisdom', color: '#fbbf24' },
  tensions: { label: 'Tensions & Vectors', color: '#fb7185' },
  epistemic_honesty: { label: 'Anti-Hallucination', color: '#94a3b8' },
};

function formatBytes(bytes: number): string {
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(2)} MB` : `${(bytes / 1024).toFixed(0)} KB`;
}

function LossCurveSvg({ points }: { points: LossPoint[] }) {
  const trainPts = points.filter((p) => typeof p.trainLoss === 'number');
  const valPts = points.filter((p) => typeof p.valLoss === 'number');
  if (trainPts.length < 2 && valPts.length < 2) {
    return (
      <div className="h-32 rounded-xl bg-black/30 border border-white/5 flex items-center justify-center text-xs font-mono text-white/35">
        Waiting for first training telemetry steps...
      </div>
    );
  }

  const allSteps = points.map((p) => p.step);
  const allVals = [
    ...trainPts.map((p) => p.trainLoss!),
    ...valPts.map((p) => p.valLoss!),
  ];
  const minStep = Math.min(...allSteps);
  const maxStep = Math.max(minStep + 1, ...allSteps);
  const minLoss = Math.max(0, Math.min(...allVals) * 0.9);
  const maxLoss = Math.max(minLoss + 0.1, Math.max(...allVals) * 1.05);

  const W = 520;
  const H = 136;
  const padX = 28;
  const padY = 14;

  const toX = (step: number) =>
    padX + ((step - minStep) / (maxStep - minStep)) * (W - padX * 2);
  const toY = (loss: number) =>
    H - padY - ((loss - minLoss) / (maxLoss - minLoss)) * (H - padY * 2);

  const trainPath = trainPts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.step).toFixed(1)} ${toY(p.trainLoss!).toFixed(1)}`)
    .join(' ');
  const valPath = valPts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.step).toFixed(1)} ${toY(p.valLoss!).toFixed(1)}`)
    .join(' ');

  return (
    <div className="rounded-xl bg-black/35 border border-white/10 p-3">
      <div className="flex items-center justify-between text-[10px] font-mono text-white/45 mb-1">
        <span>CONSOLIDATION LOSS CURVE</span>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1 text-cyan-300">
            <span className="inline-block w-2 h-0.5 bg-cyan-400" /> Train
          </span>
          {valPts.length > 0 && (
            <span className="flex items-center gap-1 text-violet-300">
              <span className="inline-block w-2 h-0.5 bg-violet-400" /> Val
            </span>
          )}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-32">
        <line x1={padX} y1={padY} x2={W - padX} y2={padY} stroke="rgba(255,255,255,0.06)" />
        <line x1={padX} y1={H / 2} x2={W - padX} y2={H / 2} stroke="rgba(255,255,255,0.06)" />
        <line x1={padX} y1={H - padY} x2={W - padX} y2={H - padY} stroke="rgba(255,255,255,0.08)" />
        <text x={4} y={padY + 4} fill="rgba(255,255,255,0.35)" fontSize="9" fontFamily="monospace">
          {maxLoss.toFixed(1)}
        </text>
        <text x={4} y={H - padY + 3} fill="rgba(255,255,255,0.35)" fontSize="9" fontFamily="monospace">
          {minLoss.toFixed(1)}
        </text>
        {trainPath && (
          <path d={trainPath} fill="none" stroke="#22d3ee" strokeWidth="2.2" strokeLinecap="round" />
        )}
        {valPath && (
          <path
            d={valPath}
            fill="none"
            stroke="#a78bfa"
            strokeWidth="2"
            strokeDasharray="4 3"
            strokeLinecap="round"
          />
        )}
        {trainPts.map((p) => (
          <circle
            key={`t-${p.step}`}
            cx={toX(p.step)}
            cy={toY(p.trainLoss!)}
            r="2.6"
            fill="#22d3ee"
          />
        ))}
        {valPts.map((p) => (
          <circle
            key={`v-${p.step}`}
            cx={toX(p.step)}
            cy={toY(p.valLoss!)}
            r="3"
            fill="#a78bfa"
          />
        ))}
      </svg>
    </div>
  );
}

export default function NeocortexPage() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Training controls
  const [selectedModel, setSelectedModel] = useState('mlx-community/Qwen2.5-1.5B-Instruct-4bit');
  const [iters, setIters] = useState(60);
  const [loraRank, setLoraRank] = useState(8);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [isLaunching, setIsLaunching] = useState(false);

  // Server & Probe controls
  const [serverBusyId, setServerBusyId] = useState<string | null>(null);
  const [probePrompt, setProbePrompt] = useState('Who am I and what genuinely energizes me?');
  const [probeReply, setProbeReply] = useState<{ text: string; latencyMs: number; snapshotId: string | null } | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [showSamples, setShowSamples] = useState(false);

  const isJobActive = useMemo(() => {
    const s = status?.job?.state;
    return s === 'preparing' || s === 'downloading' || s === 'training' || s === 'evaluating';
  }, [status?.job?.state]);

  const fetchStatus = useCallback(async (includeDataset = true) => {
    try {
      const res = await fetch(`/api/neocortex/status?dataset=${includeDataset ? '1' : '0'}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data: StatusPayload = await res.json();
      setStatus((prev) => ({
        ...data,
        dataset: data.dataset ?? prev?.dataset ?? null,
      }));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Unable to load Neocortex status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus(true);
  }, [fetchStatus]);

  // Poll every 2.5s while a sleep consolidation training job is active
  useEffect(() => {
    if (!isJobActive) return;
    const timer = setInterval(() => {
      fetchStatus(false);
    }, 2500);
    return () => clearInterval(timer);
  }, [isJobActive, fetchStatus]);

  const handleStartTraining = async () => {
    setIsLaunching(true);
    setToast(null);
    setError(null);
    try {
      const res = await fetch('/api/neocortex/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseModel: selectedModel,
          iters,
          loraRank,
          loraLayers: 8,
          label: snapshotLabel.trim() || undefined,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to start sleep consolidation');
      setToast(`Deep Sleep started (${body.job.snapshotId}) — forging local adapters.safetensors on Apple Silicon GPU.`);
      setSnapshotLabel('');
      await fetchStatus(false);
    } catch (e: any) {
      setError(e?.message || 'Training launch failed');
    } finally {
      setIsLaunching(false);
    }
  };

  const handleCancelTraining = async () => {
    await fetch('/api/neocortex/train', { method: 'DELETE' });
    setToast('Sleep consolidation cancelled.');
    await fetchStatus(false);
  };

  const handleActivateSnapshot = async (snapshotId: string) => {
    setServerBusyId(snapshotId);
    setToast(null);
    setError(null);
    try {
      const res = await fetch('/api/neocortex/serve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start', snapshotId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to wake local weights');
      setToast(`Neocortex weights (${snapshotId}) are now AWAKE and powering /ask locally!`);
      await fetchStatus(false);
    } catch (e: any) {
      setError(e?.message || 'Failed to wake Neocortex server');
    } finally {
      setServerBusyId(null);
    }
  };

  const handleStopServer = async () => {
    setServerBusyId('stop');
    try {
      await fetch('/api/neocortex/serve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stop' }),
      });
      setToast('Local Neocortex server put to sleep. GPU memory released.');
      await fetchStatus(false);
    } finally {
      setServerBusyId(null);
    }
  };

  const handleRunProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!probePrompt.trim() || isProbing) return;
    setIsProbing(true);
    setProbeReply(null);
    setError(null);
    try {
      const res = await fetch('/api/neocortex/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: probePrompt.trim() }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Probe failed');
      setProbeReply({
        text: body.reply,
        latencyMs: body.latencyMs,
        snapshotId: body.snapshotId,
      });
    } catch (e: any) {
      setError(e?.message || 'Probe failed');
    } finally {
      setIsProbing(false);
    }
  };

  const bundleDownloadUrl = `/api/neocortex/dataset?format=zip&baseModel=${encodeURIComponent(selectedModel)}`;

  const hw = status?.hardware;
  const server = status?.server;
  const dataset = status?.dataset;
  const job = status?.job;
  const snapshots = status?.snapshots || [];

  return (
    <main className="min-h-screen bg-[#07080f] text-white p-4 sm:p-6 pb-32">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <Link
              href="/settings"
              className="text-xs font-mono text-white/55 hover:text-white transition-colors"
            >
              &larr; Settings
            </Link>
            <span className="text-white/20">/</span>
            <span className="text-[11px] font-mono uppercase tracking-widest text-emerald-300 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/25">
              Neocortex · Local Self-LoRA
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/bootstrap"
              className="text-xs font-mono px-3 py-1.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-200 transition-colors"
            >
              + ChatGPT Life Bootstrap
            </Link>
            <Link
              href="/ask"
              className="text-xs font-mono px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white/80 transition-colors"
            >
              Talk to Twin &rarr;
            </Link>
          </div>
        </div>

        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0e1424] via-[#101222] to-[#0a0c16] border border-white/10 p-6 sm:p-8 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5">
            <div className="space-y-2 max-w-xl">
              <div className="text-[11px] font-mono uppercase tracking-[0.22em] text-cyan-400">
                Hippocampus &rarr; Neocortex Consolidation
              </div>
              <h1 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight text-white">
                Your Evolving Neural Weights
              </h1>
              <p className="text-sm text-white/65 leading-relaxed">
                Don&apos;t just query a database with a generic cloud AI. During Deep Sleep, Exocortex
                distills your memories, voice cadence, and evolved perspectives into a portable{' '}
                <code className="text-emerald-300 font-mono text-xs">adapters.safetensors</code>{' '}
                weight file trained right on your Mac — 100% private, offline, and versioned across
                every era of your life.
              </p>
            </div>

            {/* Hardware & Daemon Card */}
            <div className="min-w-[230px] rounded-2xl bg-black/45 border border-white/10 p-4 space-y-2.5 text-xs font-mono shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-white/45">HARDWARE</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] ${
                    hw?.mlxInstalled
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  }`}
                >
                  {hw?.mlxInstalled ? 'MLX GPU READY' : 'SETUP NEEDED'}
                </span>
              </div>
              <div className="text-white font-medium">
                {hw ? `${hw.chipName} · ${hw.totalMemoryGb} GB` : 'Detecting...'}
              </div>
              <div className="text-[11px] text-white/50">
                {hw?.mlxInstalled
                  ? `mlx-lm ${hw.mlxLmVersion} · Metal GPU`
                  : 'Run bash scripts/neocortex/setup.sh'}
              </div>
              <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                <span className="text-white/45">LOCAL SERVER</span>
                {server?.running ? (
                  <button
                    type="button"
                    onClick={handleStopServer}
                    disabled={serverBusyId === 'stop'}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-[10px]"
                  >
                    {serverBusyId === 'stop' ? 'Stopping...' : '● Awake · Sleep'}
                  </button>
                ) : (
                  <span className="text-white/40 text-[10px]">○ Asleep</span>
                )}
              </div>
              {server?.running && server.activeSnapshotId && (
                <div className="text-[10px] text-emerald-300 truncate">
                  Active in /ask: {server.activeSnapshotId}
                </div>
              )}
            </div>
          </div>
        </section>

        {error && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs font-mono text-rose-200">
            ⚠ {error}
          </div>
        )}
        {toast && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-mono text-emerald-200">
            ✓ {toast}
          </div>
        )}

        {loading ? (
          <div className="h-48 rounded-2xl bg-white/5 animate-pulse" />
        ) : (
          <>
            {/* 1. Hippocampal Corpus Distillation */}
            <section className="rounded-2xl bg-[#10121e] border border-white/10 p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <h2 className="text-xs font-mono uppercase tracking-wider text-cyan-400 font-semibold">
                    Step 1 · Hippocampal Corpus Readiness
                  </h2>
                  <p className="text-xs text-white/55 mt-1">
                    Live distillation of your memories, people, facts, heuristics, and &ldquo;Looking Back&rdquo; reflections into ChatML training pairs.
                  </p>
                </div>
                <a
                  href={bundleDownloadUrl}
                  download
                  className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono text-white/85 transition-colors inline-block"
                >
                  Download Bundle (.zip + Ollama Modelfile)
                </a>
              </div>

              {dataset && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-black/35 border border-white/5">
                      <div className="text-[10px] font-mono text-white/45 uppercase">Training Pairs</div>
                      <div className="text-2xl font-bold text-white mt-1">{dataset.totalExamples}</div>
                      <div className="text-[10px] font-mono text-white/45 mt-0.5">
                        {dataset.trainCount} train · {dataset.validCount} val
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-black/35 border border-white/5">
                      <div className="text-[10px] font-mono text-white/45 uppercase">Est. Tokens</div>
                      <div className="text-2xl font-bold text-cyan-300 mt-1">
                        {(dataset.estimatedTokens / 1000).toFixed(1)}k
                      </div>
                      <div className="text-[10px] font-mono text-white/45 mt-0.5">
                        Hash {dataset.datasetHash.slice(0, 8)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-black/35 border border-white/5">
                      <div className="text-[10px] font-mono text-white/45 uppercase">Memory Sources</div>
                      <div className="text-2xl font-bold text-violet-300 mt-1">
                        {dataset.sourceStats.entitiesUsed + dataset.sourceStats.entriesUsed}
                      </div>
                      <div className="text-[10px] font-mono text-white/45 mt-0.5">
                        {dataset.sourceStats.entriesUsed} entries · {dataset.sourceStats.entitiesUsed} nodes
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-black/35 border border-white/5">
                      <div className="text-[10px] font-mono text-white/45 uppercase">Corpus Quality</div>
                      <div className="text-2xl font-bold text-emerald-300 mt-1">
                        {dataset.qualityScore}/100
                      </div>
                      <div className="text-[10px] font-mono text-white/45 mt-0.5">
                        6 cognitive axes
                      </div>
                    </div>
                  </div>

                  {/* 6-axis chips */}
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(AXIS_LABELS).map(([axis, meta]) => {
                      const count = dataset.axisCounts[axis] || 0;
                      return (
                        <span
                          key={axis}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono text-white/80"
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span>{meta.label}</span>
                          <span className="text-white/45">{count}</span>
                        </span>
                      );
                    })}
                  </div>

                  {dataset.qualityNotes.length > 0 && (
                    <div className="text-xs text-white/60 bg-white/[0.03] border border-white/5 rounded-xl px-3.5 py-2.5">
                      💡 {dataset.qualityNotes[0]}
                    </div>
                  )}

                  <div>
                    <button
                      type="button"
                      onClick={() => setShowSamples((v) => !v)}
                      className="text-xs font-mono text-cyan-300 hover:text-cyan-200 transition-colors"
                    >
                      {showSamples ? '▾ Hide compiled training pairs' : '▸ Inspect compiled training pairs'}
                    </button>
                    {showSamples && (
                      <div className="mt-3 space-y-2.5">
                        {dataset.samplePreviews.map((s, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[10px] uppercase text-cyan-300">
                                {AXIS_LABELS[s.axis]?.label || s.axis}
                              </span>
                            </div>
                            <div className="text-white/90 font-medium">Q: {s.prompt}</div>
                            <div className="text-white/65 leading-relaxed">A: {s.response}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>

            {/* 2. Deep Sleep Training Console */}
            <section className="rounded-2xl bg-[#10121e] border border-white/10 p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <h2 className="text-xs font-mono uppercase tracking-wider text-violet-400 font-semibold">
                    Step 2 · Enter Deep Sleep (MLX QLoRA Weight Forge)
                  </h2>
                  <p className="text-xs text-white/55 mt-1">
                    Fine-tunes a compact LoRA adapter directly on your Apple Silicon GPU with prompt-masked loss so the weights absorb your first-person voice and memories.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(status?.baseModels || []).map((preset) => {
                  const active = selectedModel === preset.hfRepo;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isJobActive}
                      onClick={() => setSelectedModel(preset.hfRepo)}
                      className={`text-left p-4 rounded-xl border transition-all ${
                        active
                          ? 'bg-violet-500/15 border-violet-400/50 shadow-[0_0_20px_rgba(139,92,246,0.18)]'
                          : 'bg-black/30 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-semibold text-white">{preset.label}</div>
                      <div className="text-[10px] font-mono text-cyan-300 mt-1">
                        ~{preset.approxDownloadGb} GB · {preset.estimatedTrainSec}
                      </div>
                      <div className="text-[11px] text-white/55 mt-1.5 leading-snug">
                        {preset.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-black/30 border border-white/10">
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1.5">
                    Sleep Steps ({iters})
                  </label>
                  <input
                    type="range"
                    min={20}
                    max={200}
                    step={10}
                    value={iters}
                    disabled={isJobActive}
                    onChange={(e) => setIters(Number(e.target.value))}
                    className="w-full accent-violet-400"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-white/40 mt-1">
                    <span>Quick (20)</span>
                    <span>Deep (200)</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-black/30 border border-white/10">
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1.5">
                    LoRA Rank
                  </label>
                  <select
                    value={loraRank}
                    disabled={isJobActive}
                    onChange={(e) => setLoraRank(Number(e.target.value))}
                    className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                  >
                    <option value={4}>Rank 4 (Ultra-light ~6 MB)</option>
                    <option value={8}>Rank 8 (Balanced ~12 MB)</option>
                    <option value={16}>Rank 16 (High-capacity ~24 MB)</option>
                  </select>
                </div>

                <div className="p-3 rounded-xl bg-black/30 border border-white/10">
                  <label className="block text-[10px] font-mono uppercase text-white/50 mb-1.5">
                    Era / Snapshot Name (optional)
                  </label>
                  <input
                    type="text"
                    value={snapshotLabel}
                    disabled={isJobActive}
                    onChange={(e) => setSnapshotLabel(e.target.value)}
                    placeholder="e.g. Winter 2026 Mind"
                    className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-white/30"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={handleStartTraining}
                  disabled={isLaunching || isJobActive || !hw?.mlxInstalled}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 text-white font-semibold text-xs font-mono tracking-wide shadow-lg transition-all disabled:opacity-45"
                >
                  {isJobActive
                    ? 'Sleep Consolidation Running...'
                    : isLaunching
                      ? 'Launching MLX GPU...'
                      : '🌙 Enter Deep Sleep & Train My Weights'}
                </button>
                {isJobActive && (
                  <button
                    type="button"
                    onClick={handleCancelTraining}
                    className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-xs font-mono"
                  >
                    Cancel Run
                  </button>
                )}
              </div>

              {/* Live Job Telemetry */}
              {job && job.state !== 'idle' && (
                <div className="p-4 rounded-2xl bg-black/45 border border-white/10 space-y-3.5">
                  <div className="flex items-center justify-between gap-3 flex-wrap text-xs font-mono">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isJobActive
                            ? 'bg-cyan-400 animate-ping'
                            : job.state === 'complete'
                              ? 'bg-emerald-400'
                              : 'bg-rose-400'
                        }`}
                      />
                      <span className="text-white font-semibold">{job.snapshotId}</span>
                      <span className="text-white/40 uppercase">[{job.state}]</span>
                    </div>
                    <div className="text-white/65">
                      {job.step}/{job.totalSteps} steps · {job.progressPct}%
                      {job.etaSeconds ? ` · ~${job.etaSeconds}s left` : ''}
                    </div>
                  </div>

                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 transition-all duration-500"
                      style={{ width: `${Math.max(2, job.progressPct)}%` }}
                    />
                  </div>

                  <div className="text-xs text-white/75">{job.message}</div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                    <div className="px-3 py-2 rounded-lg bg-white/5">
                      <span className="text-white/45 block">Train Loss</span>
                      <span className="text-cyan-300">{job.trainLoss ?? '—'}</span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-white/5">
                      <span className="text-white/45 block">Val Loss</span>
                      <span className="text-violet-300">{job.valLoss ?? '—'}</span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-white/5">
                      <span className="text-white/45 block">Speed</span>
                      <span className="text-emerald-300">
                        {job.tokensPerSec ? `${job.tokensPerSec} tok/s` : '—'}
                      </span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-white/5">
                      <span className="text-white/45 block">Peak GPU RAM</span>
                      <span className="text-amber-300">
                        {job.peakMemoryGb ? `${job.peakMemoryGb} GB` : '—'}
                      </span>
                    </div>
                  </div>

                  {job.lossCurve.length > 0 && <LossCurveSvg points={job.lossCurve} />}

                  {job.logs.length > 0 && (
                    <pre className="max-h-32 overflow-y-auto rounded-xl bg-black/60 border border-white/5 p-3 text-[10px] font-mono text-white/55 whitespace-pre-wrap">
                      {job.logs.slice(-12).join('\n')}
                    </pre>
                  )}
                </div>
              )}
            </section>

            {/* 3. Versioned Weight Snapshots Vault */}
            <section className="rounded-2xl bg-[#10121e] border border-white/10 p-6 space-y-5">
              <div>
                <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400 font-semibold">
                  Step 3 · Brain Weight Snapshots Vault (.safetensors)
                </h2>
                <p className="text-xs text-white/55 mt-1">
                  Every sleep cycle produces a portable, versioned neural adapter on disk. Wake any snapshot to power your Virtual Twin in /ask with zero cloud APIs.
                </p>
              </div>

              {snapshots.length === 0 ? (
                <div className="p-6 rounded-xl bg-black/30 border border-dashed border-white/15 text-center space-y-1">
                  <div className="text-sm text-white/75">No Neocortex weight snapshots forged yet</div>
                  <div className="text-xs text-white/45">
                    Click &ldquo;Enter Deep Sleep &amp; Train My Weights&rdquo; above to forge your first{' '}
                    <code className="font-mono text-emerald-300">adapters.safetensors</code>.
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {snapshots.map((snap) => {
                    const isAwakeHere =
                      server?.running && server.activeSnapshotId === snap.id;
                    const busy = serverBusyId === snap.id;
                    return (
                      <div
                        key={snap.id}
                        className={`p-5 rounded-2xl border transition-all space-y-3.5 ${
                          isAwakeHere
                            ? 'bg-emerald-500/[0.08] border-emerald-400/45 shadow-[0_0_25px_rgba(16,185,129,0.12)]'
                            : 'bg-black/35 border-white/10'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-4 flex-wrap">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-base font-semibold text-white">
                                {snap.label}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono text-white/75">
                                {snap.id}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
                                {formatBytes(snap.adapterSizeBytes)}
                              </span>
                              {isAwakeHere && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-black font-bold text-[10px] font-mono">
                                  ● LIVE IN /ASK
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-white/50 mt-1">
                              Base: {snap.baseModel} · Rank {snap.loraRank} · {snap.iters} steps in{' '}
                              {snap.durationSeconds}s · Loss {snap.initialTrainLoss ?? '—'} &rarr;{' '}
                              <span className="text-cyan-300">{snap.finalTrainLoss ?? '—'}</span>
                              {snap.finalValLoss != null ? ` (val ${snap.finalValLoss})` : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleActivateSnapshot(snap.id)}
                              disabled={Boolean(serverBusyId)}
                              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-semibold transition-colors ${
                                isAwakeHere
                                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              }`}
                            >
                              {busy
                                ? 'Loading onto GPU...'
                                : isAwakeHere
                                  ? '✓ Active on GPU'
                                  : '⚡ Wake & Use in /ask'}
                            </button>
                            <a
                              href={`/api/neocortex/probe?snapshotId=${encodeURIComponent(snap.id)}`}
                              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono text-white/80"
                            >
                              Download .safetensors
                            </a>
                          </div>
                        </div>

                        {snap.evalProbes && snap.evalProbes.length > 0 && (
                          <div className="pt-3 border-t border-white/10 space-y-2">
                            <div className="text-[10px] font-mono uppercase tracking-wider text-white/45">
                              Post-Sleep Autobiographical Self-Probes
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {snap.evalProbes.slice(0, 2).map((p, i) => (
                                <div
                                  key={i}
                                  className="p-3 rounded-xl bg-black/45 border border-white/5 text-xs space-y-1"
                                >
                                  <div className="text-cyan-300/90 font-mono text-[11px]">
                                    &ldquo;{p.prompt}&rdquo;
                                  </div>
                                  <div className="text-white/75 leading-relaxed font-serif">
                                    {p.response}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 4. Live Local Weight Probe */}
            {server?.running && (
              <section className="rounded-2xl bg-[#10121e] border border-emerald-500/25 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-300 font-semibold">
                      Live Local Weight Probe ({server.activeSnapshotId})
                    </h2>
                    <p className="text-xs text-white/55 mt-0.5">
                      Talk directly to your locally trained MLX adapter with zero cloud calls.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleRunProbe} className="flex gap-2">
                  <input
                    type="text"
                    value={probePrompt}
                    onChange={(e) => setProbePrompt(e.target.value)}
                    placeholder="Ask your local neural weights something personal..."
                    className="flex-1 bg-black/45 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    disabled={isProbing}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-semibold disabled:opacity-50"
                  >
                    {isProbing ? 'Thinking locally...' : 'Probe Weights'}
                  </button>
                </form>

                {probeReply && (
                  <div className="p-4 rounded-xl bg-black/50 border border-emerald-500/20 space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300">
                      <span>LOCAL METAL GPU RESPONSE · {probeReply.snapshotId}</span>
                      <span>{probeReply.latencyMs} ms · 0 cloud tokens</span>
                    </div>
                    <div className="text-sm font-serif text-slate-100 whitespace-pre-wrap leading-relaxed">
                      {probeReply.text}
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
      <Navigation />
    </main>
  );
}
