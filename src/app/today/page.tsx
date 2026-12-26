'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import Navigation from '@/components/ui/Navigation';
import {
  getLocalTodayPayload,
  isLocalFirstMode,
  resolveLocalLoop,
} from '@/lib/local-runtime/local-brain-client';

interface OpenLoop {
  id: string;
  entryId: string;
  text: string;
  snippet: string;
  triggerEntity: string | null;
  detectedDate: string | null;
  createdAt: string;
}

interface ActivatedMemory {
  id: string;
  name: string;
  type: string;
  score: number;
  hop: number;
}

interface PredictiveAbsence {
  id: string;
  entityId: string;
  entityName: string;
  entityType: string;
  baselineDays: number;
  silentDays: number;
  lastSeenIso: string;
  prompt: string;
}

interface SleepProposalItem {
  id: string;
  kind: 'heuristic' | 'bridge' | 'merge';
  title: string;
  description: string;
  confidence: number;
  payload: Record<string, any>;
}

interface UpcomingPlan {
  id: string;
  entryId: string;
  title: string;
  exactQuote: string;
  loggedDate: string;
  dueDate: string;
  daysUntil: number;
  status: 'today' | 'tomorrow' | 'upcoming' | 'yesterday';
  countdownLabel: string;
  kind: 'birthday' | 'travel' | 'appointment' | 'meeting' | 'deadline' | 'plan';
}

interface TodayPayload {
  userName: string;
  greeting: string;
  upcomingPlans?: UpcomingPlan[];
  openLoops: OpenLoop[];
  resolvedLoopsCount: number;
  memoryEcho: {
    entryId: string;
    reason: string;
    date: string;
    excerpt: string;
    activatedMemories: ActivatedMemory[];
  } | null;
  topTension: {
    headline?: string;
    title?: string;
    description?: string;
    detail?: string;
    severity?: string;
  } | null;
  predictiveAbsences?: PredictiveAbsence[];
  lifeVectors: Array<{
    domain?: string;
    name?: string;
    trajectory?: string;
    summary?: string;
    momentum?: number;
  }>;
  consolidation: {
    totalNodes: number;
    totalSynapses: number;
    totalEntries: number;
    episodicDetailCount: number;
    duplicateCandidates: Array<{
      aId: string;
      aName: string;
      bId: string;
      bName: string;
      type: string;
      similarity: number;
    }>;
    proposals?: SleepProposalItem[];
    savedHeuristicsCount?: number;
    lastRun: {
      ranAt: string;
      dominantLobe: string;
      summary: string;
      recentEntries7d: number;
      duplicatesSpotted: number;
    } | null;
  };
}

