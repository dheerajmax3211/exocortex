'use client';

import React, { useState, useEffect } from 'react';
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

  const fetchMindState = async (force = false) => {
    if (force) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const res = await fetch('/api/mind-state', {
        method: force ? 'POST' : 'GET',
      });
      if (res.ok) {
        const data = await res.json();
        setMindState(data);
      }
    } catch (err) {
      console.error('Failed to load mind state:', err);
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

  const vectors = mindState?.vectors || {
    career_score: 50,
    finance_score: 50,
    fitness_score: 50,
    execution_score: 50,
    mindset_score: 50,
    daily_thought: 'Evaluating subconscious memory streams...',
    updated_at: new Date().toISOString(),
  };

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
      className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-[#0d0e16]/95 border-l border-white/15 p-6 shadow-2xl flex flex-col text-white overflow-hidden relative"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 shadow-[0_0_10px_#6366f1] animate-pulse" />
            <h2 className="text-base font-serif font-bold text-white tracking-wide">
              Subconscious Living Mind
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchMindState(true)}
              disabled={isRefreshing || isLoading}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-colors text-xs font-mono disabled:opacity-40"
              title="Re-synthesize Neural State"
            >
              {isRefreshing ? '...' : '↻'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-white/40 hover:text-white transition-colors text-2xl leading-none"
              aria-label="Close panel"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto py-4 space-y-6 pr-1">
          {/* Daily Subconscious Pulse */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-950/40 via-purple-950/20 to-black border border-indigo-500/25 relative overflow-hidden">
            <div className="absolute top-0 right-0 p-3 opacity-15">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2a9 9 0 0 0-9 9c0 3.6 2.1 6.7 5.2 8.1l.8.4V22h6v-2.5l.8-.4C18.9 17.7 21 14.6 21 11a9 9 0 0 0-9-9z" />
              </svg>
            </div>
            <span className="text-[10px] font-mono uppercase text-indigo-400 tracking-widest block mb-1">
              Daily Inner Voice Pulse
            </span>
            <p className="text-xs font-serif italic text-white/90 leading-relaxed">
              &quot;{vectors.daily_thought}&quot;
            </p>
          </div>

          {/* Life Vectors (0-100) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase text-white/60 tracking-wider">
                Subconscious Life Vectors
              </span>
              <span className="text-[10px] font-mono text-cyan-400 bg-cyan-950/40 px-2 py-0.5 rounded-full border border-cyan-500/20">
                {isLoading ? 'Syncing...' : 'Live Telemetry'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {[
                { key: 'career', label: 'Career & Trajectory', score: vectors.career_score, icon: '💼', color: '#00f0ff' },
                { key: 'finance', label: 'Financial Autonomy', score: vectors.finance_score, icon: '💰', color: '#10b981' },
                { key: 'fitness', label: 'Physical Vitality', score: vectors.fitness_score, icon: '⚡', color: '#f59e0b' },
                { key: 'execution', label: 'Execution Velocity', score: vectors.execution_score, icon: '🎯', color: '#818cf8' },
                { key: 'mindset', label: 'Mindset & Clarity', score: vectors.mindset_score, icon: '🧠', color: '#c084fc' },
              ].map(vec => (
                <div
                  key={vec.key}
                  className="bg-white/[0.03] hover:bg-white/[0.06] p-3 rounded-2xl border border-white/10 transition-all flex items-center justify-between group shadow-sm"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-sm shadow-inner">
                      {vec.icon}
                    </div>
                    <div>
                      <div className="text-xs font-medium text-white/90 group-hover:text-white transition-colors">
                        {vec.label}
                      </div>
                      <div className="w-36 h-1.5 bg-white/10 rounded-full mt-1.5 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-700"
                          style={{
                            width: `${vec.score}%`,
                            backgroundColor: vec.color,
                            boxShadow: `0 0 10px ${vec.color}80`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <span
                      className="font-mono text-sm font-bold tracking-tight"
                      style={{ color: vec.color }}
                    >
                      {vec.score}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Active Cognitive Tensions */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase text-white/60 tracking-wider">
                Active Cognitive Tensions
              </span>
              <span className="text-[10px] font-mono text-cyan-400 bg-cyan-950/60 px-2 py-0.5 rounded-full border border-cyan-500/20">
                {tensions.length} Detected
              </span>
            </div>

            {tensions.length === 0 ? (
              <div className="p-4 rounded-xl bg-white/5 border border-white/5 text-xs text-white/50 text-center">
                No active tensions detected. Memory graph is coherent.
              </div>
            ) : (
              <div className="space-y-3">
                {tensions.map(t => (
                  <div
                    key={t.id}
                    className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2 hover:border-white/20 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[9px] font-mono uppercase px-2 py-0.5 rounded-full ${
                          t.severity === 'critical'
                            ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                            : t.severity === 'moderate'
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                        }`}
                      >
                        {t.severity}
                      </span>
                      <span className="text-[10px] font-mono text-white/40">
                        {t.dimension.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <h4 className="text-xs font-bold text-white leading-tight">
                      {t.headline}
                    </h4>

                    <p className="text-[11px] text-white/70 leading-relaxed font-sans">
                      {t.analysis}
                    </p>

                    <div className="bg-white/5 p-2 rounded-lg border border-white/5">
                      <span className="text-[10px] font-mono text-cyan-400 block mb-0.5">
                        ⚡ Direct Move:
                      </span>
                      <p className="text-[11px] text-white/90 font-medium">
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
                            className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-200 hover:text-white transition-colors cursor-pointer"
                            title={`Fly 3D camera to ${entityName}`}
                          >
                            🎯 {entityName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Prediction Errors */}
          <div className="space-y-3" data-testid="prediction-errors-section">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase text-white/60 tracking-wider">
                Prediction Errors
              </span>
              <span className="text-[10px] font-mono text-amber-300 bg-amber-950/50 px-2 py-0.5 rounded-full border border-amber-500/25">
                {predictionErrors.length} Signals
              </span>
            </div>

            {predictionErrors.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 text-xs text-white/45 text-center">
                No prediction mismatches detected between targets and recent logs.
              </div>
            ) : (
              <div className="space-y-2.5">
                {predictionErrors.map(pe => (
                  <div
                    key={pe.id}
                    className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2 hover:border-amber-500/30 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[9px] font-mono uppercase px-2 py-0.5 rounded-full border ${
                          pe.delta_severity === 'high'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/35'
                            : pe.delta_severity === 'medium'
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/35'
                              : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                        }`}
                      >
                        {pe.delta_severity} delta
                      </span>
                      {pe.detected_at && (
                        <span className="text-[10px] font-mono text-white/35">
                          {pe.detected_at.slice(0, 10)}
                        </span>
                      )}
                    </div>

                    <h4 className="text-xs font-semibold text-white leading-snug">
                      {pe.title}
                    </h4>

                    <div className="grid grid-cols-1 gap-1.5 text-[11px] bg-black/30 rounded-xl p-2.5 border border-white/5">
                      <div>
                        <span className="font-mono text-[10px] uppercase text-white/40 mr-1.5">
                          Expected:
                        </span>
                        <span className="text-white/75">{pe.expected}</span>
                      </div>
                      <div>
                        <span className="font-mono text-[10px] uppercase text-amber-400/80 mr-1.5">
                          Observed:
                        </span>
                        <span className="text-amber-100/90">{pe.observed}</span>
                      </div>
                    </div>

                    {pe.related_entities && pe.related_entities.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {pe.related_entities.map((entityName, idx) => (
                          <button
                            key={`${pe.id}-ent-${idx}`}
                            type="button"
                            onClick={() => handleEntityChipClick({ name: entityName })}
                            className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/30 text-amber-200 hover:text-white transition-colors cursor-pointer"
                            title={`Fly 3D camera to ${entityName}`}
                          >
                            🎯 {entityName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pattern Alerts */}
          <div className="space-y-3" data-testid="pattern-alerts-section">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase text-white/60 tracking-wider">
                Pattern Alerts
              </span>
              <span className="text-[10px] font-mono text-violet-300 bg-violet-950/50 px-2 py-0.5 rounded-full border border-violet-500/25">
                {patternAlerts.length} Active
              </span>
            </div>

            {patternAlerts.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 text-xs text-white/45 text-center">
                No recurring cross-domain rhythms surfaced yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {patternAlerts.map(pat => {
                  const lobeDef = pat.lobe ? BRAIN_LOBES[pat.lobe] : undefined;
                  return (
                    <div
                      key={pat.id}
                      className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2 hover:border-violet-500/30 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[10px] font-mono text-violet-300 bg-violet-500/15 border border-violet-500/25 px-2 py-0.5 rounded-full">
                          {pat.signal_strength}
                        </span>
                        {lobeDef && (
                          <span
                            className="text-[9px] font-mono uppercase px-2 py-0.5 rounded-full border flex items-center gap-1"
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

                      <h4 className="text-xs font-semibold text-white leading-snug">
                        {pat.pattern_name}
                      </h4>

                      <p className="text-[11px] text-white/70 leading-relaxed">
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
                              className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-violet-500/15 hover:bg-violet-500/30 border border-violet-500/30 text-violet-200 hover:text-white transition-colors cursor-pointer"
                              title={`Fly 3D camera to ${entityName}`}
                            >
                              🎯 {entityName}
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

          {/* Reconsolidation Diffs */}
          <div className="space-y-3" data-testid="reconsolidation-diffs-section">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase text-white/60 tracking-wider">
                Reconsolidation Diffs
              </span>
              <span className="text-[10px] font-mono text-emerald-300 bg-emerald-950/50 px-2 py-0.5 rounded-full border border-emerald-500/25">
                {reconsolidationDiffs.length} Updates
              </span>
            </div>

            {reconsolidationDiffs.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 text-xs text-white/45 text-center">
                No superseded beliefs or state transitions recorded yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {reconsolidationDiffs.map(diff => (
                  <div
                    key={diff.id}
                    className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2 hover:border-emerald-500/30 transition-colors"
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
                        className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-200 hover:text-white transition-colors cursor-pointer flex items-center gap-1"
                        title={`Fly 3D camera to ${diff.entity_name}`}
                      >
                        <span>🎯</span>
                        <span>{diff.entity_name}</span>
                      </button>
                      <span className="text-[10px] font-mono uppercase text-white/45">
                        {diff.key.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1 text-[11px] bg-black/30 rounded-xl p-2.5 border border-white/5">
                      <div className="text-rose-300/75 line-through decoration-rose-400/70">
                        {diff.previous_value}
                      </div>
                      <div className="text-emerald-300 font-medium flex items-center gap-1.5">
                        <span className="text-emerald-400">&rarr;</span>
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
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-mono text-xs uppercase tracking-wider shadow-lg shadow-indigo-500/20 transition-all flex items-center justify-center gap-2"
            >
              <span>Launch &quot;What-If&quot; Simulator</span>
              <span>&rarr;</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
