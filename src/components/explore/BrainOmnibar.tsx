'use client';

import React, { useState, useEffect, useRef } from 'react';
import { BRAIN_LOBE_LIST, BrainLobeId, EntityCitation } from '@/lib/graph/neural-atlas';
import {
  askLocalBrain,
  getLocalEntitiesPayload,
  ingestMemoryLocally,
  isLocalFirstMode,
  resonateLocally,
} from '@/lib/local-runtime/local-brain-client';

interface BrainOmnibarProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectNode: (entityId: string) => void;
  onSelectLobe?: (lobe: BrainLobeId) => void;
  onFocusEntity?: (citation: EntityCitation) => void;
  onGraphUpdated?: (createdIds?: string[]) => void;
}

type IntentKind = 'url' | 'question' | 'memory';

function detectIntent(raw: string): IntentKind {
  const q = raw.trim();
  if (/^https?:\/\/\S+/i.test(q)) return 'url';
  if (
    q.endsWith('?') ||
    /^(what|who|where|when|why|how|summarise|summarize|tell me|show me|list|compare|should i|would i|do i)\b/i.test(q)
  ) {
    return 'question';
  }
  return 'memory';
}

export default function BrainOmnibar({
  isOpen,
  onClose,
  onSelectNode,
  onSelectLobe,
  onFocusEntity,
  onGraphUpdated,
}: BrainOmnibarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [resonance, setResonance] = useState<
    Array<{ id: string; date: string; excerpt: string; reason: string; kind: string }>
  >([]);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionResult, setActionResult] = useState<{
    kind: 'answer' | 'saved' | 'error';
    text: string;
    citations?: EntityCitation[];
  } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      setQuery('');
      setResults([]);
      setResonance([]);
      setActionResult(null);
      setActionBusy(false);
    }
  }, [isOpen]);

  useEffect(() => {
    const trimmedQ = query.trim();
    const detected = trimmedQ ? detectIntent(trimmedQ) : null;
    if (!trimmedQ || detected === 'url') {
      setResults([]);
      setResonance([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingSearch(true);
      try {
        if (isLocalFirstMode()) {
          const [ents, resMatches] = await Promise.all([
            getLocalEntitiesPayload('All', trimmedQ),
            detected === 'memory' && trimmedQ.length >= 16
              ? resonateLocally(trimmedQ, 2)
              : Promise.resolve([]),
          ]);
          setResults(ents.slice(0, 8));
          setResonance(resMatches);
          return;
        }
        const [entRes, resRes] = await Promise.all([
          fetch(`/api/entities?search=${encodeURIComponent(trimmedQ)}`),
          detected === 'memory' && trimmedQ.length >= 16
            ? fetch('/api/resonate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: trimmedQ, limit: 2 }),
              })
            : Promise.resolve(null),
        ]);
        if (entRes.ok) {
          const data = await entRes.json();
          setResults(data.entities || []);
        }
        if (resRes && resRes.ok) {
          const rData = await resRes.json();
          setResonance(Array.isArray(rData.matches) ? rData.matches : []);
        } else {
          setResonance([]);
        }
      } catch (err) {
        console.error('Omnibar search failed:', err);
      } finally {
        setLoadingSearch(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query]);

  if (!isOpen) return null;

  const trimmed = query.trim();
  const intent = trimmed ? detectIntent(trimmed) : null;
  const matchingLobes = trimmed
    ? BRAIN_LOBE_LIST.filter(
        (lobe) =>
          lobe.name.toLowerCase().includes(trimmed.toLowerCase()) ||
          lobe.subtitle.toLowerCase().includes(trimmed.toLowerCase()) ||
          lobe.domains.some((d) => d.toLowerCase().includes(trimmed.toLowerCase()))
      )
    : [];

  const handleExecuteIntent = async () => {
    if (!trimmed || actionBusy) return;
    setActionBusy(true);
    setActionResult(null);

    try {
      if (intent === 'url') {
        const res = await fetch('/api/clip', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Clip failed');

        onGraphUpdated?.(data.createdEntities || []);
        setActionResult({
          kind: 'saved',
          text: `Clipped "${data.title || trimmed}" into your brain.`,
        });
        setQuery('');
      } else if (intent === 'question') {
        if (isLocalFirstMode()) {
          const localAns = await askLocalBrain(trimmed, true);
          setActionResult({
            kind: 'answer',
            text: localAns.answer,
            citations: localAns.entityCitations,
          });
          return;
        }
        const res = await fetch('/api/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: trimmed, speak_as_me: true }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Ask failed');
        const text = data.content || data.answer || 'No answer returned.';
        setActionResult({
          kind: 'answer',
          text,
          citations: data.entityCitations || [],
        });
      } else {
        if (isLocalFirstMode()) {
          const saved = await ingestMemoryLocally(trimmed, { source: 'local_omnibar' });
          onGraphUpdated?.(saved.createdEntities.map((e) => e.id));
          setActionResult({
            kind: 'saved',
            text: `Saved offline to local brain (${saved.claimsCount} atomic claim${saved.claimsCount === 1 ? '' : 's'} extracted).`,
          });
          setQuery('');
          return;
        }
        // Direct Save Memory: /api/ingest (sync) -> /api/ingest/commit
        const ingestRes = await fetch('/api/ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: trimmed, source: 'omnibar' }),
        });
        const ingestData = await ingestRes.json();
        if (!ingestRes.ok) throw new Error(ingestData.error || 'Ingest failed');

        const ext = ingestData.extraction || {};
        const commitRes = await fetch('/api/ingest/commit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entry_id: ingestData.entry_id,
            entities: ext.entities || [],
            edges: ext.edges || [],
            facts: ext.facts || [],
            event_date: ext.event_date || null,
          }),
        });
        const commitData = await commitRes.json();
        if (!commitRes.ok) throw new Error(commitData.error || 'Commit failed');

        onGraphUpdated?.(commitData.createdEntities || []);
        setActionResult({
          kind: 'saved',
          text: `Saved memory and updated your 3D brain.`,
        });
        setQuery('');
      }
    } catch (err: any) {
      setActionResult({
        kind: 'error',
        text: err?.message || 'Action failed.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-20 bg-black/75 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#0e101c] border border-cyan-500/30 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Unified Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleExecuteIntent();
          }}
          className="flex items-center px-4 py-3.5 border-b border-white/10 gap-3"
        >
          <span className="text-cyan-400 text-base">✦</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask anything, save a thought, paste a URL, or jump to a node..."
            className="w-full bg-transparent text-white placeholder-white/40 outline-none text-sm sm:text-base"
          />
          {trimmed && (
            <button
              type="submit"
              disabled={actionBusy}
              className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-mono text-xs font-semibold shrink-0 transition-colors disabled:opacity-50"
            >
              {actionBusy
                ? 'Working...'
                : intent === 'url'
                  ? 'Clip URL'
                  : intent === 'question'
                    ? 'Ask'
                    : 'Save'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-white/40 hover:text-white px-2 py-1 rounded bg-white/5 font-mono shrink-0"
          >
            ESC
          </button>
        </form>

        {/* Smart Primary Action Hint */}
        {trimmed && !actionResult && (
          <div className="px-4 py-2 bg-cyan-500/5 border-b border-white/5 flex items-center justify-between text-xs font-mono">
            <span className="text-cyan-300">
              {intent === 'url'
                ? '🌐 Press Enter to clip this webpage into your brain'
                : intent === 'question'
                  ? '🧠 Press Enter to ask your brain'
                  : '✦ Press Enter to save this memory to your brain (or pick a node below)'}
            </span>
          </div>
        )}

        {/* Inline Action Result (Ask answer / Saved confirmation) */}
        {actionResult && (
          <div
            className={`p-4 border-b border-white/10 text-sm space-y-2.5 ${
              actionResult.kind === 'error'
                ? 'bg-rose-500/10 text-rose-200'
                : actionResult.kind === 'saved'
                  ? 'bg-emerald-500/10 text-emerald-200'
                  : 'bg-white/5 text-slate-100'
            }`}
          >
            <div className="whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
              {actionResult.text}
            </div>
            {actionResult.citations && actionResult.citations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {actionResult.citations.map((cit, idx) => (
                  <button
                    key={`${cit.id || cit.name}-${idx}`}
                    type="button"
                    onClick={() => {
                      onFocusEntity?.(cit);
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded-full bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-mono transition-colors"
                  >
                    ↗ {cit.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Matching Brain Lobes & Entities */}
        <div className="max-h-72 overflow-y-auto">
          {resonance.length > 0 && (
            <div className="p-2.5 border-b border-white/10 bg-cyan-500/[0.05] space-y-1.5">
              <div className="px-1.5 text-[10px] font-mono uppercase tracking-wider text-cyan-300">
                ⚡ Resonant Past Memories
              </div>
              {resonance.map((r) => (
                <div key={r.id} className="px-2 py-1.5 rounded-lg bg-black/30 border border-cyan-500/15 text-xs">
                  <div className="font-mono text-[10px] text-white/45">
                    [{r.date}] {r.reason}
                  </div>
                  <div className="text-white/80 line-clamp-2 mt-0.5">{r.excerpt}</div>
                </div>
              ))}
            </div>
          )}

          {matchingLobes.length > 0 && onSelectLobe && (
            <div className="p-2 border-b border-white/10">
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-white/40">
                Jump to Brain Region
              </div>
              {matchingLobes.map((lobe) => (
                <button
                  key={lobe.id}
                  onClick={() => {
                    onSelectLobe(lobe.id);
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-white/5 rounded-xl flex items-center justify-between transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: lobe.color }}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">{lobe.name}</div>
                      <div className="text-[11px] text-white/45 truncate">{lobe.subtitle}</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-white/10 text-white/60 shrink-0">
                    Lobe
                  </span>
                </button>
              ))}
            </div>
          )}

          {loadingSearch && (
            <div className="px-4 py-3 text-xs font-mono text-white/40">Searching nodes...</div>
          )}

          {!loadingSearch && results.length > 0 && (
            <div className="p-2 space-y-0.5">
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-white/40">
                Jump to Node
              </div>
              {results.slice(0, 8).map((item) => (
                <button
                  key={item.id}
                  onClick={() => onSelectNode(item.id)}
                  className="w-full text-left px-3 py-2 hover:bg-white/5 rounded-xl flex items-center justify-between transition-colors"
                >
                  <div className="min-w-0 pr-3">
                    <div className="text-sm font-medium text-white truncate">{item.name}</div>
                    {item.summary && (
                      <div className="text-xs text-white/45 truncate">{item.summary}</div>
                    )}
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-white/10 text-white/60 shrink-0">
                    {item.type}
                  </span>
                </button>
              ))}
            </div>
          )}

          {!trimmed && !actionResult && (
            <div className="p-4 text-xs text-white/45 font-mono space-y-1.5">
              <div>Examples:</div>
              <div className="text-white/65">• &quot;What did I do in Ooty?&quot; → Ask your brain</div>
              <div className="text-white/65">• &quot;Had coffee with Rahul at Toit&quot; → Save memory</div>
              <div className="text-white/65">• &quot;https://example.com/article&quot; → Clip webpage</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
