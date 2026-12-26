'use client';

import React from 'react';
import { playScrubTone } from '@/lib/audio/soundscapes';

interface TemporalScrubberProps {
  minTimestamp: number; // ms
  maxTimestamp: number; // ms
  currentTimestamp: number; // ms
  onChange: (timestamp: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  activeCount: number;
  totalCount: number;
  isReliving?: boolean;
  onToggleRelive?: () => void;
}

export default function TemporalScrubber({
  minTimestamp,
  maxTimestamp,
  currentTimestamp,
  onChange,
  isPlaying,
  onTogglePlay,
  activeCount,
  totalCount,
  isReliving = false,
  onToggleRelive
}: TemporalScrubberProps) {
  // Format timestamp into human-readable month/year
  const formatDate = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).toUpperCase();
  };

  const progress = maxTimestamp > minTimestamp 
    ? Math.max(0, Math.min(1, (currentTimestamp - minTimestamp) / (maxTimestamp - minTimestamp))) 
    : 1;

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    const newTs = minTimestamp + val * (maxTimestamp - minTimestamp);
    onChange(newTs);
    playScrubTone(val);
  };

  return (
    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex flex-col items-center">
      {/* Compact / Expanded Glass Visor */}
      <div className="bg-paper/60 hover:bg-paper/75 border border-ink/20 rounded-lg px-4 py-2 text-ink flex items-center gap-3 transition-all duration-300">
        {/* Play/Pause Auto-Evolution Button */}
        <button
          onClick={onTogglePlay}
          className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
            isPlaying 
              ? 'bg-accent text-paper ' 
              : 'bg-ink/10 hover:bg-ink/20 text-ink'
          }`}
          title={isPlaying ? 'Pause' : 'Play through the years'}
        >
          {isPlaying ? (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
          )}
        </button>

        {/* Current Date Badge */}
        <div className="flex items-center gap-2 min-w-[130px]">
          <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
          <span className="text-xs font-semibold text-accent">
            {formatDate(currentTimestamp)}
          </span>
          <span className="text-xs text-soft">
            ({activeCount}/{totalCount})
          </span>
        </div>

        {/* Interactive Scrub Track */}
        <div className="w-36 sm:w-56 md:w-72 flex items-center gap-2">
          <input
            type="range"
            min="0"
            max="1"
            step="0.005"
            value={progress}
            onChange={handleSliderChange}
            className="w-full h-1.5 bg-ink/15 rounded-lg appearance-none cursor-pointer accent-accent focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>

        {/* Reset to Today button */}
        <button
          onClick={() => onChange(maxTimestamp)}
          disabled={progress >= 0.99}
          className={`px-2.5 py-1 rounded-lg text-xs transition-all ${
            progress >= 0.99
              ? 'text-soft cursor-default'
              : 'bg-ink/10 hover:bg-ink/20 text-ink hover:text-ink'
          }`}
          title="Go to today"
        >
          NOW
        </button>

        {/* Relive Story Mode button */}
        {onToggleRelive && (
          <button
            onClick={onToggleRelive}
            className={`px-3 py-1 rounded-lg text-xs transition-all flex items-center gap-1 border ${
              isReliving
                ? 'bg-accent text-paper border-accent font-bold '
                : 'bg-accent/15 hover:bg-accent/25 text-accent border-accent/35'
            }`}
            title="Relive this time"
          >
            <span></span>
            <span className="hidden sm:inline">{isReliving ? 'RELIVING' : 'RELIVE'}</span>
          </button>
        )}
      </div>

      <div className="text-xs text-soft mt-1">
        Your years
      </div>
    </div>
  );
}
