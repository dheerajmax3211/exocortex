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

const LENSES: { id: NeuralLens; label: string; countBadge?: boolean }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'energizing', label: 'Happy times' },
  { id: 'flashbulb', label: 'Vivid' },
  { id: 'tensions', label: 'Pulling two ways', countBadge: true },
  { id: 'social', label: 'Social' },
  { id: 'culinary', label: 'Food' },
  { id: 'hubs', label: 'Big parts of life' },
  { id: 'media', label: 'Films and books' },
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
      <div className="bg-paper/45 hover:bg-paper/60 border border-ink/20 rounded-lg px-1.5 py-1 flex items-center gap-1 transition-all">
        {LENSES.map(lens => {
          const isActive = activeLens === lens.id;
          return (
            <button
              key={lens.id}
              onClick={() => handleSelect(lens.id)}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all flex items-center gap-1.5 ${
                isActive
                  ? lens.id === 'tensions'
                    ? 'bg-bad/25 text-bad border border-bad/40 '
                    : lens.id === 'flashbulb'
                      ? 'bg-warn/25 text-warn border border-warn/45 '
                      : lens.id === 'energizing'
                        ? 'bg-good/20 text-good border border-good/40 '
                        : 'bg-accent/20 text-accent border border-accent/40 '
                  : 'text-soft hover:text-ink hover:bg-ink/5 border border-transparent'
              }`}
            >
              <span className="hidden sm:inline font-medium">{lens.label}</span>
              {lens.countBadge && tensionCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-bad text-paper text-xs font-bold flex items-center justify-center">
                  {tensionCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Interactive Anatomical Brain Region Focus Bar */}
      <div
        className="bg-paper/40 hover:bg-paper/55 border border-ink/20 rounded-lg px-2 py-0.5 flex items-center gap-1 transition-all overflow-x-auto max-w-full"
        role="group"
        aria-label="Part of the map"
      >
        <button
          type="button"
          onClick={() => handleSelectLobe(null)}
          aria-pressed={!focusedLobe}
          title="Show everything"
          className={`px-2 py-0.5 rounded-lg text-xs transition-all whitespace-nowrap border ${
            !focusedLobe
              ? 'bg-ink/15 text-ink border-ink/20'
              : 'text-soft hover:text-ink hover:bg-ink/5 border-transparent'
          }`}
        >
          Everything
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
              className={`px-2 py-0.5 rounded-lg text-xs transition-all flex items-center gap-1.5 whitespace-nowrap border ${
                isFocused
                  ? 'font-semibold'
                  : 'text-soft hover:text-ink hover:bg-ink/5 border-transparent'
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
