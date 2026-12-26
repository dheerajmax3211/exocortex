'use client';

import React, { useEffect, useState } from 'react';
import { sayError } from '@/lib/say-error';

interface MindState {
  vectors: {
    career_score: number;
    finance_score: number;
    fitness_score: number;
    execution_score: number;
    mindset_score: number;
    daily_thought: string;
  };
  tensions: Array<{
    id: string;
    headline: string;
    analysis: string;
    actionable_directive: string;
    severity: string;
  }>;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onOpenSimulator: () => void;
}

export default function MorningBriefingModal({ isOpen, onClose, onOpenSimulator }: Props) {
  const [data, setData] = useState<MindState | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (isOpen && !data) {
      setIsLoading(true);
      fetch('/api/mind-state')
        .then(async (r) => {
          const d = await r.json().catch(() => null);
          if (!r.ok || !d?.vectors) {
            setProblem(sayError(d?.error, 'This could not be opened. Close it and try again.'));
            return;
          }
          setProblem('');
          setData(d);
        })
        .catch(() => setProblem('This could not be opened. Check your connection and try again.'))
        .finally(() => setIsLoading(false));
    }
  }, [isOpen, data]);

  const handleAcknowledge = () => {
    const todayDate = new Date().toISOString().split('T')[0];
    localStorage.setItem('lastBriefingSeen', todayDate);
    onClose();
  };

  if (!isOpen) return null;

  const topTension = data?.tensions?.[0];
  const topPriority = topTension?.actionable_directive || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-paper/75 animate-fadeIn">
      <div 
        className="w-full max-w-md bg-field border border-ink/20 rounded-2xl p-6 flex flex-col max-h-[85vh] text-ink relative"
      >
        <div className="flex items-center justify-between mb-4 border-b border-ink/20 pb-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-serif text-ink">
              This morning
            </h2>
          </div>
          <button 
            onClick={onClose}
            className="text-soft hover:text-ink transition-colors text-2xl leading-none"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-6 pr-1 hide-scrollbar">
          {isLoading ? (
            <div className="flex justify-center py-10">
              <span className="w-6 h-6 border-2 border-ink/20 border-t-ink/20 rounded-full animate-spin" />
            </div>
          ) : data ? (
            <>
              {/* Daily Quote */}
              <div className="p-4 rounded-2xl bg-paper/40 border border-ink/20">
                <span className="text-xs text-accent block mb-1">
                  A thought for today:
                </span>
                <p className="text-sm font-serif italic text-ink leading-relaxed">
                  &quot;{data.vectors.daily_thought}&quot;
                </p>
              </div>

              {/* Life Vectors */}
              <div className="space-y-3">
                <h3 className="text-xs text-soft">Parts of your life</h3>
                <div className="grid grid-cols-2 gap-3">
                  <VectorMeter label="Work" value={data.vectors.career_score} color="bg-accent" />
                  <VectorMeter label="Money" value={data.vectors.finance_score} color="bg-good" />
                  <VectorMeter label="Health" value={data.vectors.fitness_score} color="bg-warn" />
                  <VectorMeter label="Getting things done" value={data.vectors.execution_score} color="bg-accent" />
                </div>
              </div>

              {/* Top Priority / Top Tension */}
              {topTension && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs text-soft">Pulling in two directions</h3>
                  </div>
                  <div className="p-3.5 rounded-xl bg-bad/10 border border-bad/20 text-sm text-bad">
                    <strong className="block mb-1 text-bad">{topTension.headline}</strong>
                    <span className="text-xs opacity-90 block mb-2">{topTension.analysis}</span>
                  </div>
                  
                  {topPriority && <div className="mt-4 p-4 rounded-xl bg-ink/5 border border-ink/20">
                    <span className="text-xs text-accent block mb-1">
                      One thing to do today:
                    </span>
                    <p className="text-sm text-ink font-medium">
                      {topPriority}
                    </p>
                  </div>}
                </div>
              )}
            </>
          ) : (
             <div className="text-center py-10 text-soft text-sm">{problem}</div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="mt-6 space-y-2 pt-4 border-t border-ink/20">
          <button
            onClick={() => {
               onOpenSimulator();
               onClose();
            }}
            className="w-full py-2.5 rounded-xl bg-accent/15 hover:bg-accent/25 border border-accent/30 text-accent font-medium text-xs transition-all flex items-center justify-center gap-2"
          >
            Think it through
          </button>
          <button
            onClick={handleAcknowledge}
            className="w-full py-2.5 rounded-xl bg-ink/5 hover:bg-ink/10 border border-ink/20 text-ink hover:text-ink font-medium text-xs transition-all flex items-center justify-center"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function VectorMeter({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="bg-ink/5 p-2.5 rounded-xl border border-ink/20">
      <div className="flex justify-between items-center mb-1.5">
        <span className="text-xs text-ink">{label}</span>
        <span className="text-xs text-ink">{Math.round(value)}</span>
      </div>
      <div className="w-full h-1.5 bg-paper/50 rounded-full overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}
