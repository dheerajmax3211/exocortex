'use client';

import { sayError } from '@/lib/say-error';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import ToolPage from '@/components/calm/ToolPage';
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
  code_debug: 'about code',
  generic_utility: 'a general question',
  too_brief: 'too short',
  duplicate: 'already here',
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
      if (!res.ok) throw new Error(sayError(body.error, 'This file could not be read. Choose the export from ChatGPT or Claude.'));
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
      if (!res.ok) throw new Error(sayError(body.error, 'The made-up chats could not be opened. Try again.'));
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
        if (!res.ok) throw new Error(sayError(body.error, 'They were not kept. Try again.'));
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
    <ToolPage
      wide
      title="ChatGPT or Claude chats"
      about="You have probably told an AI a lot about your life. Bring those chats here, and Exocortex picks out the personal memories, with their dates. You check each one before it is kept."
    >
      <div className="space-y-8">
        <section>
          {/* Dropzone + Sample */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
            <label className="md:col-span-2 flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-dashed border-accent/35 hover:border-accent/70 bg-paper hover:bg-accent/[0.05] transition-all cursor-pointer text-center">
              <input
                type="file"
                accept=".zip,.json,application/zip,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="text-base font-medium text-ink">
                {loading
                  ? 'Reading your chats'
                  : fileName
                    ? `${fileName}. Choose another file`
                    : 'Choose your export file'}
              </div>
              <div className="text-sm text-soft mt-1.5">
                In ChatGPT, open Settings, then Data controls, then Export data. You get a .zip file by email. A Claude export works too.
              </div>
            </label>

            <div className="flex flex-col justify-between p-4 rounded-2xl bg-field border border-ink/20 space-y-3">
              <div>
                <div className="text-sm font-semibold text-ink">Want to see it first?</div>
                <div className="text-sm text-soft mt-1">
                  Try it with ten made-up chats.
                </div>
              </div>
              <button
                type="button"
                onClick={handleLoadSample}
                disabled={loading}
                className="w-full py-2 px-3 rounded-xl bg-ink/10 hover:bg-ink/15 border border-ink/20 text-sm text-accent transition-colors"
              >
                Try made-up chats
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="p-4 rounded-2xl bg-bad/10 border border-bad/30 text-sm text-bad">
            {error}
          </div>
        )}

        {/* Post-commit ignition celebration */}
        {commitResult && (
          <section className="space-y-4 pt-4">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <div className="text-sm text-good">
                  Done
                </div>
                <h2 className="font-serif text-3xl">
                  {commitResult.committedEntries} memories are kept
                </h2>
                <p className="text-sm text-ink mt-1">
                  {commitResult.createdEntities} new people, places and things. {commitResult.skippedDuplicates} were already here.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Link
                  href={
                    commitResult.ignitedNodeIds[0]
                      ? `/?focus=${encodeURIComponent(commitResult.ignitedNodeIds[0])}`
                      : '/'
                  }
                  className="px-4 py-2.5 rounded-xl bg-accent hover:bg-accent text-paper font-bold text-sm"
                >
                  See them on the map
                </Link>
                <Link
                  href="/neocortex"
                  className="px-4 py-2.5 rounded-xl bg-accent hover:bg-accent text-paper font-semibold text-sm"
                >
                  Train an AI on them
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Salience Firewall Dashboard */}
        {preview && (
          <>
            <section className="space-y-5 pt-4">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-serif text-3xl">
                      What was found
                    </h2>
                    {isSample && (
                      <span className="px-2 py-0.5 rounded-lg bg-warn/15 border border-warn/30 text-sm text-warn">
                        Made-up chats
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-soft mt-1">
                    {preview.dateRange.earliest && preview.dateRange.latest
                      ? `From ${preview.dateRange.earliest} to ${preview.dateRange.latest}. Only what you wrote is used, never what the AI said.`
                      : 'Check each memory before you keep it.'}
                  </p>
                </div>

                {/* Threshold Slider */}
                <div className="min-w-[230px] p-3 rounded-xl bg-field border border-ink/20">
                  <div className="flex justify-between text-sm text-soft mb-1">
                    <span>How personal it must be</span>
                    <span className="text-accent">{threshold}</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={75}
                    step={1}
                    value={threshold}
                    onChange={(e) => handleThresholdChange(Number(e.target.value))}
                    className="w-full accent-accent"
                  />
                  <div className="flex justify-between text-sm text-soft">
                    <span>More chats</span>
                    <span>Only personal</span>
                  </div>
                </div>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-field border border-ink/20">
                  <div className="text-sm text-soft">Chats read</div>
                  <div className="text-2xl font-bold text-ink mt-1">
                    {preview.totalConversations}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-good/[0.08] border border-good/25">
                  <div className="text-sm text-good">
                    Memories chosen
                  </div>
                  <div className="text-2xl font-bold text-good mt-1">
                    {selectedIds.size}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-field border border-ink/20">
                  <div className="text-sm text-soft">
                    Left out
                  </div>
                  <div className="text-2xl font-bold text-warn mt-1">
                    {preview.totalConversations - selectedIds.size}
                  </div>
                  <div className="text-sm text-soft mt-0.5">
                    {preview.noiseBreakdown.code_debug} about code, {preview.noiseBreakdown.generic_utility} general questions
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-field border border-ink/20">
                  <div className="text-sm text-soft">
                    Private details hidden
                  </div>
                  <div className="text-2xl font-bold text-accent mt-1">
                    {preview.totalRedactions}
                  </div>
                  <div className="text-sm text-soft mt-0.5">
                    passwords, emails and phone numbers
                  </div>
                </div>
              </div>

              {/* Era Timeline & 5-Lobe Ignition */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-field border border-ink/20 space-y-2.5">
                  <div className="text-sm text-soft">
                    When they happened
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {preview.eraHistogram.map((row) => (
                      <div key={row.era} className="flex items-center gap-2 text-sm">
                        <span className="w-16 text-soft shrink-0">{row.era}</span>
                        <div className="flex-1 h-2.5 rounded-full bg-ink/5 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-accent to-accent rounded-full"
                            style={{
                              width: `${Math.max(6, Math.round((row.total / maxEraTotal) * 100))}%`,
                            }}
                          />
                        </div>
                        <span className="w-14 text-right text-accent shrink-0">
                          {row.recommended}/{row.total}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-field border border-ink/20 space-y-2.5">
                  <div className="text-sm text-soft">
                    What they are about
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
                        <div key={lobeId} className="flex items-center gap-2.5 text-sm">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="w-36 truncate text-ink">{meta.name}</span>
                          <div className="flex-1 h-2 rounded-full bg-ink/5 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${pct}%`, backgroundColor: meta.color }}
                            />
                          </div>
                          <span className="w-8 text-right text-soft">{count}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Action Commit Bar */}
              <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t border-ink/20">
                <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={redactSecrets}
                    onChange={(e) => setRedactSecrets(e.target.checked)}
                    className="accent-accent"
                  />
                  <span>Hide passwords, emails and phone numbers</span>
                </label>

                <button
                  type="button"
                  onClick={handleCommitSelected}
                  disabled={committing || selectedIds.size === 0}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-accent to-accent hover:from-accent hover:to-accent text-paper font-semibold text-sm disabled:opacity-40 transition-all"
                >
                  {committing
                    ? commitProgress || 'Keeping them'
                    : `Keep ${selectedIds.size} memories`}
                </button>
              </div>
            </section>

            {/* Review Queue */}
            <section className="space-y-4 pt-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex bg-field border border-ink/20 rounded-xl p-1 text-sm">
                  <button
                    type="button"
                    onClick={() => setTab('selected')}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      tab === 'selected' ? 'bg-good text-paper' : 'text-soft hover:text-ink'
                    }`}
                  >
                    Chosen ({selectedIds.size})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('filtered')}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      tab === 'filtered' ? 'bg-warn text-paper' : 'text-soft hover:text-ink'
                    }`}
                  >
                    Left out ({preview.totalConversations - selectedIds.size})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('all')}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      tab === 'all' ? 'bg-accent text-paper' : 'text-soft hover:text-ink'
                    }`}
                  >
                    All ({preview.totalConversations})
                  </button>
                </div>

                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find a chat"
                  className="bg-field border border-ink/20 rounded-xl px-3.5 py-2 text-sm text-ink placeholder:text-soft w-full sm:w-64"
                />
              </div>

              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {filteredConversations.length === 0 ? (
                  <div className="py-10 text-center text-sm text-soft">
                    No chat matches that.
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
                            ? 'bg-good/[0.06] border-good/30'
                            : 'bg-field border-ink/20 opacity-80 hover:opacity-100'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {}}
                              className="mt-1 accent-good"
                            />
                            <div>
                              <div className="text-base font-semibold text-ink">{c.title}</div>
                              <div className="flex items-center gap-2 flex-wrap mt-1 text-sm">
                                <span className="text-soft">{c.eventDate}</span>
                                <span className="px-2 py-0.5 rounded-lg bg-ink/5 text-ink">
                                  {c.era}
                                </span>
                                <span
                                  className="px-2 py-0.5 rounded-lg border"
                                  style={{
                                    borderColor: `${lobeColor}55`,
                                    color: lobeColor,
                                    backgroundColor: `${lobeColor}18`,
                                  }}
                                >
                                  {c.domain}
                                </span>
                                {c.affect.emotion !== 'neutral' && (
                                  <span className="px-2 py-0.5 rounded-lg bg-accent/15 text-accent border border-accent/30">
                                    {c.affect.isFlashbulb ? 'Vivid, ' : ''}
                                    {c.affect.emotion}
                                  </span>
                                )}
                                {c.noiseCategory && (
                                  <span className="px-2 py-0.5 rounded-lg bg-warn/15 text-warn border border-warn/30">
                                    Left out: {NOISE_LABELS[c.noiseCategory] || c.noiseCategory}
                                  </span>
                                )}
                                {c.redactionCount > 0 && (
                                  <span className="px-2 py-0.5 rounded-lg bg-bad/15 text-bad">
                                    {c.redactionCount} private details hidden
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div
                            className={`px-2.5 py-1 rounded-lg text-sm font-bold shrink-0 ${
                              c.salienceScore >= 60
                                ? 'bg-good/20 text-good'
                                : c.salienceScore >= threshold
                                  ? 'bg-accent/20 text-accent'
                                  : 'bg-ink/5 text-soft'
                            }`}
                          >
                            {c.salienceScore}
                          </div>
                        </div>

                        <p className="text-sm text-soft leading-relaxed pl-6">
                          {redactSecrets ? c.distilledMemory : c.distilledMemoryRaw}
                        </p>

                        {c.entities.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pl-6">
                            {c.entities.map((e, i) => (
                              <span
                                key={`${e.name}-${i}`}
                                className="px-2 py-0.5 rounded-md bg-ink/5 border border-ink/20 text-sm text-ink"
                              >
                                {e.name} <span className="text-soft">({e.type})</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {c.noiseReason && (
                          <div className="text-sm text-warn pl-6">
                            {c.noiseReason}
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
    </ToolPage>
  );
}
