'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import Navigation from '@/components/ui/Navigation';
import { BRAIN_LOBES, type BrainLobeId } from '@/lib/graph/neural-atlas';
import type {
  AnalyzedBootstrapConversation,
  BootstrapPreviewSummary,
} from '@/lib/chatgpt-import';

interface CommitResult {
  committedEntries: number;
  skippedDuplicates: number;
  createdEntities: number;
  mergedEntities: number;
  createdEdges: number;
  ignitedNodeIds: string[];
  erasCovered: string[];
}

const NOISE_LABELS: Record<string, string> = {
  code_debug: 'Code / Debug',
  generic_utility: 'Trivia / Utility',
  too_brief: 'Too Brief',
  duplicate: 'Already Imported',
};

export default function BootstrapPage() {
  const [preview, setPreview] = useState<BootstrapPreviewSummary | null>(null);
  const [isSample, setIsSample] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [threshold, setThreshold] = useState(42);
  const [redactSecrets, setRedactSecrets] = useState(true);
  const [tab, setTab] = useState<'selected' | 'filtered' | 'all'>('selected');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [commitProgress, setCommitProgress] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<CommitResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  const applyPreview = (data: BootstrapPreviewSummary, sampleFlag = false) => {
    setPreview(data);
    setIsSample(sampleFlag);
    setCommitResult(null);
    const initial = new Set<string>();
    for (const c of data.conversations) {
      if (c.recommended) initial.add(c.externalId);
    }
    setSelectedIds(initial);
    setTab('selected');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setLoading(true);
    setError(null);
    setPreview(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('salienceThreshold', String(threshold));
      const res = await fetch('/api/import/chatgpt', {
        method: 'POST',
        body: form,
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to parse export file');
      applyPreview(body.preview, false);
    } catch (err: any) {
      setError(err?.message || 'Unable to parse export file');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSample = async () => {
    setLoading(true);
    setError(null);
    setFileName('sample-2yr-chatgpt-export.json');
    try {
      const res = await fetch('/api/import/chatgpt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sample-preview', salienceThreshold: threshold }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to load sample');
      applyPreview(body.preview, true);
    } catch (err: any) {
      setError(err?.message || 'Sample preview failed');
    } finally {
      setLoading(false);
    }
  };

  const handleThresholdChange = (nextThreshold: number) => {
    setThreshold(nextThreshold);
    if (!preview) return;
    const nextSel = new Set<string>();
    for (const c of preview.conversations) {
      if (c.noiseCategory !== 'duplicate' && c.salienceScore >= nextThreshold) {
        nextSel.add(c.externalId);
      }
    }
    setSelectedIds(nextSel);
  };

  const toggleConversation = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredConversations = useMemo(() => {
    if (!preview) return [];
    const q = search.trim().toLowerCase();
    return preview.conversations.filter((c) => {
      const isSelected = selectedIds.has(c.externalId);
      if (tab === 'selected' && !isSelected) return false;
      if (tab === 'filtered' && isSelected) return false;
      if (q) {
        const hay = `${c.title} ${c.domain} ${c.era} ${c.distilledMemory}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [preview, selectedIds, tab, search]);

  const liveLobeCounts = useMemo(() => {
    const counts: Record<BrainLobeId, number> = {
      frontal: 0,
      limbic: 0,
      temporal: 0,
      parietal: 0,
      occipital: 0,
      cerebellum: 0,
    };
    if (!preview) return counts;
    for (const c of preview.conversations) {
      if (selectedIds.has(c.externalId)) {
        counts[c.lobe] = (counts[c.lobe] || 0) + 1;
      }
    }
    return counts;
  }, [preview, selectedIds]);

  const handleCommitSelected = async () => {
    if (!preview || selectedIds.size === 0 || committing) return;
    const chosen = preview.conversations.filter((c) => selectedIds.has(c.externalId));
    setCommitting(true);
    setError(null);
    setCommitResult(null);

    const agg: CommitResult = {
      committedEntries: 0,
      skippedDuplicates: 0,
      createdEntities: 0,
      mergedEntities: 0,
      createdEdges: 0,
      ignitedNodeIds: [],
      erasCovered: [],
    };
    const eraSet = new Set<string>();

    try {
      const CHUNK_SIZE = 20;
      for (let i = 0; i < chosen.length; i += CHUNK_SIZE) {
        const chunk = chosen.slice(i, i + CHUNK_SIZE);
        setCommitProgress(
          `Igniting memories ${i + 1}–${Math.min(i + CHUNK_SIZE, chosen.length)} of ${chosen.length}...`
        );
        const res = await fetch('/api/import/chatgpt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'commit',
            conversations: chunk,
            redactSecrets,
          }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Batch commit failed');
        agg.committedEntries += body.committedEntries || 0;
        agg.skippedDuplicates += body.skippedDuplicates || 0;
        agg.createdEntities += body.createdEntities || 0;
        agg.mergedEntities += body.mergedEntities || 0;
        agg.createdEdges += body.createdEdges || 0;
        for (const nid of body.ignitedNodeIds || []) {
          if (!agg.ignitedNodeIds.includes(nid)) agg.ignitedNodeIds.push(nid);
        }
        for (const era of body.erasCovered || []) eraSet.add(era);
      }

      agg.erasCovered = Array.from(eraSet).sort();
      setCommitResult(agg);
    } catch (err: any) {
      setError(err?.message || 'Commit failed');
    } finally {
      setCommitting(false);
      setCommitProgress(null);
    }
  };

  const maxEraTotal = useMemo(() => {
    if (!preview?.eraHistogram?.length) return 1;
    return Math.max(1, ...preview.eraHistogram.map((e) => e.total));
  }, [preview]);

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
            <span className="text-[11px] font-mono uppercase tracking-widest text-cyan-300 bg-cyan-500/10 px-2.5 py-0.5 rounded-full border border-cyan-500/25">
              60-Second Life Bootstrap
            </span>
          </div>
          <Link
            href="/neocortex"
            className="text-xs font-mono px-3 py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/30 text-violet-200 transition-colors"
          >
            ⚡ Neocortex Weights &rarr;
          </Link>
        </div>

        {/* Hero */}
        <section className="rounded-3xl bg-gradient-to-br from-[#0e1526] via-[#101222] to-[#0a0c16] border border-white/10 p-6 sm:p-8 shadow-2xl space-y-4">
          <div className="text-[11px] font-mono uppercase tracking-[0.22em] text-cyan-400">
            ChatGPT &amp; Claude Export &rarr; 3D Living Brain
          </div>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight">
            Bootstrap Years of Memory in 60 Seconds
          </h1>
          <p className="text-sm text-white/65 leading-relaxed max-w-2xl">
            Drop your official <strong className="text-white">ChatGPT Export (.zip or conversations.json)</strong> or{' '}
            <strong className="text-white">Claude conversations-000.zip &amp; memories-000.zip</strong>. Our local{' '}
            <span className="text-cyan-300">Biological Salience Firewall</span> automatically strips out
            coding stack traces, trivia, and secrets — keeping only your real thoughts, life eras,
            people, trips, and turning points with exact historical dates.
          </p>

          {/* Dropzone + Sample */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
            <label className="md:col-span-2 flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-dashed border-cyan-500/35 hover:border-cyan-400/70 bg-black/35 hover:bg-cyan-500/[0.05] transition-all cursor-pointer text-center">
              <input
                type="file"
                accept=".zip,.json,application/zip,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="text-sm font-medium text-white">
                {loading
                  ? 'Scanning export through Salience Firewall...'
                  : fileName
                    ? `Loaded: ${fileName} (click to replace)`
                    : 'Drop ChatGPT .zip or conversations.json here'}
              </div>
              <div className="text-[11px] font-mono text-white/45 mt-1.5">
                ChatGPT: Settings &rarr; Data Controls &rarr; Export Data · 100% private local parsing
              </div>
            </label>

            <div className="flex flex-col justify-between p-4 rounded-2xl bg-black/35 border border-white/10 space-y-3">
              <div>
                <div className="text-xs font-semibold text-white">Want to see it work first?</div>
                <div className="text-[11px] text-white/50 mt-1">
                  Run a safe preview on a 10-chat synthetic mix (personal memories + noisy SQL/TS/trivia chats).
                </div>
              </div>
              <button
                type="button"
                onClick={handleLoadSample}
                disabled={loading}
                className="w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-mono text-cyan-200 transition-colors"
              >
                Try Sample Firewall Preview
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs font-mono text-rose-200">
            ⚠ {error}
          </div>
        )}

        {/* Post-commit ignition celebration */}
        {commitResult && (
          <section className="rounded-2xl bg-emerald-500/10 border border-emerald-400/40 p-6 space-y-4">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <div className="text-xs font-mono uppercase tracking-wider text-emerald-300">
                  ✓ Life Bootstrap Complete
                </div>
                <h2 className="text-xl font-serif font-bold text-white mt-1">
                  Ignited {commitResult.committedEntries} memories across {commitResult.erasCovered.length} life eras
                </h2>
                <p className="text-xs font-mono text-white/70 mt-1">
                  +{commitResult.createdEntities} new brain nodes · {commitResult.mergedEntities} merged into existing memories · +{commitResult.createdEdges} synapses · {commitResult.skippedDuplicates} duplicates skipped
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Link
                  href={
                    commitResult.ignitedNodeIds[0]
                      ? `/?focus=${encodeURIComponent(commitResult.ignitedNodeIds[0])}`
                      : '/'
                  }
                  className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs font-mono"
                >
                  🧠 Fly into 3D Brain &rarr;
                </Link>
                <Link
                  href="/neocortex"
                  className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-xs font-mono"
                >
                  ⚡ Train Local Weights on This Life
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Salience Firewall Dashboard */}
        {preview && (
          <>
            <section className="rounded-2xl bg-[#10121e] border border-white/10 p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs font-mono uppercase tracking-wider text-cyan-400 font-semibold">
                      Salience Firewall Report ({preview.format.toUpperCase()})
                    </h2>
                    {isSample && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono text-amber-200">
                        SAMPLE PREVIEW
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-white/55 mt-1">
                    {preview.dateRange.earliest && preview.dateRange.latest
                      ? `Spans ${preview.dateRange.earliest} to ${preview.dateRange.latest}. Only your own turns are distilled — never GPT/Claude filler.`
                      : 'Review every memory before committing to your brain.'}
                  </p>
                </div>

                {/* Threshold Slider */}
                <div className="min-w-[230px] p-3 rounded-xl bg-black/40 border border-white/10">
                  <div className="flex justify-between text-[10px] font-mono text-white/60 mb-1">
                    <span>SALIENCE FILTER</span>
                    <span className="text-cyan-300">Score &ge; {threshold}</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={75}
                    step={1}
                    value={threshold}
                    onChange={(e) => handleThresholdChange(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                  <div className="flex justify-between text-[9px] font-mono text-white/40">
                    <span>Broader</span>
                    <span>Balanced (42)</span>
                    <span>Strict Personal</span>
                  </div>
                </div>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-black/35 border border-white/5">
                  <div className="text-[10px] font-mono text-white/45 uppercase">Chats Scanned</div>
                  <div className="text-2xl font-bold text-white mt-1">
                    {preview.totalConversations}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25">
                  <div className="text-[10px] font-mono text-emerald-300 uppercase">
                    Selected Signal
                  </div>
                  <div className="text-2xl font-bold text-emerald-300 mt-1">
                    {selectedIds.size}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-black/35 border border-white/5">
                  <div className="text-[10px] font-mono text-white/45 uppercase">
                    Noise Blocked
                  </div>
                  <div className="text-2xl font-bold text-amber-300 mt-1">
                    {preview.totalConversations - selectedIds.size}
                  </div>
                  <div className="text-[10px] font-mono text-white/40 mt-0.5">
                    {preview.noiseBreakdown.code_debug} code · {preview.noiseBreakdown.generic_utility} trivia
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-black/35 border border-white/5">
                  <div className="text-[10px] font-mono text-white/45 uppercase">
                    Privacy Guard
                  </div>
                  <div className="text-2xl font-bold text-violet-300 mt-1">
                    {preview.totalRedactions}
                  </div>
                  <div className="text-[10px] font-mono text-white/40 mt-0.5">
                    keys/emails redacted
                  </div>
                </div>
              </div>

              {/* Era Timeline & 5-Lobe Ignition */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-black/35 border border-white/5 space-y-2.5">
                  <div className="text-[10px] font-mono uppercase text-white/50">
                    Life Eras Discovered
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {preview.eraHistogram.map((row) => (
                      <div key={row.era} className="flex items-center gap-2 text-[11px] font-mono">
                        <span className="w-16 text-white/60 shrink-0">{row.era}</span>
                        <div className="flex-1 h-2.5 rounded-full bg-white/5 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-cyan-500 to-violet-500 rounded-full"
                            style={{
                              width: `${Math.max(6, Math.round((row.total / maxEraTotal) * 100))}%`,
                            }}
                          />
                        </div>
                        <span className="w-14 text-right text-cyan-300 shrink-0">
                          {row.recommended}/{row.total}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-black/35 border border-white/5 space-y-2.5">
                  <div className="text-[10px] font-mono uppercase text-white/50">
                    3D Brain Lobes Igniting
                  </div>
                  <div className="space-y-2">
                    {(Object.keys(BRAIN_LOBES) as BrainLobeId[]).map((lobeId) => {
                      const meta = BRAIN_LOBES[lobeId];
                      const count = liveLobeCounts[lobeId] || 0;
                      const pct =
                        selectedIds.size > 0
                          ? Math.round((count / selectedIds.size) * 100)
                          : 0;
                      return (
                        <div key={lobeId} className="flex items-center gap-2.5 text-[11px] font-mono">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="w-36 truncate text-white/75">{meta.name}</span>
                          <div className="flex-1 h-2 rounded-full bg-white/5 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${pct}%`, backgroundColor: meta.color }}
                            />
                          </div>
                          <span className="w-8 text-right text-white/65">{count}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Action Commit Bar */}
              <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t border-white/10">
                <label className="inline-flex items-center gap-2 text-xs text-white/75 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={redactSecrets}
                    onChange={(e) => setRedactSecrets(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  <span>Auto-redact detected API keys, JWTs, emails &amp; phone numbers</span>
                </label>

                <button
                  type="button"
                  onClick={handleCommitSelected}
                  disabled={committing || selectedIds.size === 0}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-semibold text-xs font-mono shadow-lg disabled:opacity-40 transition-all"
                >
                  {committing
                    ? commitProgress || 'Igniting 3D Brain...'
                    : `⚡ Commit ${selectedIds.size} Personal Memories into Brain`}
                </button>
              </div>
            </section>

            {/* Review Queue */}
            <section className="rounded-2xl bg-[#10121e] border border-white/10 p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex bg-black/40 border border-white/10 rounded-xl p-1 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => setTab('selected')}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      tab === 'selected' ? 'bg-emerald-600 text-white' : 'text-white/60 hover:text-white'
                    }`}
                  >
                    Signal Kept ({selectedIds.size})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('filtered')}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      tab === 'filtered' ? 'bg-amber-600 text-white' : 'text-white/60 hover:text-white'
                    }`}
                  >
                    Noise Filtered ({preview.totalConversations - selectedIds.size})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('all')}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      tab === 'all' ? 'bg-indigo-600 text-white' : 'text-white/60 hover:text-white'
                    }`}
                  >
                    All ({preview.totalConversations})
                  </button>
                </div>

                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter conversations..."
                  className="bg-black/40 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-white/35 w-full sm:w-64"
                />
              </div>

              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {filteredConversations.length === 0 ? (
                  <div className="py-10 text-center text-xs font-mono text-white/40">
                    No conversations match this filter.
                  </div>
                ) : (
                  filteredConversations.slice(0, 120).map((c: AnalyzedBootstrapConversation) => {
                    const checked = selectedIds.has(c.externalId);
                    const lobeColor = BRAIN_LOBES[c.lobe]?.color || '#38bdf8';
                    return (
                      <div
                        key={c.externalId}
                        onClick={() => toggleConversation(c.externalId)}
                        className={`p-4 rounded-xl border cursor-pointer transition-all space-y-2 ${
                          checked
                            ? 'bg-emerald-500/[0.06] border-emerald-500/30'
                            : 'bg-black/30 border-white/10 opacity-80 hover:opacity-100'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {}}
                              className="mt-1 accent-emerald-400"
                            />
                            <div>
                              <div className="text-sm font-semibold text-white">{c.title}</div>
                              <div className="flex items-center gap-2 flex-wrap mt-1 text-[10px] font-mono">
                                <span className="text-white/50">{c.eventDate}</span>
                                <span className="px-2 py-0.5 rounded-full bg-white/5 text-white/70">
                                  {c.era}
                                </span>
                                <span
                                  className="px-2 py-0.5 rounded-full border"
                                  style={{
                                    borderColor: `${lobeColor}55`,
                                    color: lobeColor,
                                    backgroundColor: `${lobeColor}18`,
                                  }}
                                >
                                  {c.domain}
                                </span>
                                {c.affect.emotion !== 'neutral' && (
                                  <span className="px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-200 border border-violet-500/30">
                                    {c.affect.isFlashbulb ? '⚡ Flashbulb · ' : ''}
                                    {c.affect.emotion}
                                  </span>
                                )}
                                {c.noiseCategory && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-200 border border-amber-500/30">
                                    Blocked: {NOISE_LABELS[c.noiseCategory] || c.noiseCategory}
                                  </span>
                                )}
                                {c.redactionCount > 0 && (
                                  <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-200">
                                    🔒 {c.redactionCount} redacted
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div
                            className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold shrink-0 ${
                              c.salienceScore >= 60
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : c.salienceScore >= threshold
                                  ? 'bg-cyan-500/20 text-cyan-200'
                                  : 'bg-white/5 text-white/45'
                            }`}
                          >
                            {c.salienceScore}
                          </div>
                        </div>

                        <p className="text-xs text-white/65 leading-relaxed pl-6">
                          {redactSecrets ? c.distilledMemory : c.distilledMemoryRaw}
                        </p>

                        {c.entities.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pl-6">
                            {c.entities.map((e, i) => (
                              <span
                                key={`${e.name}-${i}`}
                                className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] font-mono text-white/75"
                              >
                                {e.name} <span className="text-white/35">({e.type})</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {c.noiseReason && (
                          <div className="text-[11px] font-mono text-amber-300/80 pl-6">
                            Firewall note: {c.noiseReason}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </>
        )}
      </div>
      <Navigation />
    </main>
  );
}
