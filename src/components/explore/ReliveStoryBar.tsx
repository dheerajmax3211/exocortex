'use client';

import React, { useEffect, useState } from 'react';
import { BRAIN_LOBES } from '@/lib/graph/neural-atlas';
import { markTtsUnreliable, subscribeTtsVerified } from '@/lib/voice-support';
import type { LobeNodeItem } from './LobeTelemetryCard';

interface ReliveStoryBarProps {
  isOpen: boolean;
  nodes: LobeNodeItem[];
  currentIndex: number;
  isPaused: boolean;
  onTogglePause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onExit: () => void;
}

export default function ReliveStoryBar({
  isOpen,
  nodes,
  currentIndex,
  isPaused,
  onTogglePause,
  onPrev,
  onNext,
  onExit,
}: ReliveStoryBarProps) {
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [ttsVerified, setTtsVerified] = useState(false);

  const current = nodes[currentIndex];

  useEffect(() => {
    return subscribeTtsVerified((verified) => {
      setTtsVerified(verified);
      if (!verified) {
        setVoiceEnabled(false);
      }
    });
  }, []);

  useEffect(() => {
    if (!isOpen || !voiceEnabled || !ttsVerified || !current || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const narration = current.summary
      ? `${current.name}. ${current.summary}`
      : `${current.name}, ${current.type}.`;
    const utter = new SpeechSynthesisUtterance(narration);
    utter.rate = 1.02;
    utter.onerror = () => {
      markTtsUnreliable();
      setVoiceEnabled(false);
    };
    window.speechSynthesis.speak(utter);

    return () => {
      window.speechSynthesis.cancel();
    };
  }, [isOpen, voiceEnabled, ttsVerified, current]);

  useEffect(() => {
    if (!isOpen && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [isOpen]);

  if (!isOpen || !current) return null;

  const lobe = current.brainLobe ? BRAIN_LOBES[current.brainLobe] : null;
  const rawDate = current.startDate || current.createdAt;
  const dateLabel = rawDate
    ? new Date(rawDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'Memory';

  return (
    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-xl pointer-events-auto animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-field border border-accent/35 rounded-2xl p-4 text-ink">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-lg bg-accent/20 border border-accent/40 text-accent text-xs shrink-0">
              Relive {currentIndex + 1}/{nodes.length}
            </span>
            <span className="text-xs text-soft truncate">{dateLabel}</span>
            {lobe && (
              <span
                className="hidden sm:inline-block text-xs px-2 py-0.5 rounded-lg border shrink-0"
                style={{
                  color: lobe.color,
                  borderColor: `${lobe.color}45`,
                  backgroundColor: `${lobe.color}15`,
                }}
              >
                {lobe.name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {ttsVerified && (
              <button
                onClick={() => setVoiceEnabled((v) => !v)}
                className={`px-2 py-1 rounded-lg text-xs border transition-colors ${
                  voiceEnabled
                    ? 'bg-accent/25 border-accent/50 text-accent'
                    : 'bg-ink/5 border-ink/20 text-soft hover:text-ink'
                }`}
                title="Read aloud"
              >
                {voiceEnabled ? 'Stop reading aloud' : 'Read aloud'}
              </button>
            )}
            <button
              onClick={onExit}
              className="px-2 py-1 rounded-lg text-xs bg-ink/5 hover:bg-ink/15 border border-ink/20 text-ink hover:text-ink"
            >
              Exit
            </button>
          </div>
        </div>

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-serif text-ink truncate">{current.name}</h3>
              <span className="text-xs px-1.5 py-0.5 rounded bg-ink/10 text-soft shrink-0">
                {current.type}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-ink mt-1 line-clamp-2 leading-relaxed">
              {current.tensionHeadline
                ? `${current.tensionHeadline}`
                : current.summary || 'Nothing more is written about this.'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 pt-1">
            <button
              onClick={onPrev}
              className="w-8 h-8 rounded-full bg-ink/10 hover:bg-ink/20 flex items-center justify-center text-ink"
              title="Previous memory"
            >
              ←
            </button>
            <button
              onClick={onTogglePause}
              className="w-9 h-9 rounded-full bg-accent text-paper font-bold flex items-center justify-center"
              title={isPaused ? 'Resume story tour' : 'Pause story tour'}
            >
              {isPaused ? '▶' : '⏸'}
            </button>
            <button
              onClick={onNext}
              className="w-8 h-8 rounded-full bg-ink/10 hover:bg-ink/20 flex items-center justify-center text-ink"
              title="Next memory"
            >
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
