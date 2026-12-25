'use client';

import React, { useEffect, useRef, useState } from 'react';
import { GraphNode } from '@/lib/graph/renderer';
import type { AffectiveProfile, MemoryPerspective } from '@/lib/cognitive-memory';

interface NodeCardProps {
  node: GraphNode & {
    isTension?: boolean;
    tensionSeverity?: string;
    tensionHeadline?: string;
  };
  x: number;
  y: number;
  onClose?: () => void;
  onViewProfile?: (entityId: string) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  person: '#f472b6',
  place: '#34d399',
  restaurant: '#fbbf24',
  dish: '#fb923c',
  movie: '#c084fc',
  show: '#a855f7',
  book: '#38bdf8',
  event: '#facc15',
  period: '#e879f9',
  school: '#2dd4bf',
  org: '#60a5fa',
  item: '#94a3b8',
  other: '#64748b',
};

const EMOTION_BADGE_STYLES: Record<string, { icon: string; cls: string }> = {
  joy: { icon: '✨', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' },
  pride: { icon: '🏆', cls: 'bg-amber-500/15 text-amber-300 border-amber-400/30' },
  awe: { icon: '🌌', cls: 'bg-violet-500/15 text-violet-300 border-violet-400/30' },
  calm: { icon: '🌿', cls: 'bg-teal-500/15 text-teal-300 border-teal-400/30' },
  stress: { icon: '⚡', cls: 'bg-rose-500/15 text-rose-300 border-rose-400/30' },
  grief: { icon: '🌧', cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30' },
  longing: { icon: '⏳', cls: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/30' },
};

export default function NodeCard({ node, x, y, onClose, onViewProfile }: NodeCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [clampedPos, setClampedPos] = useState({ x, y });
  const [factLine, setFactLine] = useState<string | null>(null);
  const [recallCount, setRecallCount] = useState<number>(0);
  const [affect, setAffect] = useState<AffectiveProfile | null>(null);
  const [perspectives, setPerspectives] = useState<MemoryPerspective[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [isAddingPerspective, setIsAddingPerspective] = useState(false);
  const [reflectionText, setReflectionText] = useState('');
  const [savingReflection, setSavingReflection] = useState(false);

  useEffect(() => {
    setMounted(true);
    let isCancelled = false;

    setIsLoading(true);
    setIsAddingPerspective(false);
    setReflectionText('');

    // Fetch grounded fact + trigger Recall Long-Term Potentiation (?recall=1)
    fetch(`/api/graph/node/${node.id}?recall=1`)
      .then((res) => res.json())
      .then((data) => {
        if (!isCancelled) {
          setFactLine(data.factLine || data.entity?.summary || 'Recorded in knowledge graph');
          setRecallCount(Number(data.recallCount || 0));
          setAffect(data.affect || null);
          setPerspectives(Array.isArray(data.perspectives) ? data.perspectives : []);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setFactLine('Recorded in your memories');
          setIsLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [node.id]);

  useEffect(() => {
    if (cardRef.current) {
      const rect = cardRef.current.getBoundingClientRect();
      const margin = 16;
      let newX = x + 20;
      let newY = y + 20;

      if (newX + rect.width > window.innerWidth - margin) {
        newX = x - rect.width - 20;
      }
      if (newX < margin) newX = margin;

      if (newY + rect.height > window.innerHeight - margin) {
        newY = y - rect.height - 20;
      }
      if (newY < margin) newY = margin;

      setClampedPos({ x: newX, y: newY });
    }
  }, [x, y, node.id, isAddingPerspective, perspectives.length]);

  const handleSavePerspective = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = reflectionText.trim();
    if (!clean || savingReflection) return;
    setSavingReflection(true);
    try {
      const res = await fetch(`/api/graph/node/${node.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reconsolidate', text: clean }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.perspectives)) setPerspectives(data.perspectives);
        if (typeof data.recallCount === 'number') setRecallCount(data.recallCount);
        if (data.affect) setAffect(data.affect);
        setReflectionText('');
        setIsAddingPerspective(false);
      }
    } finally {
      setSavingReflection(false);
    }
  };

  const color = CATEGORY_COLORS[node.type] || CATEGORY_COLORS.other;
  const emotionMeta =
    affect && affect.emotion !== 'neutral' ? EMOTION_BADGE_STYLES[affect.emotion] : null;
  const latestPerspective = perspectives[0] || null;

  return (
    <div
      ref={cardRef}
      className={`fixed z-30 w-80 bg-[#070812]/90 backdrop-blur-2xl border border-white/15 rounded-2xl p-4 shadow-[0_16px_50px_rgba(0,0,0,0.85)] transition-all duration-200 ease-out overflow-hidden ${mounted ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 translate-y-2'}`}
      style={{
        left: clampedPos.x,
        top: clampedPos.y,
        transformOrigin: 'top left',
      }}
    >
      <div
        className="absolute top-0 left-0 right-0 h-[2px] opacity-75"
        style={{
          background: `linear-gradient(90deg, transparent, ${color}, transparent)`,
        }}
      />

      {onClose && (
        <button
          onClick={onClose}
          className="absolute top-3 right-3 w-6 h-6 rounded-full bg-white/5 hover:bg-white/10 text-white/50 hover:text-white transition-colors flex items-center justify-center text-sm"
          aria-label="Close fact card"
        >
          &times;
        </button>
      )}

      <div className="flex flex-wrap items-center gap-1.5 mb-2 pr-6">
        <span
          className="w-2 h-2 rounded-full"
          style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}` }}
        />
        <span className="text-[10px] font-mono font-semibold text-white/60 uppercase tracking-[0.18em]">
          {node.type}
        </span>

        {recallCount > 0 && (
          <span
            title="Recall Long-Term Potentiation: revisiting strengthens this synapse"
            className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/25 text-cyan-300"
          >
            ⚡ {recallCount}× recalled
          </span>
        )}

        {affect?.isFlashbulb ? (
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200">
            🔥 flashbulb
          </span>
        ) : emotionMeta ? (
          <span
            className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full border ${emotionMeta.cls}`}
          >
            {emotionMeta.icon} {affect?.emotion}
          </span>
        ) : null}
      </div>

      <h3 className="text-base font-sans font-bold text-white mb-2 leading-snug tracking-tight">
        {node.label}
      </h3>

      {node.isTension && (
        <div className="bg-rose-500/10 border border-rose-500/25 text-rose-300 rounded-xl p-2.5 mb-2.5 text-xs flex items-start gap-2 font-mono">
          <span className="text-rose-400">⚠️</span>
          <span className="leading-tight">Tension: {node.tensionHeadline || 'Requires attention'}</span>
        </div>
      )}

      <div className="bg-white/5 rounded-xl p-3 border border-white/5 mb-2.5">
        {isLoading ? (
          <div className="space-y-1.5 animate-pulse">
            <div className="h-3.5 bg-white/10 rounded w-3/4"></div>
            <div className="h-3.5 bg-white/10 rounded w-1/2"></div>
          </div>
        ) : (
          <p className="text-xs text-white/80 leading-relaxed font-sans font-normal">
            {factLine}
          </p>
        )}
      </div>

      {/* Latest Perspective Reconsolidation Layer */}
      {latestPerspective && !isAddingPerspective && (
        <div className="bg-violet-500/10 border border-violet-400/20 rounded-xl p-2.5 mb-2.5">
          <div className="text-[9px] font-mono uppercase tracking-wider text-violet-300/80 mb-1">
            Looking back ({new Date(latestPerspective.createdAt).toLocaleDateString()})
          </div>
          <p className="text-xs text-violet-100/90 italic leading-snug line-clamp-2">
            &ldquo;{latestPerspective.text}&rdquo;
          </p>
        </div>
      )}

      {/* Quick Inline Perspective Reconsolidation Input */}
      {isAddingPerspective ? (
        <form onSubmit={handleSavePerspective} className="mb-2.5 space-y-2">
          <textarea
            value={reflectionText}
            onChange={(e) => setReflectionText(e.target.value)}
            placeholder="How do you see this memory looking back today?"
            rows={2}
            className="w-full rounded-xl bg-black/50 border border-violet-400/35 px-2.5 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-violet-400"
            autoFocus
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setIsAddingPerspective(false)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-mono text-white/55 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingReflection || reflectionText.trim().length < 3}
              className="px-3 py-1 rounded-lg text-[11px] font-mono bg-violet-500/25 hover:bg-violet-500/35 border border-violet-400/40 text-violet-100 disabled:opacity-40"
            >
              {savingReflection ? 'Saving…' : 'Save Layer'}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setIsAddingPerspective(true)}
          className="w-full mb-2 text-[11px] font-mono py-1.5 rounded-xl bg-violet-500/10 hover:bg-violet-500/20 text-violet-200 border border-violet-400/25 transition-all"
        >
          + Add &ldquo;Looking Back&rdquo; Perspective
        </button>
      )}

      {onViewProfile && (
        <button
          onClick={() => onViewProfile(node.id)}
          className="w-full text-xs font-mono font-medium py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white/90 hover:text-white transition-all flex items-center justify-center gap-2 border border-white/10 shadow-sm"
        >
          <span>View Dossier</span>
          <span className="text-cyan-400">&rarr;</span>
        </button>
      )}
    </div>
  );
}
