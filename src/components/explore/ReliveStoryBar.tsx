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
      <div className="bg-[#080a14]/90 backdrop-blur-2xl border border-cyan-500/35 rounded-2xl p-4 text-white shadow-[0_16px_60px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 font-mono text-[10px] tracking-wider uppercase shrink-0">
              ✦ Relive {currentIndex + 1}/{nodes.length}
            </span>
            <span className="font-mono text-[11px] text-white/50 truncate">{dateLabel}</span>
            {lobe && (
              <span
                className="hidden sm:inline-block font-mono text-[10px] px-2 py-0.5 rounded-full border shrink-0"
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
                className={`px-2 py-1 rounded-lg text-[10px] font-mono border transition-colors ${
                  voiceEnabled
                    ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/5 border-white/10 text-white/50 hover:text-white'
                }`}
                title="Toggle voice narration"
              >
                {voiceEnabled ? '🔊 Voice On' : '🔇 Voice'}
              </button>
            )}
            <button
              onClick={onExit}
              className="px-2 py-1 rounded-lg text-[10px] font-mono bg-white/5 hover:bg-white/15 border border-white/10 text-white/70 hover:text-white"
            >
              Exit
            </button>
          </div>
        </div>

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-serif font-bold text-white truncate">{current.name}</h3>
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/10 text-white/60 shrink-0">
                {current.type}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-white/75 mt-1 line-clamp-2 leading-relaxed">
              {current.tensionHeadline
                ? `⚡ ${current.tensionHeadline}`
                : current.summary || 'Memory node anchored in your neural atlas.'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 pt-1">
            <button
              onClick={onPrev}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/85"
              title="Previous memory"
            >
              ←
            </button>
            <button
              onClick={onTogglePause}
              className="w-9 h-9 rounded-full bg-cyan-500 text-black font-bold flex items-center justify-center shadow-[0_0_16px_rgba(6,182,212,0.5)]"
              title={isPaused ? 'Resume story tour' : 'Pause story tour'}
            >
              {isPaused ? '▶' : '⏸'}
            </button>
            <button
              onClick={onNext}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/85"
              title="Next memory"
            >
              →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
