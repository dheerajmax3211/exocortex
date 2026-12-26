'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Navigation from '@/components/ui/Navigation';
import {
  formatClientBriefAsMarkdown,
  type ClientBriefsPayload,
  type ClientMeetingBrief,
} from '@/lib/neuro-symbolic/meeting-brief';
import {
  getLocalClientBriefs,
  ingestMemoryLocally,
  isLocalFirstMode,
  setStorageMode,
} from '@/lib/local-runtime/local-brain-client';

const SAMPLE_CLIENT_NOTES: Array<{ eventDate: string; text: string }> = [
  {
    eventDate: new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10),
    text: 'Coaching call with Sarah Chen (Founder at Northstar AI). ARR is $45k, team size is 8, runway is 11 months. Top priority is fixing enterprise onboarding before Q2. I promised to send her my B2B onboarding checklist before next call. Sarah will share her updated hiring plan.',
  },
  {
    eventDate: new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10),
    text: 'Follow-up sync with Sarah Chen. Sent the B2B onboarding checklist earlier and she rolled it out. ARR grew to $62k, team size is 11, runway is 14 months. Churn dropped to 2.1%. Next call with Sarah Chen in 2 days — I need to review her VP Engineering scorecard and compensation bands.',
  },
  {
    eventDate: new Date(Date.now() - 12 * 86400000).toISOString().slice(0, 10),
    text: 'Strategy session with Marcus Vance (Managing Partner, Ridgeway Capital). Retainer budget is $8k/mo. Main focus is preparing LP memo for Fund II. I will draft the executive summary outline by Friday. Marcus agreed to introduce me to two portfolio founders.',
  },
];

