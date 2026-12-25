'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { playSuccessChime } from '@/lib/audio/soundscapes';

interface OnboardingBannerProps {
  onSeedSuccess: (stats?: { nodeCount: number; edgeCount: number }) => void;
  onAddMemory: () => void;
  onDismiss?: () => void;
}

export default function OnboardingBanner({
  onSeedSuccess,
  onAddMemory,
  onDismiss,
}: OnboardingBannerProps) {
  const [isSeeding, setIsSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLoadDemoBrain = async () => {
    if (isSeeding) return;
    setIsSeeding(true);
    setError(null);

    try {
      const res = await fetch('/api/demo/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Failed to load demo brain');
      }

      playSuccessChime();
      onSeedSuccess({
        nodeCount: typeof data.nodeCount === 'number' ? data.nodeCount : 0,
        edgeCount: typeof data.edgeCount === 'number' ? data.edgeCount : 0,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to seed demo brain right now.');
    } finally {
      setIsSeeding(false);
    }
  };

  return (
    <div
      data-testid="onboarding-banner"
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-lg pointer-events-auto animate-fadeIn"
    >
      <div className="relative rounded-3xl bg-[#090b14]/88 backdrop-blur-2xl border border-cyan-500/30 shadow-[0_24px_60px_rgba(0,0,0,0.85),0_0_32px_rgba(6,182,212,0.14)] p-5 sm:p-6 text-white">
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss onboarding"
            className="absolute top-3.5 right-3.5 w-7 h-7 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-white/50 hover:text-white flex items-center justify-center text-sm transition-colors"
          >
            &times;
          </button>
        )}

        <div className="flex items-start gap-3 mb-3 pr-6">
          <div className="w-9 h-9 rounded-2xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-300 shrink-0 shadow-[0_0_16px_rgba(6,182,212,0.25)]">
            <span className="text-lg">🧠</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-400">
                Neural Atlas Ready
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-serif font-semibold text-white leading-snug mt-0.5">
              Initialize Your 3D Memory Brain
            </h2>
          </div>
        </div>

        <p className="text-xs sm:text-[13px] text-white/70 leading-relaxed mb-4">
          Your cortex shell is active and waiting for memories. Load a curated 6-lobe Demo Brain in one click, log your first memory, or import an Obsidian vault.
        </p>

        {error && (
          <div className="mb-3 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-[11px] font-mono text-rose-300">
            {error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <button
            type="button"
            onClick={handleLoadDemoBrain}
            disabled={isSeeding}
            data-testid="load-demo-brain-btn"
            className="flex-1 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-mono text-xs font-semibold tracking-wider uppercase shadow-[0_0_24px_rgba(6,182,212,0.35)] transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSeeding ? (
              <>
                <span className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                <span>Seeding Synapses...</span>
              </>
            ) : (
              <>
                <span>✨</span>
                <span>Load Demo Brain</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onAddMemory}
            disabled={isSeeding}
            className="px-3.5 py-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/15 text-white/85 hover:text-white font-mono text-[11px] tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>+</span>
            <span>Add First Memory</span>
          </button>

          <Link
            href="/?onboarding=1"
            className="px-3.5 py-2.5 rounded-2xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 hover:text-white font-mono text-[11px] tracking-wider transition-all flex items-center justify-center gap-1.5"
          >
            <span>✦</span>
            <span>60s Setup</span>
          </Link>

          <Link
            href="/import"
            className="px-3.5 py-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/15 text-white/80 hover:text-white font-mono text-[11px] tracking-wider transition-all flex items-center justify-center gap-1.5"
          >
            <span>Import Obsidian Vault</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
