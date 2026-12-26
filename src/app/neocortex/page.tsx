'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import ToolPage from '@/components/calm/ToolPage';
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
  identity: { label: 'Who you are', color: '#38bdf8' },
  episodic: { label: 'Days', color: '#a855f7' },
  relational: { label: 'People', color: '#34d399' },
  reconsolidation: { label: 'What you learned', color: '#fbbf24' },
  tensions: { label: 'What pulls at you', color: '#fb7185' },
  epistemic_honesty: { label: 'Saying “I do not know”', color: '#94a3b8' },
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
      <div className="h-32 rounded-xl bg-field border border-ink/20 flex items-center justify-center text-sm text-soft">
        The first results will show here.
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
    <div className="rounded-xl bg-field border border-ink/20 p-3">
      <div className="flex items-center justify-between text-sm text-soft mb-1">
        <span>Fewer mistakes as it learns</span>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1 text-accent">
            <span className="inline-block w-2 h-0.5 bg-accent" /> Learning
          </span>
          {valPts.length > 0 && (
            <span className="flex items-center gap-1 text-accent">
              <span className="inline-block w-2 h-0.5 bg-accent" /> Tested
            </span>
          )}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-32">
        <line x1={padX} y1={padY} x2={W - padX} y2={padY} stroke="color-mix(in srgb, var(--ink) 12%, transparent)" />
        <line x1={padX} y1={H / 2} x2={W - padX} y2={H / 2} stroke="color-mix(in srgb, var(--ink) 12%, transparent)" />
        <line x1={padX} y1={H - padY} x2={W - padX} y2={H - padY} stroke="color-mix(in srgb, var(--ink) 12%, transparent)" />
        <text x={4} y={padY + 4} fill="var(--soft)" fontSize="11">
          {maxLoss.toFixed(1)}
        </text>
        <text x={4} y={H - padY + 3} fill="var(--soft)" fontSize="11">
          {minLoss.toFixed(1)}
        </text>
        {trainPath && (
          <path d={trainPath} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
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
        throw new Error(res.status === 401 ? 'Sign in first. The AI learns from the memories in your account.' : 'This page could not check your Mac. Reload to try again.');
      }
      const data: StatusPayload = await res.json();
      setStatus((prev) => ({
        ...data,
        dataset: data.dataset ?? prev?.dataset ?? null,
      }));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'This page could not check your Mac. Reload to try again.');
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
      setToast('Training has started. You can leave this page open.');
      setSnapshotLabel('');
      await fetchStatus(false);
    } catch (e: any) {
      setError(e?.message || 'Training did not start. Try again.');
    } finally {
      setIsLaunching(false);
    }
  };

  const handleCancelTraining = async () => {
    await fetch('/api/neocortex/train', { method: 'DELETE' });
    setToast('Training is stopped.');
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
      setToast('It is running. The Ask page uses it now.');
      await fetchStatus(false);
    } catch (e: any) {
      setError(e?.message || 'It did not start. Try again.');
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
      setToast('It is stopped.');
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
      if (!res.ok) throw new Error(body.error || 'It did not answer. Try again.');
      setProbeReply({
        text: body.reply,
        latencyMs: body.latencyMs,
        snapshotId: body.snapshotId,
      });
    } catch (e: any) {
      setError(e?.message || 'It did not answer. Try again.');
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
    <ToolPage
      wide
      title="Train an AI on your memories"
      about="A small AI learns your memories and the way you write, on your own Mac. Nothing leaves it. This is an experiment, and it needs a Mac with an Apple chip."
    >
      <div className="space-y-10">
        <section>
          <div>
            {/* Hardware & Daemon Card */}
            <div className="min-w-[230px] rounded-2xl bg-field border border-ink/20 p-4 space-y-2.5 text-sm shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-soft">This Mac</span>
                {hw && <span
                  className={`px-2 py-0.5 rounded-lg text-sm ${
                    hw.mlxInstalled
                      ? 'bg-good/20 text-good border border-good/30'
                      : 'bg-warn/20 text-warn border border-warn/30'
                  }`}
                >
                  {hw.mlxInstalled ? 'Ready' : 'Needs setting up'}
                </span>}
              </div>
              <div className="text-ink font-medium">
                {hw ? `${hw.chipName} · ${hw.totalMemoryGb} GB` : loading ? 'Checking' : 'Not checked yet'}
              </div>
              <div className="text-sm text-soft">
                {!hw ? '' : hw.mlxInstalled
                  ? 'The training tools are installed.'
                  : 'To set it up, run: bash scripts/neocortex/setup.sh'}
              </div>
              <div className="pt-2 border-t border-ink/20 flex items-center justify-between">
                <span className="text-soft">Your trained AI</span>
                {server?.running ? (
                  <button
                    type="button"
                    onClick={handleStopServer}
                    disabled={serverBusyId === 'stop'}
                    className="px-2.5 py-1 rounded-lg bg-bad/15 hover:bg-bad/25 border border-bad/30 text-bad text-sm"
                  >
                    {serverBusyId === 'stop' ? 'Stopping' : 'Running. Stop it'}
                  </button>
                ) : (
                  <span className="text-soft text-sm">Not running</span>
                )}
              </div>
              {server?.running && server.activeSnapshotId && (
                <div className="text-sm text-good truncate">
                  Used on the Ask page: {server.activeSnapshotId}
                </div>
              )}
            </div>
          </div>
        </section>

        {error && (
          <div className="p-4 rounded-2xl bg-bad/10 border border-bad/30 text-sm text-bad">
            {error}
          </div>
        )}
        {toast && (
          <div className="p-4 rounded-2xl bg-good/10 border border-good/30 text-sm text-good">
            {toast}
          </div>
        )}

        {loading ? (
          <div className="h-48 rounded-2xl bg-ink/5 animate-pulse" />
        ) : (
          <>
            {/* 1. Hippocampal Corpus Distillation */}
            <section className="space-y-5 pt-4">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <h2 className="font-serif text-3xl">
                    1. What it will learn from
                  </h2>
                  <p className="text-sm text-soft mt-1">
                    Your memories, turned into questions and answers.
                  </p>
                </div>
                <a
                  href={bundleDownloadUrl}
                  download
                  className="px-3.5 py-2 rounded-xl bg-ink/5 hover:bg-ink/10 border border-ink/20 text-sm text-ink transition-colors inline-block"
                >
                  Download these
                </a>
              </div>

              {dataset && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-field border border-ink/20">
                      <div className="text-sm text-soft">Questions and answers</div>
                      <div className="text-2xl font-bold text-ink mt-1">{dataset.totalExamples}</div>
                      <div className="text-sm text-soft mt-0.5">
                        {dataset.trainCount} to learn, {dataset.validCount} to test
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-field border border-ink/20">
                      <div className="text-sm text-soft">Size</div>
                      <div className="text-2xl font-bold text-accent mt-1">
                        {(dataset.estimatedTokens / 1000).toFixed(1)}
                      </div>
                      <div className="text-sm text-soft mt-0.5">
                        thousand word pieces
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-field border border-ink/20">
                      <div className="text-sm text-soft">Made from</div>
                      <div className="text-2xl font-bold text-accent mt-1">
                        {dataset.sourceStats.entitiesUsed + dataset.sourceStats.entriesUsed}
                      </div>
                      <div className="text-sm text-soft mt-0.5">
                        {dataset.sourceStats.entriesUsed} memories, {dataset.sourceStats.entitiesUsed} people and places
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-field border border-ink/20">
                      <div className="text-sm text-soft">Quality</div>
                      <div className="text-2xl font-bold text-good mt-1">
                        {dataset.qualityScore} of 100
                      </div>
                      <div className="text-sm text-soft mt-0.5">
                        more memories raise it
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
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-ink/5 border border-ink/20 text-sm text-ink"
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span>{meta.label}</span>
                          <span className="text-soft">{count}</span>
                        </span>
                      );
                    })}
                  </div>

                  {dataset.qualityNotes.length > 0 && (
                    <div className="text-sm text-soft bg-ink/[0.03] border border-ink/20 rounded-xl px-3.5 py-2.5">
                      {dataset.qualityNotes[0]}
                    </div>
                  )}

                  <div>
                    <button
                      type="button"
                      onClick={() => setShowSamples((v) => !v)}
                      className="text-sm text-accent hover:text-accent transition-colors"
                    >
                      {showSamples ? 'Hide the examples' : 'Show some examples'}
                    </button>
                    {showSamples && (
                      <div className="mt-3 space-y-2.5">
                        {dataset.samplePreviews.map((s, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-xl bg-field border border-ink/20 space-y-1.5 text-sm"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-sm text-accent">
                                {AXIS_LABELS[s.axis]?.label || s.axis}
                              </span>
                            </div>
                            <div className="text-ink font-medium">Q: {s.prompt}</div>
                            <div className="text-soft leading-relaxed">A: {s.response}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>

            {/* 2. Deep Sleep Training Console */}
            <section className="space-y-5 pt-4">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <h2 className="font-serif text-3xl">
                    2. Train it
                  </h2>
                  <p className="text-sm text-soft mt-1">
                    Choose a starting AI. It is downloaded once, then trained on this Mac.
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
                          ? 'bg-accent/15 border-accent/50 '
                          : 'bg-field border-ink/20 hover:border-ink/20'
                      }`}
                    >
                      <div className="text-sm font-semibold text-ink">{preset.label}</div>
                      <div className="text-sm text-accent mt-1">
                        ~{preset.approxDownloadGb} GB · {preset.estimatedTrainSec}
                      </div>
                      <div className="text-sm text-soft mt-1.5">
                        {preset.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-field border border-ink/20">
                  <label className="block text-sm text-soft mb-1.5">
                    How long to train ({iters} steps)
                  </label>
                  <input
                    type="range"
                    min={20}
                    max={200}
                    step={10}
                    value={iters}
                    disabled={isJobActive}
                    onChange={(e) => setIters(Number(e.target.value))}
                    className="w-full accent-accent"
                  />
                  <div className="flex justify-between text-sm text-soft mt-1">
                    <span>Quick</span>
                    <span>Thorough</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-field border border-ink/20">
                  <label className="block text-sm text-soft mb-1.5">
                    How much it can hold
                  </label>
                  <select
                    value={loraRank}
                    disabled={isJobActive}
                    onChange={(e) => setLoraRank(Number(e.target.value))}
                    className="w-full bg-ink/5 border border-ink/20 rounded-lg px-2.5 py-1.5 text-sm text-ink"
                  >
                    <option value={4}>A little (about 6 MB)</option>
                    <option value={8}>Medium (about 12 MB)</option>
                    <option value={16}>A lot (about 24 MB)</option>
                  </select>
                </div>

                <div className="p-3 rounded-xl bg-field border border-ink/20">
                  <label className="block text-sm text-soft mb-1.5">
                    A name for it, if you like
                  </label>
                  <input
                    type="text"
                    value={snapshotLabel}
                    disabled={isJobActive}
                    onChange={(e) => setSnapshotLabel(e.target.value)}
                    placeholder="Winter 2026"
                    className="w-full bg-ink/5 border border-ink/20 rounded-lg px-2.5 py-1.5 text-sm text-ink placeholder:text-soft"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={handleStartTraining}
                  disabled={isLaunching || isJobActive || !hw?.mlxInstalled}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-accent to-accent hover:from-accent hover:to-accent text-paper font-semibold text-sm transition-all disabled:opacity-45"
                >
                  {isJobActive
                    ? 'Training'
                    : isLaunching
                      ? 'Starting'
                      : 'Start training'}
                </button>
                {isJobActive && (
                  <button
                    type="button"
                    onClick={handleCancelTraining}
                    className="px-3.5 py-2.5 rounded-xl bg-bad/15 hover:bg-bad/25 border border-bad/30 text-bad text-sm"
                  >
                    Stop
                  </button>
                )}
              </div>

              {/* Live Job Telemetry */}
              {job && job.state !== 'idle' && (
                <div className="p-4 rounded-2xl bg-field border border-ink/20 space-y-3.5">
                  <div className="flex items-center justify-between gap-3 flex-wrap text-sm">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isJobActive
                            ? 'bg-accent animate-ping'
                            : job.state === 'complete'
                              ? 'bg-good'
                              : 'bg-bad'
                        }`}
                      />
                      <span className="text-ink font-semibold">{job.snapshotId}</span>
                      <span className="text-soft">[{job.state}]</span>
                    </div>
                    <div className="text-soft">
                      {job.step}/{job.totalSteps} steps · {job.progressPct}%
                      {job.etaSeconds ? ` · ~${job.etaSeconds}s left` : ''}
                    </div>
                  </div>

                  <div className="w-full h-2 rounded-full bg-ink/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-accent via-accent to-good transition-all duration-500"
                      style={{ width: `${Math.max(2, job.progressPct)}%` }}
                    />
                  </div>

                  <div className="text-sm text-ink">{job.message}</div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
                    <div className="px-3 py-2 rounded-lg bg-ink/5">
                      <span className="text-soft block">Mistakes while learning</span>
                      <span className="text-accent">{job.trainLoss ?? '—'}</span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-ink/5">
                      <span className="text-soft block">Mistakes when tested</span>
                      <span className="text-accent">{job.valLoss ?? '—'}</span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-ink/5">
                      <span className="text-soft block">Speed</span>
                      <span className="text-good">
                        {job.tokensPerSec ? `${job.tokensPerSec} word pieces a second` : '—'}
                      </span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-ink/5">
                      <span className="text-soft block">Memory used</span>
                      <span className="text-warn">
                        {job.peakMemoryGb ? `${job.peakMemoryGb} GB` : '—'}
                      </span>
                    </div>
                  </div>

                  {job.lossCurve.length > 0 && <LossCurveSvg points={job.lossCurve} />}

                  {job.logs.length > 0 && (
                    <pre className="max-h-32 overflow-y-auto rounded-xl bg-field border border-ink/20 p-3 text-sm text-soft whitespace-pre-wrap">
                      {job.logs.slice(-12).join('\n')}
                    </pre>
                  )}
                </div>
              )}
            </section>

            {/* 3. Versioned Weight Snapshots Vault */}
            <section className="space-y-5 pt-4">
              <div>
                <h2 className="font-serif text-3xl">
                  3. The AIs you have trained
                </h2>
                <p className="text-sm text-soft mt-1">
                  Each one is a file on this Mac. Start one to use it on the Ask page.
                </p>
              </div>

              {snapshots.length === 0 ? (
                <div className="p-6 rounded-xl bg-field border border-dashed border-ink/20 text-center space-y-1">
                  <div className="text-base text-ink">You have not trained one yet</div>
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
                            ? 'bg-good/[0.08] border-good/45 '
                            : 'bg-field border-ink/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-4 flex-wrap">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-lg font-semibold text-ink">
                                {snap.label}
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-ink/10 text-sm text-ink">
                                {snap.id}
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-good/15 border border-good/30 text-sm text-good">
                                {formatBytes(snap.adapterSizeBytes)}
                              </span>
                              {isAwakeHere && (
                                <span className="px-2 py-0.5 rounded-lg bg-good text-paper font-bold text-sm">
                                  In use
                                </span>
                              )}
                            </div>
                            <div className="text-sm text-soft mt-1">
                              Made from {snap.baseModel}, {snap.iters} steps in{' '}
                              {snap.durationSeconds} seconds. Mistakes went from {snap.initialTrainLoss ?? '—'} to{' '}
                              <span className="text-accent">{snap.finalTrainLoss ?? '—'}</span>
                              {snap.finalValLoss != null ? ` (${snap.finalValLoss} when tested)` : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleActivateSnapshot(snap.id)}
                              disabled={Boolean(serverBusyId)}
                              className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors ${
                                isAwakeHere
                                  ? 'bg-good/20 text-good border border-good/40'
                                  : 'bg-good hover:bg-good text-paper'
                              }`}
                            >
                              {busy
                                ? 'Starting'
                                : isAwakeHere
                                  ? 'In use'
                                  : 'Use it on the Ask page'}
                            </button>
                            <a
                              href={`/api/neocortex/probe?snapshotId=${encodeURIComponent(snap.id)}`}
                              className="px-3 py-2 rounded-xl bg-ink/5 hover:bg-ink/10 border border-ink/20 text-sm text-ink"
                            >
                              Download
                            </a>
                          </div>
                        </div>

                        {snap.evalProbes && snap.evalProbes.length > 0 && (
                          <div className="pt-3 border-t border-ink/20 space-y-2">
                            <div className="text-sm text-soft">
                              What it said when tested
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {snap.evalProbes.slice(0, 2).map((p, i) => (
                                <div
                                  key={i}
                                  className="p-3 rounded-xl bg-field border border-ink/20 text-sm space-y-1"
                                >
                                  <div className="text-accent text-sm">
                                    &ldquo;{p.prompt}&rdquo;
                                  </div>
                                  <div className="text-ink leading-relaxed font-serif">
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
              <section className="space-y-4 pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-serif text-3xl">
                      Try it
                    </h2>
                    <p className="text-sm text-soft mt-0.5">
                      Ask the AI you trained. The answer is made on this Mac.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleRunProbe} className="flex gap-2">
                  <input
                    type="text"
                    value={probePrompt}
                    onChange={(e) => setProbePrompt(e.target.value)}
                    placeholder="Ask it something"
                    className="flex-1 bg-field border border-ink/20 rounded-xl px-4 py-2.5 text-base text-ink placeholder:text-soft focus:outline-none focus:border-good"
                  />
                  <button
                    type="submit"
                    disabled={isProbing}
                    className="px-4 py-2.5 rounded-xl bg-good hover:bg-good text-paper text-sm font-semibold disabled:opacity-50"
                  >
                    {isProbing ? 'Thinking' : 'Ask'}
                  </button>
                </form>

                {probeReply && (
                  <div className="p-4 rounded-xl bg-field border border-good/20 space-y-2">
                    <div className="flex items-center justify-between text-sm text-good">
                      <span>Its answer</span>
                      <span>{(probeReply.latencyMs / 1000).toFixed(1)} seconds</span>
                    </div>
                    <div className="text-base font-serif text-ink whitespace-pre-wrap leading-relaxed">
                      {probeReply.text}
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </ToolPage>
  );
}