export default function PreCallBriefPage() {
  const [payload, setPayload] = useState<ClientBriefsPayload | null>(null);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [isLocal, setIsLocal] = useState(false);
  const [quickNote, setQuickNote] = useState('');
  const [quickDate, setQuickDate] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAllReceipts, setShowAllReceipts] = useState(false);

  const loadBriefs = useCallback(async () => {
    setLoading(true);
    try {
      if (isLocalFirstMode()) {
        setIsLocal(true);
        const localData = await getLocalClientBriefs();
        setPayload(localData);
        if (localData.briefs.length > 0) {
          setSelectedClientId((prev) =>
            prev && localData.briefs.some((b) => b.id === prev) ? prev : localData.briefs[0].id
          );
        }
        return;
      }

      setIsLocal(false);
      const res = await fetch('/api/brief');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as ClientBriefsPayload;
      setPayload(json);
      if (json.briefs.length > 0) {
        setSelectedClientId((prev) =>
          prev && json.briefs.some((b) => b.id === prev) ? prev : json.briefs[0].id
        );
      }
    } catch {
      try {
        setIsLocal(true);
        const localData = await getLocalClientBriefs();
        setPayload(localData);
        if (localData.briefs.length > 0) {
          setSelectedClientId((prev) =>
            prev && localData.briefs.some((b) => b.id === prev) ? prev : localData.briefs[0].id
          );
        }
      } catch {
        setPayload({
          briefs: [],
          upcomingMeetings: [],
          totalClients: 0,
          totalOpenPromises: 0,
          generatedAt: new Date().toISOString(),
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBriefs();
  }, [loadBriefs]);

  const filteredBriefs = useMemo(() => {
    const list = payload?.briefs || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (b) =>
        b.clientName.toLowerCase().includes(q) ||
        (b.roleOrOrg || '').toLowerCase().includes(q) ||
        b.receipts.some((r) => r.quote.toLowerCase().includes(q))
    );
  }, [payload, search]);

  const activeBrief: ClientMeetingBrief | null = useMemo(() => {
    if (filteredBriefs.length === 0) return null;
    return filteredBriefs.find((b) => b.id === selectedClientId) || filteredBriefs[0];
  }, [filteredBriefs, selectedClientId]);

  const handleQuickLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickNote.trim();
    if (!text) return;

    setSavingNote(true);
    setStatusBanner(null);
    try {
      if (isLocal || isLocalFirstMode()) {
        await ingestMemoryLocally(text, {
          eventDate: quickDate || undefined,
          source: 'call_note',
        });
      } else {
        const res = await fetch('/api/ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            event_date: quickDate || undefined,
            source: 'typed',
            autoCommit: true,
          }),
        });
        if (!res.ok) {
          // Graceful fallback to local vault if server unreachable
          await ingestMemoryLocally(text, {
            eventDate: quickDate || undefined,
            source: 'call_note',
          });
        }
      }
      setQuickNote('');
      setQuickDate('');
      setStatusBanner('Note saved and pre-call briefs updated.');
      await loadBriefs();
    } catch (err: any) {
      setStatusBanner(`Could not save note: ${err?.message || 'Unknown error'}`);
    } finally {
      setSavingNote(false);
    }
  };

  const handleLoadSampleLocalNotes = async () => {
    setSavingNote(true);
    setStatusBanner(null);
    try {
      setStorageMode('local');
      setIsLocal(true);
      for (const sample of SAMPLE_CLIENT_NOTES) {
        await ingestMemoryLocally(sample.text, {
          eventDate: sample.eventDate,
          source: 'sample_client_note',
        });
      }
      setStatusBanner('Loaded 3 sample client notes locally in your browser (zero server writes).');
      await loadBriefs();
    } finally {
      setSavingNote(false);
    }
  };

  const handleCopyMarkdown = async (brief: ClientMeetingBrief) => {
    const md = formatClientBriefAsMarkdown(brief);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedId(brief.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setStatusBanner('Clipboard copy unavailable in this browser context.');
    }
  };

  return (
    <main className="min-h-screen bg-[#07070c] text-white px-4 pt-6 pb-32">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-cyan-400">
              <span>Confidential Pre-Call Briefs</span>
              <span className="text-white/25">·</span>
              <span className={isLocal ? 'text-emerald-300' : 'text-indigo-300'}>
                {isLocal ? 'On-Device Private Vault' : 'Encrypted Cloud Sync'}
              </span>
            </div>
            <h1 className="text-3xl md:text-4xl font-serif font-bold tracking-tight mt-1">
              Walk into every call prepared.
            </h1>
            <p className="text-sm text-white/60 mt-1 max-w-2xl">
              Zero meeting bots. Every line — last discussed, open promises, and what changed — links directly to your exact original note.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/welcome"
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-white/70 transition-colors"
            >
              Product Overview
            </Link>
            <Link
              href="/ask"
              className="px-3.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-xs font-medium text-cyan-200 transition-colors"
            >
              Ask Your Notes &rarr;
            </Link>
          </div>
        </header>

        {/* Fast Post-Call Capture Bar */}
        <form
          onSubmit={handleQuickLog}
          className="rounded-2xl bg-[#10101a] border border-white/10 p-4 space-y-3 shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="quick-call-note" className="text-xs font-mono uppercase tracking-wider text-white/60">
              Log a Post-Call Note (60-Second Dump)
            </label>
            <span className="text-[11px] text-white/40">
              Tip: include client name, numbers, promises, and next call date
            </span>
          </div>
          <textarea
            id="quick-call-note"
            value={quickNote}
            onChange={(e) => setQuickNote(e.target.value)}
            rows={2}
            placeholder='e.g. "Call with Sarah Chen (Northstar AI). ARR hit $62k, team is 11. Next call in 3 days — I promised to send the VP Eng scorecard."'
            className="w-full rounded-xl bg-black/50 border border-white/10 focus:border-cyan-400/50 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-white/30"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label htmlFor="quick-call-date" className="text-[11px] text-white/45 font-mono">
                Date (optional):
              </label>
              <input
                id="quick-call-date"
                type="date"
                value={quickDate}
                onChange={(e) => setQuickDate(e.target.value)}
                className="rounded-lg bg-black/50 border border-white/10 px-2.5 py-1 text-xs font-mono text-white/80"
              />
            </div>
            <button
              type="submit"
              disabled={savingNote || !quickNote.trim()}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-semibold text-xs transition-colors disabled:opacity-40"
            >
              {savingNote ? 'Saving…' : 'Save Call Note'}
            </button>
          </div>
          {statusBanner && (
            <div className="text-xs font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 rounded-xl px-3 py-2">
              ✓ {statusBanner}
            </div>
          )}
        </form>

        {/* Summary KPI Strip */}
        {payload && (
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#10101a] border border-white/10 p-4">
              <div className="text-2xl font-mono font-bold text-white">{payload.totalClients}</div>
              <div className="text-xs text-white/50 mt-0.5">Active Clients &amp; Contacts</div>
            </div>
            <div className="rounded-2xl bg-[#10101a] border border-white/10 p-4">
              <div className="text-2xl font-mono font-bold text-amber-300">{payload.totalOpenPromises}</div>
              <div className="text-xs text-white/50 mt-0.5">Open Promises to Track</div>
            </div>
            <div className="rounded-2xl bg-[#10101a] border border-white/10 p-4">
              <div className="text-2xl font-mono font-bold text-cyan-300">
                {payload.briefs.filter((b) => b.nextMeeting).length}
              </div>
              <div className="text-xs text-white/50 mt-0.5">Upcoming Calls Scheduled</div>
            </div>
          </div>
        )}

        {/* Main 2-Column Workspace */}
        {loading ? (
          <div className="rounded-2xl bg-[#10101a] border border-white/10 p-12 text-center text-sm text-white/50">
            Building receipt-backed client briefs…
          </div>
        ) : filteredBriefs.length === 0 ? (
          <div className="rounded-2xl bg-[#10101a] border border-white/10 p-8 md:p-10 text-center space-y-4">
            <h2 className="text-xl font-serif font-semibold text-white">No client call notes yet</h2>
            <p className="text-sm text-white/60 max-w-lg mx-auto">
              Log one post-call note above (mentioning a person&apos;s name, numbers, or commitments) — or load 3 realistic sample notes locally in your browser to inspect how Pre-Call Briefs work.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleLoadSampleLocalNotes}
                disabled={savingNote}
                className="px-4 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-xs font-mono text-cyan-200 transition-colors"
              >
                Load 3 Sample Client Notes (Local Preview)
              </button>
              <Link
                href="/settings"
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono text-white/80 transition-colors"
              >
                Import Calendar (.ics) or Markdown
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Client Directory Column */}
            <aside className="lg:col-span-4 space-y-3">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter clients or topics…"
                className="w-full rounded-xl bg-[#10101a] border border-white/10 px-3.5 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-cyan-400/40"
              />
              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {filteredBriefs.map((brief) => {
                  const selected = activeBrief?.id === brief.id;
                  return (
                    <button
                      key={brief.id}
                      type="button"
                      onClick={() => {
                        setSelectedClientId(brief.id);
                        setShowAllReceipts(false);
                      }}
                      className={`w-full text-left rounded-2xl p-3.5 border transition-all ${
                        selected
                          ? 'bg-cyan-500/12 border-cyan-400/45 shadow-[0_0_24px_rgba(34,211,238,0.12)]'
                          : 'bg-[#10101a] border-white/8 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-white truncate">
                            {brief.clientName}
                          </div>
                          {brief.roleOrOrg && (
                            <div className="text-[11px] text-white/50 truncate">{brief.roleOrOrg}</div>
                          )}
                        </div>
                        {brief.nextMeeting ? (
                          <span className="shrink-0 px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/35 text-[10px] font-mono text-cyan-200">
                            {brief.nextMeeting.countdownLabel}
                          </span>
                        ) : (
                          <span className="shrink-0 text-[10px] font-mono text-white/40">
                            {brief.lastSeenDate}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-center gap-3 text-[10px] font-mono text-white/50">
                        <span>{brief.totalNotes} note{brief.totalNotes === 1 ? '' : 's'}</span>
                        {brief.openPromises.length > 0 && (
                          <span className="text-amber-300">
                            {brief.openPromises.length} promise{brief.openPromises.length === 1 ? '' : 's'}
                          </span>
                        )}
                        {brief.whatChanged.length > 0 && (
                          <span className="text-emerald-300">
                            {brief.whatChanged.length} shift{brief.whatChanged.length === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Active 1-Page Pre-Call Brief */}
            {activeBrief && (
              <section className="lg:col-span-8 rounded-2xl bg-[#10101a] border border-white/10 p-5 md:p-6 space-y-6 shadow-xl">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-2xl font-serif font-bold text-white">
                        {activeBrief.clientName}
                      </h2>
                      {activeBrief.nextMeeting && (
                        <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-xs font-mono text-cyan-200">
                          Next Call: {activeBrief.nextMeeting.countdownLabel} ({activeBrief.nextMeeting.dueDate})
                        </span>
                      )}
                    </div>
                    {activeBrief.roleOrOrg && (
                      <p className="text-xs text-white/55 mt-0.5">{activeBrief.roleOrOrg}</p>
                    )}
                    <p className="text-[11px] font-mono text-white/40 mt-1">
                      {activeBrief.totalNotes} source note{activeBrief.totalNotes === 1 ? '' : 's'} · {activeBrief.firstSeenDate} → {activeBrief.lastSeenDate}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyMarkdown(activeBrief)}
                      className="px-3 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-mono text-white transition-colors"
                    >
                      {copiedId === activeBrief.id ? '✓ Copied Brief' : 'Copy Markdown'}
                    </button>
                    {activeBrief.entityId && (
                      <Link
                        href={`/browse/${activeBrief.entityId}`}
                        className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-mono text-white/75 transition-colors"
                      >
                        Full Profile
                      </Link>
                    )}
                  </div>
                </div>

                {/* 1. Last Discussed */}
                {activeBrief.lastDiscussed && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                        1 · Last Discussed
                      </h3>
                      <span className="text-[11px] font-mono text-white/45">
                        Receipt: {activeBrief.lastDiscussed.date}
                      </span>
                    </div>
                    <div className="rounded-xl bg-white/[0.04] border border-white/8 p-4">
                      <p className="text-sm text-white/90 leading-relaxed">
                        &ldquo;{activeBrief.lastDiscussed.quote}&rdquo;
                      </p>
                    </div>
                  </div>
                )}

                {/* 2. Open Promises */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-amber-300">
                    2 · Open Promises &amp; Commitments ({activeBrief.openPromises.length})
                  </h3>
                  {activeBrief.openPromises.length === 0 ? (
                    <p className="text-xs text-white/45 rounded-xl bg-white/[0.02] border border-white/6 p-3.5">
                      No open commitments detected for {activeBrief.clientName}. Completed items are automatically filtered out.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {activeBrief.openPromises.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-xl bg-amber-500/[0.06] border border-amber-400/20 p-3.5 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 uppercase">
                              {p.owner === 'you' ? 'Your Promise' : `${activeBrief.clientName}'s Commitment`}
                            </span>
                            <span className="text-white/45">Logged {p.date}</span>
                          </div>
                          <p className="text-sm text-white/90">{p.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. What Changed */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-300">
                    3 · What Changed ({activeBrief.whatChanged.length})
                  </h3>
                  {activeBrief.whatChanged.length === 0 ? (
                    <p className="text-xs text-white/45 rounded-xl bg-white/[0.02] border border-white/6 p-3.5">
                      Log metrics (ARR, team size, runway, churn, budget, or top priority) across two or more calls to track exact deltas here.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {activeBrief.whatChanged.map((c, idx) => (
                        <div
                          key={`${c.metric}-${idx}`}
                          className="rounded-xl bg-emerald-500/[0.06] border border-emerald-400/20 p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono uppercase text-emerald-300">
                              {c.metric}
                            </span>
                            {c.deltaLabel && (
                              <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200">
                                {c.deltaLabel}
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-white">
                            {c.previousValue} <span className="text-white/40">&rarr;</span> {c.latestValue}
                          </div>
                          <div className="text-[10px] font-mono text-white/45">
                            {c.previousDate} &rarr; {c.latestDate}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Verbatim Source Receipts */}
                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-white/60">
                      4 · Verbatim Source Receipts ({activeBrief.receipts.length})
                    </h3>
                    {activeBrief.receipts.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setShowAllReceipts((v) => !v)}
                        className="text-xs font-mono text-cyan-300 hover:text-cyan-200"
                      >
                        {showAllReceipts ? 'Show Recent 3' : `Show All ${activeBrief.receipts.length}`}
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {(showAllReceipts ? activeBrief.receipts : activeBrief.receipts.slice(0, 3)).map((r) => (
                      <div
                        key={r.entryId}
                        className="rounded-xl bg-black/40 border border-white/8 p-3.5 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono text-white/40">
                          <span>{r.date}</span>
                          <span>{r.source || 'note'}</span>
                        </div>
                        <p className="text-xs text-white/80 leading-relaxed whitespace-pre-wrap">
                          {r.quote}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
      <Navigation />
    </main>
  );
}
