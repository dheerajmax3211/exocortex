'use client';

import React from 'react';
import { playNodeTone } from '@/lib/audio/soundscapes';
import { type BrainLobeId, BRAIN_LOBE_LIST } from '@/lib/graph/neural-atlas';

export type NeuralLens =
  | 'all'
  | 'tensions'
  | 'energizing'
  | 'flashbulb'
  | 'social'
  | 'culinary'
  | 'hubs'
  | 'media';

interface NeuralLensBarProps {
  activeLens: NeuralLens;
  onSelectLens: (lens: NeuralLens) => void;
  tensionCount?: number;
  focusedLobe?: BrainLobeId | null;
  onSelectLobe?: (lobe: BrainLobeId | null) => void;
}

const LENSES: { id: NeuralLens; label: string; icon: string; countBadge?: boolean }[] = [
  { id: 'all', label: 'Cosmos', icon: '🌐' },
  { id: 'energizing', label: 'Joy & Flow', icon: '✨' },
  { id: 'flashbulb', label: 'Flashbulb', icon: '🔥' },
  { id: 'tensions', label: 'Tensions', icon: '⚡', countBadge: true },
  { id: 'social', label: 'Social', icon: '👥' },
  { id: 'culinary', label: 'Culinary', icon: '🍽️' },
  { id: 'hubs', label: 'Pillars', icon: '🏛️' },
  { id: 'media', label: 'Media', icon: '🎬' },
];

export default function NeuralLensBar({
  activeLens,
  onSelectLens,
  tensionCount = 0,
  focusedLobe = null,
  onSelectLobe,
}: NeuralLensBarProps) {
  const handleSelect = (lens: NeuralLens) => {
    onSelectLens(lens);
    playNodeTone(lens === 'tensions' ? 'tension' : 'person', lens === 'tensions');
  };

  const handleSelectLobe = (lobe: BrainLobeId | null) => {
    const next = lobe !== null && focusedLobe === lobe ? null : lobe;
    onSelectLobe?.(next);
    playNodeTone(next === 'limbic' ? 'person' : 'place', false);
  };

  return (
    <div className="fixed top-16 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex flex-col items-center gap-1.5 max-w-[94vw]">
      <div className="bg-black/45 hover:bg-black/60 backdrop-blur-2xl border border-white/10 rounded-full px-1.5 py-1 flex items-center gap-1 shadow-[0_8px_32px_rgba(0,0,0,0.5)] transition-all">
        {LENSES.map(lens => {
          const isActive = activeLens === lens.id;
          return (
            <button
              key={lens.id}
              onClick={() => handleSelect(lens.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-mono tracking-wider transition-all flex items-center gap-1.5 ${
                isActive
                  ? lens.id === 'tensions'
                    ? 'bg-rose-500/25 text-rose-300 border border-rose-500/40 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
                    : lens.id === 'flashbulb'
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/45 shadow-[0_0_12px_rgba(251,191,36,0.3)]'
                      : lens.id === 'energizing'
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 shadow-[0_0_12px_rgba(52,211,153,0.28)]'
                        : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-[0_0_12px_rgba(6,182,212,0.25)]'
                  : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <span>{lens.icon}</span>
              <span className="hidden sm:inline font-medium">{lens.label}</span>
              {lens.countBadge && tensionCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {tensionCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Interactive Anatomical Brain Region Focus Bar */}
      <div
        className="bg-black/40 hover:bg-black/55 backdrop-blur-xl border border-white/10 rounded-full px-2 py-0.5 flex items-center gap-1 shadow-[0_6px_24px_rgba(0,0,0,0.45)] transition-all overflow-x-auto max-w-full"
        role="group"
        aria-label="Brain region focus"
      >
        <button
          type="button"
          onClick={() => handleSelectLobe(null)}
          aria-pressed={!focusedLobe}
          title="Show entire brain"
          className={`px-2 py-0.5 rounded-full text-[10px] font-mono tracking-wider transition-all whitespace-nowrap border ${
            !focusedLobe
              ? 'bg-white/15 text-white border-white/25'
              : 'text-white/55 hover:text-white hover:bg-white/5 border-transparent'
          }`}
        >
          All Lobes
        </button>

        {BRAIN_LOBE_LIST.map(lobe => {
          const isFocused = focusedLobe === lobe.id;
          const shortName = lobe.name.replace(' Lobe', '').replace(' Core', '');
          return (
            <button
              key={lobe.id}
              type="button"
              onClick={() => handleSelectLobe(lobe.id)}
              aria-pressed={isFocused}
              title={`${lobe.name}: ${lobe.subtitle}`}
              style={
                isFocused
                  ? {
                      borderColor: `${lobe.color}88`,
                      backgroundColor: `${lobe.color}24`,
                      color: '#ffffff',
                      boxShadow: `0 0 12px ${lobe.color}40`,
                    }
                  : undefined
              }
              className={`px-2 py-0.5 rounded-full text-[10px] font-mono tracking-wider transition-all flex items-center gap-1.5 whitespace-nowrap border ${
                isFocused
                  ? 'font-semibold'
                  : 'text-white/55 hover:text-white hover:bg-white/5 border-transparent'
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{
                  backgroundColor: lobe.color,
                  boxShadow: isFocused ? `0 0 6px ${lobe.color}` : undefined,
                }}
              />
              <span>{shortName}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
