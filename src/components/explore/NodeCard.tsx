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

const EMOTION_BADGE_STYLES: Record<string, { cls: string }> = {
  joy: { cls: 'bg-good/15 text-good border-good/30' },
  pride: { cls: 'bg-warn/15 text-warn border-warn/30' },
  awe: { cls: 'bg-accent/15 text-accent border-accent/30' },
  calm: { cls: 'bg-accent/15 text-accent border-accent/30' },
  stress: { cls: 'bg-bad/15 text-bad border-bad/30' },
  grief: { cls: 'bg-accent/15 text-accent border-accent/30' },
  longing: { cls: 'bg-accent/15 text-accent border-accent/30' },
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
      className={`fixed z-30 w-80 bg-field border border-ink/20 rounded-2xl p-4 transition-all duration-200 ease-out overflow-hidden ${mounted ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 translate-y-2'}`}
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
          className="absolute top-3 right-3 w-6 h-6 rounded-full bg-ink/5 hover:bg-ink/10 text-soft hover:text-ink transition-colors flex items-center justify-center text-sm"
          aria-label="Close"
        >
          &times;
        </button>
      )}

      <div className="flex flex-wrap items-center gap-1.5 mb-2 pr-6">
        <span
          className="w-2 h-2 rounded-full"
          style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}` }}
        />
        <span className="text-xs font-semibold text-soft">
          {node.type}
        </span>

        {recallCount > 0 && (
          <span
            title="Mark that you remembered this"
            className="text-xs px-1.5 py-0.5 rounded-lg bg-accent/15 border border-accent/25 text-accent"
          >
            {recallCount}× recalled
          </span>
        )}

        {affect?.isFlashbulb ? (
          <span className="text-xs px-1.5 py-0.5 rounded-lg bg-warn/20 border border-warn/40 text-warn">
            vivid
          </span>
        ) : emotionMeta ? (
          <span
            className={`text-xs px-1.5 py-0.5 rounded-lg border ${emotionMeta.cls}`}
          >
            {affect?.emotion}
          </span>
        ) : null}
      </div>

      <h3 className="text-base font-bold text-ink mb-2">
        {node.label}
      </h3>

      {node.isTension && (
        <div className="bg-bad/10 border border-bad/25 text-bad rounded-xl p-2.5 mb-2.5 text-xs flex items-start gap-2">
          <span className="text-bad">️</span>
          <span className="leading-tight">Tension: {node.tensionHeadline || 'Requires attention'}</span>
        </div>
      )}

      <div className="bg-ink/5 rounded-xl p-3 border border-ink/20 mb-2.5">
        {isLoading ? (
          <div className="space-y-1.5 animate-pulse">
            <div className="h-3.5 bg-ink/10 rounded w-3/4"></div>
            <div className="h-3.5 bg-ink/10 rounded w-1/2"></div>
          </div>
        ) : (
          <p className="text-xs text-ink leading-relaxed font-normal">
            {factLine}
          </p>
        )}
      </div>

      {/* Latest Perspective Reconsolidation Layer */}
      {latestPerspective && !isAddingPerspective && (
        <div className="bg-accent/10 border border-accent/20 rounded-xl p-2.5 mb-2.5">
          <div className="text-xs text-accent mb-1">
            Looking back ({new Date(latestPerspective.createdAt).toLocaleDateString()})
          </div>
          <p className="text-xs text-accent italic line-clamp-2">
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
            className="w-full rounded-xl bg-paper/50 border border-accent/35 px-2.5 py-2 text-xs text-ink placeholder:text-soft focus:outline-none focus:border-accent"
            autoFocus
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setIsAddingPerspective(false)}
              className="px-2.5 py-1 rounded-lg text-xs text-soft hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingReflection || reflectionText.trim().length < 3}
              className="px-3 py-1 rounded-lg text-xs bg-accent/25 hover:bg-accent/35 border border-accent/40 text-accent disabled:opacity-40"
            >
              {savingReflection ? 'Saving…' : 'Save Layer'}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setIsAddingPerspective(true)}
          className="w-full mb-2 text-xs py-1.5 rounded-xl bg-accent/10 hover:bg-accent/20 text-accent border border-accent/25 transition-all"
        >
          Look back at this
        </button>
      )}

      {onViewProfile && (
        <button
          onClick={() => onViewProfile(node.id)}
          className="w-full text-xs font-medium py-2 rounded-xl bg-ink/10 hover:bg-ink/15 text-ink hover:text-ink transition-all flex items-center justify-center gap-2 border border-ink/20"
        >
          <span>See everything</span>
          <span className="text-accent"></span>
        </button>
      )}
    </div>
  );
}