function formatDateLabel(iso?: string | null): string {
  if (!iso) return 'Archive';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function TodayPage() {
  const [data, setData] = useState<TodayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [dismissingAbsenceId, setDismissingAbsenceId] = useState<string | null>(null);
  const [handlingProposalId, setHandlingProposalId] = useState<string | null>(null);
  const [proposalToast, setProposalToast] = useState<string | null>(null);
  const [consolidating, setConsolidating] = useState(false);
  const [neuroAudit, setNeuroAudit] = useState<{
    canonicalEpisodes: number;
    duplicateEntries: number;
    claimsExtracted: number;
    arcsCount: number;
  } | null>(null);

  const [localModeActive, setLocalModeActive] = useState(false);

  const loadToday = useCallback(async () => {
    try {
      setError(null);
      if (isLocalFirstMode()) {
        setLocalModeActive(true);
        const localPayload = await getLocalTodayPayload();
        setData(localPayload as unknown as TodayPayload);
        if (localPayload.neuroAudit) setNeuroAudit(localPayload.neuroAudit);
        return;
      }
      setLocalModeActive(false);
      const res = await fetch('/api/today');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const json = (await res.json()) as TodayPayload;
      setData(json);
      fetch('/api/consolidate')
        .then((r) => (r.ok ? r.json() : null))
        .then((c) => {
          if (c?.report) {
            setNeuroAudit({
              canonicalEpisodes: c.report.episodes?.length || 0,
              duplicateEntries: c.report.duplicateCount || 0,
              claimsExtracted: c.report.claimsCount || 0,
              arcsCount: c.report.arcsCount || 0,
            });
          }
        })
        .catch(() => {});
    } catch (err: any) {
      // Seamless offline fallback to on-device IndexedDB briefing
      try {
        setLocalModeActive(true);
        const localPayload = await getLocalTodayPayload();
        setData(localPayload as unknown as TodayPayload);
        if (localPayload.neuroAudit) setNeuroAudit(localPayload.neuroAudit);
      } catch {
        setError(err?.message || 'Unable to load Today cognitive briefing');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  const handleResolveLoop = async (loopId: string) => {
    setResolvingId(loopId);
    try {
      if (localModeActive || isLocalFirstMode()) {
        await resolveLocalLoop(loopId);
        setData((prev) =>
          prev
            ? {
                ...prev,
                upcomingPlans: (prev.upcomingPlans || []).filter((p) => p.id !== loopId),
                openLoops: prev.openLoops.filter((l) => l.id !== loopId),
                resolvedLoopsCount: prev.resolvedLoopsCount + 1,
              }
            : prev
        );
        return;
      }
      const res = await fetch('/api/today', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resolve_loop', loopId }),
      });
      if (res.ok) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                upcomingPlans: (prev.upcomingPlans || []).filter((p) => p.id !== loopId),
                openLoops: prev.openLoops.filter((l) => l.id !== loopId),
                resolvedLoopsCount: prev.resolvedLoopsCount + 1,
              }
            : prev
        );
      }
    } finally {
      setResolvingId(null);
    }
  };

  const handleDismissAbsence = async (absenceId: string) => {
    setDismissingAbsenceId(absenceId);
    try {
      const res = await fetch('/api/today', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dismiss_absence', absenceId }),
      });
      if (res.ok) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                predictiveAbsences: (prev.predictiveAbsences || []).filter(
                  (a) => a.id !== absenceId
                ),
              }
            : prev
        );
      }
    } finally {
      setDismissingAbsenceId(null);
    }
  };

  const handleAcceptProposal = async (proposal: SleepProposalItem) => {
    setHandlingProposalId(proposal.id);
    setProposalToast(null);
    try {
      const res = await fetch('/api/today', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'accept_proposal', proposal }),
      });
      if (res.ok) {
        const body = await res.json();
        setProposalToast(body.message || 'Consolidated into your brain.');
        setData((prev) =>
          prev
            ? {
                ...prev,
                consolidation: {
                  ...prev.consolidation,
                  proposals: (prev.consolidation.proposals || []).filter((p) => p.id !== proposal.id),
                  savedHeuristicsCount:
                    typeof body.savedHeuristicsCount === 'number'
                      ? body.savedHeuristicsCount
                      : prev.consolidation.savedHeuristicsCount,
                  totalSynapses:
                    proposal.kind === 'bridge'
                      ? prev.consolidation.totalSynapses + 1
                      : prev.consolidation.totalSynapses,
                  totalNodes:
                    proposal.kind === 'merge'
                      ? Math.max(0, prev.consolidation.totalNodes - 1)
                      : prev.consolidation.totalNodes,
                },
              }
            : prev
        );
      }
    } finally {
      setHandlingProposalId(null);
    }
  };

  const handleDismissProposal = async (proposalId: string) => {
    setHandlingProposalId(proposalId);
    try {
      const res = await fetch('/api/today', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dismiss_proposal', proposalId }),
      });
      if (res.ok) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                consolidation: {
                  ...prev.consolidation,
                  proposals: (prev.consolidation.proposals || []).filter((p) => p.id !== proposalId),
                },
              }
            : prev
        );
      }
    } finally {
      setHandlingProposalId(null);
    }
  };

  const handleRunConsolidation = async () => {
    setConsolidating(true);
    try {
      const res = await fetch('/api/today', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'consolidate' }),
      });
      if (res.ok) {
        const body = await res.json();
        if (body.digest) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  consolidation: {
                    ...prev.consolidation,
                    lastRun: body.digest,
                  },
                }
              : prev
          );
        }
      }
    } finally {
      setConsolidating(false);
    }
  };

  const todayDisplay = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <main className="min-h-screen bg-[#07070d] text-white px-4 pt-8 pb-32 relative overflow-x-hidden">
      {/* Subtle ambient background glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 left-1/4 w-[420px] h-[420px] rounded-full bg-cyan-500/8 blur-[120px]" />
        <div className="absolute top-1/3 -right-24 w-[380px] h-[380px] rounded-full bg-indigo-500/8 blur-[120px]" />
      </div>

      <div className="relative z-10 max-w-4xl mx-auto">
        {/* Calm Header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-cyan-400/80 mb-1.5 flex items-center gap-2">
              <span>{todayDisplay} · Daily Brief</span>
              {localModeActive && (
                <span className="px-2 py-0.5 rounded-full text-[9px] bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 tracking-wider">
                  LOCAL-FIRST OFFLINE
                </span>
              )}
            </p>
            <h1 className="text-3xl sm:text-4xl font-serif font-normal text-white tracking-tight">
              {data ? `Good day, ${data.userName}` : 'Today'}
            </h1>
            {data?.greeting && (
              <p className="text-sm text-white/60 mt-1.5 max-w-2xl leading-relaxed">
                {data.greeting}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <Link
              href="/brief"
              className="px-3.5 py-2 rounded-full text-xs font-mono bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 transition-all"
            >
              Pre-Call Briefs &rarr;
            </Link>
            <Link
              href="/ask"
              className="px-3.5 py-2 rounded-full text-xs font-mono bg-white/5 hover:bg-white/10 border border-white/10 text-white/80 hover:text-white transition-all"
            >
              Ask Your Notes
            </Link>
            <Link
              href="/explore"
              className="px-3.5 py-2 rounded-full text-xs font-mono bg-white/5 hover:bg-white/10 border border-white/10 text-white/65 hover:text-white transition-all"
            >
              3D Map
            </Link>
          </div>
        </header>

        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-56 rounded-2xl border border-white/10 bg-white/[0.03] animate-pulse p-6"
              />
            ))}
          </div>
        )}

        {error && !loading && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-200">
            <p className="font-medium mb-2">Could not load your cognitive briefing</p>
            <p className="text-xs text-rose-200/75 mb-4">{error}</p>
            <button
              type="button"
              onClick={loadToday}
              className="px-3.5 py-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-xs font-mono"
            >
              Retry
            </button>
          </div>
        )}

        {data && !loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* CARD 1: Prospective Memory — Upcoming Plans & Open Loops */}
            <section className="rounded-2xl border border-white/10 bg-[#0d0e17]/80 backdrop-blur-xl p-6 flex flex-col justify-between shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-cyan-300">
                    01 · Upcoming Plans &amp; Open Loops
                  </span>
                  <span className="text-[11px] font-mono text-white/40">
                    {data.resolvedLoopsCount} resolved
                  </span>
                </div>

                {data.upcomingPlans && data.upcomingPlans.length > 0 && (
                  <div className="space-y-2.5 mb-4">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-emerald-300/80">
                      📅 Scheduled &amp; Countdown Radar
                    </p>
                    {data.upcomingPlans.map((plan) => {
                      const isToday = plan.status === 'today';
                      const isTomorrow = plan.status === 'tomorrow';
                      return (
                        <div
                          key={plan.id}
                          className={`rounded-xl p-3 flex items-start justify-between gap-3 border ${
                            isToday
                              ? 'bg-emerald-500/15 border-emerald-400/45 shadow-[0_0_20px_rgba(16,185,129,0.18)]'
                              : isTomorrow
                                ? 'bg-cyan-500/10 border-cyan-400/30'
                                : 'bg-white/[0.03] border-white/10'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span
                                className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
                                  isToday
                                    ? 'bg-emerald-400 text-black border-emerald-300'
                                    : isTomorrow
                                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35'
                                      : 'bg-white/5 text-white/75 border-white/15'
                                }`}
                              >
                                {plan.kind === 'birthday' ? '🎂 ' : ''}{plan.countdownLabel}
                              </span>
                              <span className="text-[10px] font-mono text-white/50">
                                {formatDateLabel(plan.dueDate)}
                              </span>
                            </div>
                            <p className="text-sm text-white/95 leading-snug">{plan.title}</p>
                            <p className="text-[10px] font-mono text-white/40 mt-1">
                              Logged {formatDateLabel(plan.loggedDate)}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={resolvingId === plan.id}
                            onClick={() => handleResolveLoop(plan.id)}
                            className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-mono bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 transition-colors disabled:opacity-50"
                          >
                            {resolvingId === plan.id ? '…' : 'Done'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {data.openLoops.length === 0 && (!data.upcomingPlans || data.upcomingPlans.length === 0) ? (
                  <div className="py-6 text-center rounded-xl bg-white/[0.02] border border-dashed border-white/10">
                    <p className="text-sm text-white/75 mb-1">Working memory is clear</p>
                    <p className="text-xs text-white/45">
                      Write future plans (&ldquo;Aarav&apos;s birthday is in 4 days&rdquo;) or promises (&ldquo;I need to call…&rdquo;) in any memory to track them here automatically.
                    </p>
                  </div>
                ) : data.openLoops.length > 0 ? (
                  <ul className="space-y-3">
                    {data.openLoops.map((loop) => (
                      <li
                        key={loop.id}
                        className="rounded-xl bg-white/[0.03] border border-white/8 p-3.5 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm text-white/90 leading-snug">{loop.text}</p>
                          <div className="flex flex-wrap items-center gap-2 mt-2">
                            <span className="text-[10px] font-mono text-white/40">
                              {formatDateLabel(loop.detectedDate || loop.createdAt)}
                            </span>
                            {loop.triggerEntity && (
                              <Link
                                href={`/?focus=${encodeURIComponent(loop.triggerEntity)}`}
                                className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25 transition-colors"
                              >
                                {loop.triggerEntity}
                              </Link>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={resolvingId === loop.id}
                          onClick={() => handleResolveLoop(loop.id)}
                          className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-mono bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 transition-colors disabled:opacity-50"
                        >
                          {resolvingId === loop.id ? '…' : 'Done'}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </section>

            {/* CARD 2: Chronesthesia — Memory Echo + Spreading Activation */}
            <section className="rounded-2xl border border-white/10 bg-[#0d0e17]/80 backdrop-blur-xl p-6 flex flex-col justify-between shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-violet-300">
                    02 · Memory Echo
                  </span>
                  {data.memoryEcho && (
                    <span className="text-[11px] font-mono text-white/45">
                      {formatDateLabel(data.memoryEcho.date)}
                    </span>
                  )}
                </div>

                {!data.memoryEcho ? (
                  <p className="text-sm text-white/55">
                    Add a few life entries and your brain will resurface meaningful chapters and anniversaries here.
                  </p>
                ) : (
                  <>
                    <p className="text-xs text-violet-300/80 mb-2">{data.memoryEcho.reason}</p>
                    <blockquote className="text-sm text-white/85 leading-relaxed border-l-2 border-violet-400/40 pl-3.5 mb-4">
                      &ldquo;{data.memoryEcho.excerpt}
                      {data.memoryEcho.excerpt.length >= 260 ? '…' : ''}&rdquo;
                    </blockquote>

                    {data.memoryEcho.activatedMemories.length > 0 && (
                      <div>
                        <p className="text-[10px] font-mono uppercase tracking-wider text-white/40 mb-2">
                          Spreading Activation · Linked in Your Brain
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {data.memoryEcho.activatedMemories.map((mem) => (
                            <Link
                              key={mem.id}
                              href={`/?focus=${encodeURIComponent(mem.name)}`}
                              className="px-2.5 py-1 rounded-full text-xs bg-violet-500/12 hover:bg-violet-500/25 border border-violet-400/25 text-violet-200 transition-colors"
                            >
                              {mem.name}
                              <span className="ml-1.5 text-[10px] text-violet-300/60 font-mono">
                                {mem.hop === 0 ? 'core' : `${mem.hop}-hop`}
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* CARD 3: Subconscious Signal — Top Tension & Life Vectors */}
            <section className="rounded-2xl border border-white/10 bg-[#0d0e17]/80 backdrop-blur-xl p-6 flex flex-col justify-between shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-amber-300">
                    03 · Cognitive Focus
                  </span>
                  {data.topTension?.severity && (
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300">
                      {data.topTension.severity}
                    </span>
                  )}
                </div>

                {data.topTension ? (
                  <div className="mb-4">
                    <h2 className="text-base font-medium text-white mb-1.5">
                      {data.topTension.headline || data.topTension.title || 'Active Cognitive Tension'}
                    </h2>
                    <p className="text-xs text-white/65 leading-relaxed">
                      {data.topTension.description || data.topTension.detail || ''}
                    </p>
                  </div>
                ) : (
                  <div className="mb-4">
                    <h2 className="text-base font-medium text-white mb-1">Steady Equilibrium</h2>
                    <p className="text-xs text-white/60 leading-relaxed">
                      No unresolved cognitive tensions flagged right now. As you log more thoughts, recurring contradictions and growth edges surface here.
                    </p>
                  </div>
                )}

                {data.predictiveAbsences && data.predictiveAbsences.length > 0 && (
                  <div className="space-y-2 pt-3 mb-3 border-t border-white/8">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-amber-300/80">
                      Predictive Coding · Quiet Shifts
                    </p>
                    {data.predictiveAbsences.map((abs) => (
                      <div
                        key={abs.id}
                        className="rounded-xl bg-amber-500/[0.06] border border-amber-400/20 p-3 flex items-start justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <Link
                              href={`/?focus=${encodeURIComponent(abs.entityName)}`}
                              className="text-xs font-medium text-amber-200 hover:text-white underline-offset-2 hover:underline"
                            >
                              {abs.entityName}
                            </Link>
                            <span className="text-[10px] font-mono text-amber-300/70">
                              quiet {abs.silentDays}d
                            </span>
                          </div>
                          <p className="text-[11px] text-white/65 leading-snug">{abs.prompt}</p>
                        </div>
                        <button
                          type="button"
                          disabled={dismissingAbsenceId === abs.id}
                          onClick={() => handleDismissAbsence(abs.id)}
                          className="shrink-0 px-2 py-1 rounded-full text-[10px] font-mono bg-white/5 hover:bg-white/10 border border-white/10 text-white/60 hover:text-white transition-colors disabled:opacity-40"
                        >
                          {dismissingAbsenceId === abs.id ? '…' : 'Got it'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {data.lifeVectors.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-white/8">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-white/40">
                      Life Trajectories
                    </p>
                    {data.lifeVectors.map((vec, i) => (
                      <div key={i} className="flex items-center justify-between text-xs">
                        <span className="text-white/80 font-medium">
                          {vec.domain || vec.name || 'Trajectory'}
                        </span>
                        <span className="text-white/50 truncate max-w-[60%]">
                          {vec.trajectory || vec.summary || 'Tracking'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* CARD 4: Sleep Consolidation — While You Slept */}
            <section className="rounded-2xl border border-white/10 bg-[#0d0e17]/80 backdrop-blur-xl p-6 flex flex-col justify-between shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-emerald-300">
                    04 · Sleep Consolidation
                  </span>
                  <button
                    type="button"
                    disabled={consolidating}
                    onClick={handleRunConsolidation}
                    className="px-3 py-1 rounded-full text-[11px] font-mono bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 transition-all disabled:opacity-50"
                  >
                    {consolidating ? 'Consolidating…' : 'Run Tidy-Up'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5 mb-4">
                  <div className="rounded-xl bg-white/[0.03] border border-white/8 p-3 text-center">
                    <div className="text-lg font-mono text-white">{data.consolidation.totalNodes}</div>
                    <div className="text-[10px] font-mono text-white/45">Memories</div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/8 p-3 text-center">
                    <div className="text-lg font-mono text-white">{data.consolidation.totalSynapses}</div>
                    <div className="text-[10px] font-mono text-white/45">Synapses</div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/8 p-3 text-center">
                    <div className="text-lg font-mono text-cyan-300">
                      {data.consolidation.duplicateCandidates.length}
                    </div>
                    <div className="text-[10px] font-mono text-white/45">Duplicates</div>
                  </div>
                </div>

                {data.consolidation.lastRun ? (
                  <div className="rounded-xl bg-emerald-500/8 border border-emerald-400/20 p-3.5 mb-3">
                    <p className="text-xs text-emerald-100/90 leading-relaxed">
                      {data.consolidation.lastRun.summary}
                    </p>
                    <p className="text-[10px] font-mono text-emerald-300/60 mt-2">
                      Last pass: {formatDateLabel(data.consolidation.lastRun.ranAt)} · Dominant:{' '}
                      {data.consolidation.lastRun.dominantLobe}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-white/55 leading-relaxed mb-3">
                    Run a consolidation pass to check cortical balance, spot near-duplicate memories, and summarize your brain&apos;s recent growth.
                  </p>
                )}

                <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-violet-500/10 border border-violet-400/25 px-3 py-2.5">
                  <div className="text-[11px] text-violet-100/90">
                    <span className="font-mono uppercase text-[10px] text-violet-300 block">
                      Deep Sleep · Neocortex
                    </span>
                    Distill memories into local <code className="font-mono text-emerald-300">.safetensors</code> weights
                  </div>
                  <Link
                    href="/neocortex"
                    className="shrink-0 px-2.5 py-1 rounded-lg bg-violet-600/80 hover:bg-violet-500 text-white text-[10px] font-mono transition-colors"
                  >
                    Open Studio &rarr;
                  </Link>
                </div>

                {neuroAudit && (
                  <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-cyan-500/8 border border-cyan-400/20 px-3 py-2 text-[11px]">
                    <div className="text-white/75 font-mono text-[10px]">
                      <span className="text-cyan-300">{neuroAudit.claimsExtracted}</span> claims ·{' '}
                      <span className="text-violet-300">{neuroAudit.canonicalEpisodes}</span> episodes ·{' '}
                      <span className="text-emerald-300">{neuroAudit.arcsCount}</span> life arcs
                      {neuroAudit.duplicateEntries > 0 && (
                        <span className="text-amber-300"> · {neuroAudit.duplicateEntries} exact dupes</span>
                      )}
                    </div>
                    <Link
                      href="/settings"
                      className="shrink-0 text-[10px] font-mono text-cyan-300 hover:text-cyan-200"
                    >
                      Vault &rarr;
                    </Link>
                  </div>
                )}

                {proposalToast && (
                  <div className="mb-3 rounded-xl bg-cyan-500/12 border border-cyan-400/30 px-3 py-2 text-[11px] font-mono text-cyan-200">
                    ✓ {proposalToast}
                  </div>
                )}

                {data.consolidation.proposals && data.consolidation.proposals.length > 0 ? (
                  <div className="space-y-2.5 pt-2 border-t border-white/8">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-emerald-300/80">
                        Morning Proposals (1-Tap)
                      </p>
                      {(data.consolidation.savedHeuristicsCount || 0) > 0 && (
                        <span className="text-[10px] font-mono text-white/45">
                          {data.consolidation.savedHeuristicsCount} principles saved
                        </span>
                      )}
                    </div>
                    {data.consolidation.proposals.map((prop) => {
                      const badgeCls =
                        prop.kind === 'heuristic'
                          ? 'bg-violet-500/15 text-violet-300 border-violet-400/30'
                          : prop.kind === 'bridge'
                            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30'
                            : 'bg-amber-500/15 text-amber-300 border-amber-400/30';
                      const badgeLabel =
                        prop.kind === 'heuristic'
                          ? 'Principle'
                          : prop.kind === 'bridge'
                            ? 'Cross-Lobe Bridge'
                            : 'Merge';
                      const busy = handlingProposalId === prop.id;
                      return (
                        <div
                          key={prop.id}
                          className="rounded-xl bg-white/[0.03] border border-white/10 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[9px] font-mono uppercase px-2 py-0.5 rounded-full border ${badgeCls}`}
                            >
                              {badgeLabel}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDismissProposal(prop.id)}
                                className="px-2 py-0.5 rounded-full text-[10px] font-mono text-white/50 hover:text-white bg-white/5 hover:bg-white/10 disabled:opacity-40"
                              >
                                Skip
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleAcceptProposal(prop)}
                                className="px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-200 disabled:opacity-40"
                              >
                                {busy ? '…' : 'Accept'}
                              </button>
                            </div>
                          </div>
                          <div>
                            <div className="text-xs font-medium text-white/90">{prop.title}</div>
                            <p className="text-[11px] text-white/60 leading-snug mt-0.5">
                              {prop.description}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  data.consolidation.duplicateCandidates.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-white/40">
                        Possible Duplicates Spotted
                      </p>
                      {data.consolidation.duplicateCandidates.slice(0, 2).map((dup) => (
                        <div
                          key={`${dup.aId}-${dup.bId}`}
                          className="text-xs text-white/70 flex items-center justify-between"
                        >
                          <span className="truncate">
                            {dup.aName} ↔ {dup.bName}
                          </span>
                          <span className="text-[10px] font-mono text-cyan-300/80 ml-2">
                            {Math.round(dup.similarity * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                )}
              </div>
            </section>
          </div>
        )}
      </div>

      <Navigation />
    </main>
  );
}
