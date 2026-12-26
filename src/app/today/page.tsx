'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import calm from '@/components/calm/calm.module.css';
import ToolPage from '@/components/calm/ToolPage';
import { whenItWas } from '@/lib/memory-return';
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
  if (!iso) return 'Some time ago';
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

  const loadToday = useCallback(async () => {
    try {
      setError(null);
      if (isLocalFirstMode()) {
        const localPayload = await getLocalTodayPayload();
        setData(localPayload as unknown as TodayPayload);
        if (localPayload.neuroAudit) setNeuroAudit(localPayload.neuroAudit);
        return;
      }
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
      if (isLocalFirstMode()) {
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
        setProposalToast(body.message || 'Done.');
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
      if (isLocalFirstMode()) {
        await loadToday();
        return;
      }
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

  const plans = data?.upcomingPlans ?? [];
  const kept = data?.consolidation;

  return (
    <ToolPage
      title="Your day"
      about={new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
    >
      {loading && <p role="status">Opening your day.</p>}
      {error && !loading && (
        <p role="alert" className={calm.error}>
          Your day could not be opened. <button type="button" className={calm.link} onClick={loadToday}>Try again</button>
        </p>
      )}

      {data && kept && !loading && (
        <div className="grid gap-12">
          <section className="grid gap-4">
            <h2 className={calm.heading}>Coming up</h2>
            {plans.length === 0 && data.openLoops.length === 0 && (
              <p>Nothing is waiting for you. When you write a plan, like “Aarav’s birthday is in 4 days”, or a promise, like “I need to call Meera”, it shows here.</p>
            )}
            <ul className="grid gap-5">
              {plans.map((plan) => (
                <li key={plan.id} className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xl">{plan.title}</p>
                    <p className="text-soft"><strong className="text-ink">{plan.countdownLabel}</strong>, {formatDateLabel(plan.dueDate)}</p>
                  </div>
                  <button type="button" className={calm.secondary} disabled={resolvingId === plan.id} onClick={() => handleResolveLoop(plan.id)}>Done</button>
                </li>
              ))}
              {data.openLoops.map((loop) => (
                <li key={loop.id} className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xl">{loop.text}</p>
                    <p className="text-soft">
                      {formatDateLabel(loop.detectedDate || loop.createdAt)}
                      {loop.triggerEntity && <>, about <Link href={`/timeline?search=${encodeURIComponent(loop.triggerEntity)}`} className={calm.link}>{loop.triggerEntity}</Link></>}
                    </p>
                  </div>
                  <button type="button" className={calm.secondary} disabled={resolvingId === loop.id} onClick={() => handleResolveLoop(loop.id)}>Done</button>
                </li>
              ))}
            </ul>
          </section>

          <section className="grid gap-4">
            <h2 className={calm.heading}>A day from the past</h2>
            {!data.memoryEcho ? <p>Once you have kept a few memories, one of them comes back here each day.</p> : (
              <>
                <figure className={calm.memory}>
                  <blockquote>{data.memoryEcho.excerpt}{data.memoryEcho.excerpt.length >= 260 ? '…' : ''}</blockquote>
                  <figcaption>{whenItWas(data.memoryEcho.date.slice(0, 10), undefined, data.memoryEcho.excerpt)}</figcaption>
                </figure>
                {data.memoryEcho.activatedMemories.length > 0 && (
                  <p className="flex flex-wrap gap-x-5 gap-y-1">
                    <span className="text-soft">It brings back</span>
                    {data.memoryEcho.activatedMemories.map((m) => <Link key={m.id} href={`/browse/${m.id}`} className={calm.link}>{m.name}</Link>)}
                  </p>
                )}
              </>
            )}
          </section>

          {(data.topTension || data.lifeVectors.length > 0 || (data.predictiveAbsences?.length ?? 0) > 0) && (
            <section className="grid gap-4">
              <h2 className={calm.heading}>Worth a thought</h2>
              {data.topTension && (
                <div>
                  <p className="font-bold">{data.topTension.headline || data.topTension.title}</p>
                  <p>{data.topTension.description || data.topTension.detail}</p>
                </div>
              )}
              {data.predictiveAbsences?.map((quiet) => (
                <div key={quiet.id} className="flex items-start justify-between gap-4">
                  <p>{quiet.prompt} <span className="text-soft">You last wrote about {quiet.entityName} {quiet.silentDays} days ago.</span></p>
                  <button type="button" className={calm.secondary} disabled={dismissingAbsenceId === quiet.id} onClick={() => handleDismissAbsence(quiet.id)}>Got it</button>
                </div>
              ))}
              {data.lifeVectors.map((v, i) => (
                <p key={i}><strong>{v.domain || v.name}</strong> <span className="text-soft">{v.trajectory || v.summary}</span></p>
              ))}
            </section>
          )}

          <section className="grid gap-4 justify-items-start">
            <h2 className={calm.heading}>Tidying up</h2>
            <p>
              You have {kept.totalNodes} people, places and things, with {kept.totalSynapses} connections between them.
              {neuroAudit && neuroAudit.duplicateEntries > 0 && ` ${neuroAudit.duplicateEntries} ${neuroAudit.duplicateEntries === 1 ? 'memory looks' : 'memories look'} written twice.`}
            </p>
            {proposalToast && <p role="status" className={calm.said}>{proposalToast}</p>}
            {kept.proposals?.map((idea) => (
              <div key={idea.id} className="grid gap-2">
                <p className="font-bold">{idea.title}</p>
                <p>{idea.description}</p>
                <div className="flex gap-3">
                  <button type="button" className={calm.primary} disabled={handlingProposalId === idea.id} onClick={() => handleAcceptProposal(idea)}>Accept</button>
                  <button type="button" className={calm.secondary} disabled={handlingProposalId === idea.id} onClick={() => handleDismissProposal(idea.id)}>Skip</button>
                </div>
              </div>
            ))}
            {!kept.proposals?.length && kept.duplicateCandidates.slice(0, 2).map((d) => (
              <p key={`${d.aId}-${d.bId}`}>{d.aName} and {d.bName} may be the same.</p>
            ))}
            <button type="button" className={calm.secondary} disabled={consolidating} onClick={handleRunConsolidation}>{consolidating ? 'Checking' : 'Check again'}</button>
          </section>
        </div>
      )}
    </ToolPage>
  );
}
