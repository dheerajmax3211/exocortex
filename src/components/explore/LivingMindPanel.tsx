'use client';

import React, { useState, useEffect } from 'react';
import { sayError } from '@/lib/say-error';
import type { MindState } from '@/lib/subconscious-engine';
import { BRAIN_LOBES, type EntityCitation } from '@/lib/graph/neural-atlas';

interface LivingMindPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSimulator: () => void;
  onFocusEntity?: (citation: EntityCitation) => void;
  refreshToken?: number;
}

export default function LivingMindPanel({
  isOpen,
  onClose,
  onOpenSimulator,
  onFocusEntity,
  refreshToken = 0,
}: LivingMindPanelProps) {
  const [mindState, setMindState] = useState<MindState | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [problem, setProblem] = useState('');

  const fetchMindState = async (force = false) => {
    if (force) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const res = await fetch('/api/mind-state', {
        method: force ? 'POST' : 'GET',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.vectors) {
        setMindState(data);
        setProblem('');
      } else {
        setProblem(sayError(data?.error, 'This could not be opened. Try again.'));
      }
    } catch (err) {
      console.error('Failed to load mind state:', err);
      setProblem('This could not be opened. Check your connection and try again.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchMindState();
    }
  }, [isOpen, refreshToken]);

  if (!isOpen) return null;

  const vectors = mindState?.vectors;

  const tensions = mindState?.tensions || [];
  const predictionErrors = mindState?.prediction_errors || [];
  const patternAlerts = mindState?.pattern_alerts || [];
  const reconsolidationDiffs = mindState?.reconsolidation_diffs || [];

  const handleEntityChipClick = (citation: EntityCitation) => {
    onFocusEntity?.(citation);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-paper/60 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-field border-l border-ink/20 p-6 flex flex-col text-ink overflow-hidden relative"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-ink/20 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-accent animate-pulse" />
            <h2 className="text-base font-serif text-ink">
              Where life is heading
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchMindState(true)}
              disabled={isRefreshing || isLoading}
              className="p-1.5 rounded-lg bg-ink/5 hover:bg-ink/10 text-soft hover:text-ink transition-colors text-xs disabled:opacity-40"
              title="Look again"
            >
              {isRefreshing ? 'Looking' : 'Look again'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-soft hover:text-ink transition-colors text-2xl leading-none"
              aria-label="Close"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto py-4 space-y-6 pr-1">
          {!vectors && <p role="status" className="text-base text-ink">{problem || 'Looking through your memories.'}</p>}
          {vectors && (
          <>
          <div className="space-y-1">
            <h3 className="font-serif text-xl">A thought for today</h3>
            <p className="text-base leading-relaxed">{vectors.daily_thought}</p>
          </div>

          <div className="space-y-3">
            <h3 className="font-serif text-xl">Parts of your life</h3>
            <p className="text-sm text-soft">A rough reading of how each one is going, from what you wrote.</p>
            {[
              { label: 'Work', score: vectors.career_score },
              { label: 'Money', score: vectors.finance_score },
              { label: 'Health', score: vectors.fitness_score },
              { label: 'Getting things done', score: vectors.execution_score },
              { label: 'Mind', score: vectors.mindset_score },
            ].map((part) => (
              <div key={part.label}>
                <div className="flex justify-between text-sm"><span>{part.label}</span><span>{part.score} of 100</span></div>
                <div className="h-2 mt-1 bg-ink/10 rounded-full overflow-hidden"><div className="h-full rounded-full bg-accent" style={{ width: `${part.score}%` }} /></div>
              </div>
            ))}
          </div>

          {/* Pulling in two directions */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl">
                Pulling in two directions
              </h3>
            </div>

            {tensions.length === 0 ? (
              <div className="p-4 rounded-xl bg-ink/5 border border-ink/20 text-xs text-soft text-center">
                Nothing you wrote pulls two ways right now.
              </div>
            ) : (
              <div className="space-y-3">
                {tensions.map(t => (
                  <div
                    key={t.id}
                    className="p-3.5 rounded-2xl bg-ink/[0.04] border border-ink/20 space-y-2 hover:border-ink/20 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs px-2 py-0.5 rounded-lg ${
                          t.severity === 'critical'
                            ? 'bg-bad/20 text-bad border border-bad/30'
                            : t.severity === 'moderate'
                              ? 'bg-warn/20 text-warn border border-warn/30'
                              : 'bg-accent/20 text-accent border border-accent/30'
                        }`}
                      >
                        {t.severity}
                      </span>
                      <span className="text-xs text-soft">
                        {t.dimension.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <h4 className="text-xs font-bold text-ink leading-tight">
                      {t.headline}
                    </h4>

                    <p className="text-xs text-ink leading-relaxed">
                      {t.analysis}
                    </p>

                    <div className="bg-ink/5 p-2 rounded-lg border border-ink/20">
                      <span className="text-xs text-accent block mb-0.5">
                        Try this:
                      </span>
                      <p className="text-xs text-ink font-medium">
                        {t.actionable_directive}
                      </p>
                    </div>

                    {t.related_entities && t.related_entities.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {t.related_entities.map((entityName, idx) => (
                          <button
                            key={`${t.id}-ent-${idx}`}
                            type="button"
                            onClick={() => handleEntityChipClick({ name: entityName })}
                            className="px-2 py-0.5 rounded-lg text-xs bg-accent/15 hover:bg-accent/30 border border-accent/30 text-accent hover:text-ink transition-colors cursor-pointer"
                            title={`Show on the map: ${entityName}`}
                          >
                            {entityName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Turned out differently */}
          <div className="space-y-3" data-testid="prediction-errors-section">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl">
                Turned out differently
              </h3>
              <span className="text-xs text-warn bg-warn/50 px-2 py-0.5 rounded-lg border border-warn/25">
                {predictionErrors.length} Signals
              </span>
            </div>

            {predictionErrors.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-ink/[0.03] border border-ink/20 text-xs text-soft text-center">
                Your plans and what happened agree so far.
              </div>
            ) : (
              <div className="space-y-2.5">
                {predictionErrors.map(pe => (
                  <div
                    key={pe.id}
                    className="p-3.5 rounded-2xl bg-ink/[0.04] border border-ink/20 space-y-2 hover:border-warn/30 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs px-2 py-0.5 rounded-lg border ${
                          pe.delta_severity === 'high'
                            ? 'bg-bad/20 text-bad border-bad/35'
                            : pe.delta_severity === 'medium'
                              ? 'bg-warn/20 text-warn border-warn/35'
                              : 'bg-accent/15 text-accent border-accent/30'
                        }`}
                      >
                        {pe.delta_severity} delta
                      </span>
                      {pe.detected_at && (
                        <span className="text-xs text-soft">
                          {pe.detected_at.slice(0, 10)}
                        </span>
                      )}
                    </div>

                    <h4 className="text-xs font-semibold text-ink">
                      {pe.title}
                    </h4>

                    <div className="grid grid-cols-1 gap-1.5 text-xs bg-paper/30 rounded-xl p-2.5 border border-ink/20">
                      <div>
                        <span className="text-xs text-soft mr-1.5">
                          You expected:
                        </span>
                        <span className="text-ink">{pe.expected}</span>
                      </div>
                      <div>
                        <span className="text-xs text-warn mr-1.5">
                          It happened:
                        </span>
                        <span className="text-warn">{pe.observed}</span>
                      </div>
                    </div>

                    {pe.related_entities && pe.related_entities.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {pe.related_entities.map((entityName, idx) => (
                          <button
                            key={`${pe.id}-ent-${idx}`}
                            type="button"
                            onClick={() => handleEntityChipClick({ name: entityName })}
                            className="px-2 py-0.5 rounded-lg text-xs bg-warn/15 hover:bg-warn/30 border border-warn/30 text-warn hover:text-ink transition-colors cursor-pointer"
                            title={`Show on the map: ${entityName}`}
                          >
                            {entityName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Patterns */}
          <div className="space-y-3" data-testid="pattern-alerts-section">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl">
                Patterns
              </h3>
              <span className="text-xs text-accent bg-accent/50 px-2 py-0.5 rounded-lg border border-accent/25">
                {patternAlerts.length} Active
              </span>
            </div>

            {patternAlerts.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-ink/[0.03] border border-ink/20 text-xs text-soft text-center">
                No pattern has shown up yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {patternAlerts.map(pat => {
                  const lobeDef = pat.lobe ? BRAIN_LOBES[pat.lobe] : undefined;
                  return (
                    <div
                      key={pat.id}
                      className="p-3.5 rounded-2xl bg-ink/[0.04] border border-ink/20 space-y-2 hover:border-accent/30 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs text-accent bg-accent/15 border border-accent/25 px-2 py-0.5 rounded-lg">
                          {pat.signal_strength}
                        </span>
                        {lobeDef && (
                          <span
                            className="text-xs px-2 py-0.5 rounded-lg border flex items-center gap-1"
                            style={{
                              borderColor: `${lobeDef.color}55`,
                              backgroundColor: `${lobeDef.color}18`,
                              color: lobeDef.color,
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: lobeDef.color }}
                            />
                            <span>{lobeDef.name}</span>
                          </span>
                        )}
                      </div>

                      <h4 className="text-xs font-semibold text-ink">
                        {pat.pattern_name}
                      </h4>

                      <p className="text-xs text-ink leading-relaxed">
                        {pat.summary}
                      </p>

                      {pat.related_entities && pat.related_entities.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {pat.related_entities.map((entityName, idx) => (
                            <button
                              key={`${pat.id}-ent-${idx}`}
                              type="button"
                              onClick={() =>
                                handleEntityChipClick({
                                  name: entityName,
                                  lobe: pat.lobe,
                                })
                              }
                              className="px-2 py-0.5 rounded-lg text-xs bg-accent/15 hover:bg-accent/30 border border-accent/30 text-accent hover:text-ink transition-colors cursor-pointer"
                              title={`Show on the map: ${entityName}`}
                            >
                              {entityName}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* What you changed your mind about */}
          <div className="space-y-3" data-testid="reconsolidation-diffs-section">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl">
                What you changed your mind about
              </h3>
              <span className="text-xs text-good bg-good/50 px-2 py-0.5 rounded-lg border border-good/25">
                {reconsolidationDiffs.length} Updates
              </span>
            </div>

            {reconsolidationDiffs.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-ink/[0.03] border border-ink/20 text-xs text-soft text-center">
                Nothing yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {reconsolidationDiffs.map(diff => (
                  <div
                    key={diff.id}
                    className="p-3.5 rounded-2xl bg-ink/[0.04] border border-ink/20 space-y-2 hover:border-good/30 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleEntityChipClick({
                            id: diff.entity_id,
                            name: diff.entity_name,
                          })
                        }
                        className="px-2 py-0.5 rounded-lg text-xs bg-good/15 hover:bg-good/30 border border-good/30 text-good hover:text-ink transition-colors cursor-pointer flex items-center gap-1"
                        title={`Show on the map: ${diff.entity_name}`}
                      >
                        <span>{diff.entity_name}</span>
                      </button>
                      <span className="text-xs text-soft">
                        {diff.key.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1 text-xs bg-paper/30 rounded-xl p-2.5 border border-ink/20">
                      <div className="text-bad line-through decoration-bad/70">
                        {diff.previous_value}
                      </div>
                      <div className="text-good font-medium flex items-center gap-1.5">
                                                <span>{diff.current_value}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Decision Simulation Launcher */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSimulator();
              }}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-accent to-accent hover:from-accent hover:to-accent text-paper text-xs transition-all flex items-center justify-center gap-2"
            >
              <span>Think through a decision</span>
            </button>
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
