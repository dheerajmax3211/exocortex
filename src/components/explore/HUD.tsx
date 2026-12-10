'use client';

import React, { useEffect, useState } from 'react';
import type { CameraMode, CameraAngles } from '@/lib/graph/neural-atlas';

interface HUDProps {
  nodeCount?: number;
  edgeCount?: number;
  refreshToken?: number;
  onSearchClick?: () => void;
  onTodayClick?: () => void;
  onOpenMind?: () => void;
  onOpenSimulator?: () => void;
  onOpenQuickSpar?: () => void;
  cameraMode?: CameraMode;
  onChangeCameraMode?: (mode: CameraMode) => void;
  cameraAngles?: CameraAngles;
}

export default function HUD({ 
  nodeCount = 0, 
  edgeCount = 0, 
  refreshToken = 0,
  onSearchClick, 
  onTodayClick,
  onOpenMind,
  onOpenSimulator,
  onOpenQuickSpar,
  cameraMode = 'orbit',
  onChangeCameraMode,
  cameraAngles = { yawDeg: 0, pitchDeg: 0 },
}: HUDProps) {
  const [pulseThought, setPulseThought] = useState<string | null>(null);
  
  useEffect(() => {
    let cancelled = false;
    fetch('/api/mind-state')
      .then(res => res.json())
      .then(data => {
        if (cancelled) return;
        if (data?.tensions?.length > 0) {
          setPulseThought(`⚡ Spar: ${data.tensions[0].headline}`);
        } else if (data?.vectors?.daily_thought) {
          setPulseThought(data.vectors.daily_thought);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  const rawYaw = Math.round(((cameraAngles.yawDeg % 360) + 360) % 360) % 360;
  const yawDeg = rawYaw === 0 ? 0 : rawYaw;
  const rawPitch = Math.round(cameraAngles.pitchDeg);
  const pitchDeg = rawPitch === 0 ? 0 : rawPitch;
  const modeLabel = cameraMode === 'inside' ? 'INSIDE 360°' : 'ORBIT';
  const pitchLabel = pitchDeg >= 0 ? `+${pitchDeg}` : `${pitchDeg}`;

  return (
    <header className="fixed top-0 left-0 w-full z-20 pointer-events-none">
      <div 
        className="bg-black/35 backdrop-blur-2xl border-b border-white/10 text-white flex items-center justify-between gap-2 pointer-events-auto transition-all"
        style={{
          paddingTop: 'calc(env(safe-area-inset-top) + 0.625rem)',
          paddingBottom: '0.625rem',
          paddingLeft: 'calc(env(safe-area-inset-left) + 1rem)',
          paddingRight: 'calc(env(safe-area-inset-right) + 1rem)',
        }}
      >
        {/* Left: Telemetry & Consciousness Status */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <div className="w-7 h-7 rounded-full bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shadow-[0_0_12px_rgba(6,182,212,0.25)] shrink-0">
            <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee] animate-pulse" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[10px] tracking-[0.2em] uppercase font-semibold text-cyan-400">
                EXOCORTEX
              </span>
              <span className="text-[10px] text-white/30">&middot;</span>
              <span className="text-[10px] font-mono tracking-widest text-emerald-400/90 flex items-center gap-1">
                ONLINE
              </span>
            </div>
            <p className="font-mono text-[11px] text-white/60 tracking-wider whitespace-nowrap overflow-hidden text-ellipsis flex items-center gap-1.5 mt-0.5">
              <span className="text-white/90 font-medium">{nodeCount}</span>
              <span className="text-white/40">nodes</span>
              <span className="text-white/20">&bull;</span>
              <span className="text-white/90 font-medium">{edgeCount}</span>
              <span className="text-white/40">synapses</span>
            </p>
          </div>
        </div>

        {/* Center: Camera Mode Toggle, Telemetry Readout & Live Alter-Ego Sparring Ticker */}
        <div className="flex items-center gap-2 min-w-0">
          <div
            role="group"
            aria-label="Camera mode"
            className="bg-black/45 backdrop-blur-xl border border-white/10 rounded-full p-0.5 flex items-center gap-0.5 shrink-0 whitespace-nowrap shadow-[0_4px_16px_rgba(0,0,0,0.4)]"
          >
            <button
              type="button"
              onClick={() => onChangeCameraMode?.('orbit')}
              aria-pressed={cameraMode === 'orbit'}
              data-testid="camera-mode-orbit"
              title="Orbit mode"
              className={`px-2.5 py-1 rounded-full text-[11px] font-mono tracking-wider transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                cameraMode === 'orbit'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-[0_0_12px_rgba(6,182,212,0.25)]'
                  : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              Orbit
            </button>
            <button
              type="button"
              onClick={() => onChangeCameraMode?.('inside')}
              aria-pressed={cameraMode === 'inside'}
              data-testid="camera-mode-inside"
              title="Inside 360° first-person mode"
              className={`px-2.5 py-1 rounded-full text-[11px] font-mono tracking-wider transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                cameraMode === 'inside'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-[0_0_12px_rgba(6,182,212,0.25)]'
                  : 'text-white/60 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              Inside 360°
            </button>
          </div>

          <div
            data-testid="camera-telemetry-readout"
            className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 font-mono text-[11px] tracking-wider text-cyan-200/85 tabular-nums shrink-0 whitespace-nowrap"
          >
            {modeLabel} · {String(yawDeg).padStart(3, '0')}° / {pitchLabel}°
          </div>

          {pulseThought && onOpenMind && (
            <button
              type="button"
              onClick={onOpenMind}
              className="hidden xl:flex items-center gap-1.5 max-w-[220px] 2xl:max-w-sm px-2.5 py-1 rounded-full bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 text-[11px] font-mono text-indigo-300 hover:text-white transition-all text-left overflow-hidden group cursor-pointer shadow-sm min-w-0"
              title="Click to view subconscious sparring analysis"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0 shadow-[0_0_6px_#f59e0b] group-hover:animate-ping" />
              <span className="truncate">{pulseThought}</span>
            </button>
          )}
        </div>

        {/* Right: Modern Glass Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Subconscious Mind State & Life Vectors Button */}
          {onOpenMind && (
            <button
              type="button"
              onClick={onOpenMind}
              className="px-2.5 py-1 rounded-full bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-[11px] font-mono text-indigo-300 hover:text-white transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(99,102,241,0.15)] group shrink-0 whitespace-nowrap"
              aria-label="Subconscious Mind State"
              title="Living Mind State & Life Vectors"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shadow-[0_0_6px_#818cf8] group-hover:animate-ping" />
              <span className="hidden sm:inline tracking-wider">Vectors</span>
            </button>
          )}

          {/* Decision Simulator Button */}
          {onOpenSimulator && (
            <button
              type="button"
              onClick={onOpenSimulator}
              className="px-2.5 py-1 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-[11px] font-mono text-cyan-300 hover:text-white transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(6,182,212,0.15)] shrink-0 whitespace-nowrap"
              aria-label="Decision Simulator"
              title="Run Decision / What-If Simulation"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_#22d3ee]" />
              <span className="hidden sm:inline tracking-wider">Simulate</span>
            </button>
          )}

          {onTodayClick && (
            <button 
              type="button"
              onClick={onTodayClick}
              className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-white/80 hover:text-white transition-all flex items-center gap-1.5 shadow-sm shrink-0 whitespace-nowrap"
              aria-label="Morning Briefing"
              title="Morning Briefing"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-400">
                <circle cx="12" cy="12" r="5"></circle>
                <line x1="12" y1="1" x2="12" y2="3"></line>
                <line x1="12" y1="21" x2="12" y2="23"></line>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
                <line x1="1" y1="12" x2="3" y2="12"></line>
                <line x1="21" y1="12" x2="23" y2="12"></line>
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
              </svg>
              <span className="hidden sm:inline tracking-wider">Briefing</span>
            </button>
          )}

          {onOpenQuickSpar && (
            <button
              type="button"
              onClick={onOpenQuickSpar}
              className="px-2.5 py-1 rounded-full bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-[11px] font-mono text-cyan-300 hover:text-white transition-all flex items-center gap-1.5 shadow-[0_0_12px_rgba(6,182,212,0.2)] shrink-0 whitespace-nowrap"
              aria-label="Quick Spar"
              title="Open Neural Sparring Copilot (Cmd+J)"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_#00f0ff] animate-pulse" />
              <span className="hidden sm:inline tracking-wider">Spar</span>
              <kbd className="hidden sm:inline text-[9px] px-1 py-0.5 rounded bg-white/10 border border-white/10 text-white/60">⌘J</kbd>
            </button>
          )}

          <button 
            type="button"
            onClick={onSearchClick}
            className="p-1.5 sm:px-2.5 sm:py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-white/80 hover:text-white transition-all flex items-center gap-1.5 shadow-sm shrink-0 whitespace-nowrap"
            aria-label="Search entities"
            title="Search entities (Cmd+K)"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <kbd className="hidden sm:inline text-[9px] px-1.5 py-0.5 rounded bg-white/10 border border-white/10 text-white/60">⌘K</kbd>
          </button>
        </div>
      </div>
    </header>
  );
}
