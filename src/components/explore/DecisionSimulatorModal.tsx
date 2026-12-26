'use client';

import { sayError } from '@/lib/say-error';
import React, { useState } from 'react';
import type { DecisionSimulationResult } from '@/lib/decision-simulator';

interface DecisionSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PRESET_SCENARIOS = [
  "What if I took a job in another city?",
  "What if I exercised every morning?",
  "What if I paid off my loan first?",
  "What if I called an old friend this week?"
];

export default function DecisionSimulatorModal({ isOpen, onClose }: DecisionSimulatorModalProps) {
  const [scenario, setScenario] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<DecisionSimulationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSimulate = async (textToSimulate?: string) => {
    const text = textToSimulate || scenario;
    if (!text || text.trim().length < 5) return;

    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: text.trim() })
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(sayError(data.error, 'It could not be thought through. Try again.'));
      }

      const simResult: DecisionSimulationResult = await res.json();
      setResult(simResult);
    } catch (err: any) {
      setError(err.message || 'It could not be thought through. Try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-paper/80 animate-fadeIn">
      <div 
        className="w-full max-w-2xl max-h-[90vh] bg-field border border-ink/20 rounded-2xl p-6 flex flex-col overflow-hidden text-ink relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-ink/20 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-accent animate-pulse" />
            <h2 className="text-base font-serif text-ink">
              Think through a decision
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

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto py-4 space-y-5 pr-1">
          {/* Input Section */}
          <div className="space-y-2">
            <label className="text-xs text-soft">
              What are you deciding?
            </label>
            <div className="relative">
              <textarea
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
                placeholder="What if I moved closer to my parents next year?"
                rows={3}
                className="w-full bg-ink/5 border border-ink/20 rounded-2xl p-3.5 text-sm text-ink placeholder:text-soft focus:outline-none focus:border-accent/50 transition-colors resize-none"
              />
            </div>

            {/* Presets */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {PRESET_SCENARIOS.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setScenario(p);
                    handleSimulate(p);
                  }}
                  className="text-xs bg-ink/5 hover:bg-ink/10 border border-ink/20 rounded-lg px-3 py-1 text-ink hover:text-ink transition-colors text-left truncate max-w-full"
                >
                  {p}
                </button>
              ))}
            </div>

            <button
              onClick={() => handleSimulate()}
              disabled={isLoading || scenario.trim().length < 5}
              className="w-full mt-3 py-3 rounded-xl bg-gradient-to-r from-accent to-accent hover:from-accent hover:to-accent disabled:opacity-40 disabled:pointer-events-none text-paper font-medium text-xs transition-all flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <span className="w-4 h-4 border-2 border-ink/20 border-t-ink/20 rounded-full animate-spin" />
                  <span>Thinking it through</span>
                </>
              ) : (
                <>
                  <span>Think it through</span>
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="p-3 bg-bad/10 border border-bad/20 rounded-xl text-xs text-bad">
              {error}
            </div>
          )}

          {/* Simulation Output */}
          {result && (
            <div className="space-y-4 pt-3 border-t border-ink/20 animate-fadeIn">
              {/* Verdict & Probability Banner */}
              <div className="p-4 rounded-2xl bg-ink/[0.04] border border-ink/20 flex items-center justify-between">
                <div>
                  <span className="text-xs text-soft block mb-0.5">
                    In short
                  </span>
                  <h3 className="text-base font-bold text-ink">
                    {result.verdict}
                  </h3>
                </div>
                <div className="text-right">
                  <span className="text-xs text-soft block mb-0.5">
                    A rough guess of how well it goes
                  </span>
                  <span className="text-xl font-bold text-accent">
                    {result.success_probability}%
                  </span>
                </div>
              </div>

              {/* Alter-Ego Quote */}
              {result.alter_ego_quote && (
                <div className="p-4 rounded-2xl bg-gradient-to-br from-accent/40 to-paper border border-accent/20">
                  <span className="text-xs text-accent block mb-1">
                    Another way to see it:
                  </span>
                  <p className="text-sm font-serif italic text-ink leading-relaxed">
                    &quot;{result.alter_ego_quote}&quot;
                  </p>
                </div>
              )}

              {/* Multi-Domain Analysis Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-ink/5 p-3.5 rounded-xl border border-ink/20">
                  <span className="text-xs text-good block mb-1">
                    Money
                  </span>
                  <p className="text-xs text-ink leading-relaxed">
                    {result.financial_impact}
                  </p>
                </div>

                <div className="bg-ink/5 p-3.5 rounded-xl border border-ink/20">
                  <span className="text-xs text-accent block mb-1">
                    Work
                  </span>
                  <p className="text-xs text-ink leading-relaxed">
                    {result.career_trajectory}
                  </p>
                </div>

                <div className="bg-ink/5 p-3.5 rounded-xl border border-ink/20">
                  <span className="text-xs text-warn block mb-1">
                    Health and people
                  </span>
                  <p className="text-xs text-ink leading-relaxed">
                    {result.wellbeing_and_psychology}
                  </p>
                </div>
              </div>

              {/* Tactical Steps */}
              {result.tactical_steps && result.tactical_steps.length > 0 && (
                <div className="bg-ink/5 p-4 rounded-2xl border border-ink/20">
                  <h4 className="text-xs text-ink mb-2.5 flex items-center gap-1.5">
                    <span>What to do first</span>
                  </h4>
                  <ul className="space-y-1.5 text-xs text-ink">
                    {result.tactical_steps.map((step, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-accent text-xs mt-0.5">{idx + 1}.</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Blindspots */}
              {result.blindspots && result.blindspots.length > 0 && (
                <div className="bg-bad/10 p-4 rounded-2xl border border-bad/20">
                  <h4 className="text-xs text-bad mb-2 flex items-center gap-1.5">
                    <span>️ What you may be missing</span>
                  </h4>
                  <ul className="space-y-1 text-xs text-ink list-disc list-inside">
                    {result.blindspots.map((b, idx) => (
                      <li key={idx}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
