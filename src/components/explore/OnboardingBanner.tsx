'use client';

import { sayError } from '@/lib/say-error';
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
        throw new Error(sayError(data?.error, 'The made-up life could not be opened. Try again.'));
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
      <div className="relative rounded-2xl bg-field border border-accent/30 p-5 sm:p-6 text-ink">
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            className="absolute top-3.5 right-3.5 w-7 h-7 rounded-full bg-ink/5 hover:bg-ink/10 border border-ink/20 text-soft hover:text-ink flex items-center justify-center text-sm transition-colors"
          >
            &times;
          </button>
        )}

        <div className="flex items-start gap-3 mb-3 pr-6">
          <div className="w-9 h-9 rounded-2xl bg-accent/15 border border-accent/35 flex items-center justify-center text-accent shrink-0">
            <span className="text-lg"></span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-accent">
                
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-serif text-ink mt-0.5">
              Your map is empty
            </h2>
          </div>
        </div>

        <p className="text-xs sm:text-[13px] text-ink leading-relaxed mb-4">
          It fills in as you write. Write your first memory, or look around with a made-up life.
        </p>

        {error && (
          <div className="mb-3 px-3 py-2 rounded-xl bg-bad/15 border border-bad/30 text-xs text-bad">
            {error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <button
            type="button"
            onClick={handleLoadDemoBrain}
            disabled={isSeeding}
            data-testid="load-demo-brain-btn"
            className="flex-1 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-accent to-accent hover:from-accent hover:to-accent disabled:opacity-60 disabled:cursor-not-allowed text-paper text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSeeding ? (
              <>
                <span className="w-3.5 h-3.5 rounded-full border-2 border-ink/20 border-t-ink/20 animate-spin" />
                <span>Opening</span>
              </>
            ) : (
              <>
                <span></span>
                <span>Try a made-up life</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onAddMemory}
            disabled={isSeeding}
            className="px-3.5 py-2.5 rounded-2xl bg-ink/5 hover:bg-ink/10 border border-ink/20 text-ink hover:text-ink text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>+</span>
            <span>Write a memory</span>
          </button>

          <Link
            href="/?onboarding=1"
            className="px-3.5 py-2.5 rounded-2xl bg-accent/15 hover:bg-accent/25 border border-accent/35 text-accent hover:text-ink text-xs transition-all flex items-center justify-center gap-1.5"
          >
            <span></span>
            <span>Help me start</span>
          </Link>

          <Link
            href="/import"
            className="px-3.5 py-2.5 rounded-2xl bg-ink/5 hover:bg-ink/10 border border-ink/20 text-ink hover:text-ink text-xs transition-all flex items-center justify-center gap-1.5"
          >
            <span>Bring in notes</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
