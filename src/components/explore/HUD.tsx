'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { CameraMode, CameraAngles } from '@/lib/graph/neural-atlas';

interface HUDProps {
  nodeCount?: number;
  edgeCount?: number;
  onSearchClick?: () => void;
  cameraMode?: CameraMode;
  onChangeCameraMode?: (mode: CameraMode) => void;
  cameraAngles?: CameraAngles;
  showLenses?: boolean;
  onToggleLenses?: () => void;
  showTimeline?: boolean;
  onToggleTimeline?: () => void;
  isReliving?: boolean;
  onToggleRelive?: () => void;
  isMindOpen?: boolean;
  onToggleMind?: () => void;
  isSimulatorOpen?: boolean;
  onToggleSimulator?: () => void;
  isBriefingOpen?: boolean;
  onToggleBriefing?: () => void;
  isWebClipperOpen?: boolean;
  onToggleWebClipper?: () => void;
  isQuickSparOpen?: boolean;
  onToggleQuickSpar?: () => void;
}

export default function HUD({
  nodeCount = 0,
  edgeCount = 0,
  onSearchClick,
  cameraMode = 'orbit',
  onChangeCameraMode,
  cameraAngles = { yawDeg: 0, pitchDeg: 0 },
  showLenses = false,
  onToggleLenses,
  showTimeline = false,
  onToggleTimeline,
  isReliving = false,
  onToggleRelive,
  isMindOpen = false,
  onToggleMind,
  isSimulatorOpen = false,
  onToggleSimulator,
  isBriefingOpen = false,
  onToggleBriefing,
  isWebClipperOpen = false,
  onToggleWebClipper,
  isQuickSparOpen = false,
  onToggleQuickSpar,
}: HUDProps) {
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const toolsContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isToolsOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsToolsOpen(false);
      }
    };

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (toolsContainerRef.current && target && !toolsContainerRef.current.contains(target)) {
        setIsToolsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isToolsOpen]);

  const rawYaw = Math.round(((cameraAngles.yawDeg % 360) + 360) % 360) % 360;
  const yawDeg = rawYaw === 0 ? 0 : rawYaw;
  const rawPitch = Math.round(cameraAngles.pitchDeg);
  const pitchDeg = rawPitch === 0 ? 0 : rawPitch;
  const modeLabel = cameraMode === 'inside' ? 'INSIDE 360°' : 'ORBIT';
  const pitchLabel = pitchDeg >= 0 ? `+${pitchDeg}` : `${pitchDeg}`;

  const activeToolCount = [
    showLenses,
    showTimeline,
    isReliving,
    isMindOpen,
    isSimulatorOpen,
    isBriefingOpen,
    isWebClipperOpen,
    isQuickSparOpen,
  ].filter(Boolean).length;

  return (
    <header className="fixed top-0 left-0 w-full z-20 pointer-events-none">
      <div
        className="bg-black/35 backdrop-blur-2xl border-b border-white/10 text-white flex items-center justify-between gap-2 py-2 pointer-events-auto transition-all"
        style={{
          paddingTop: 'calc(env(safe-area-inset-top) + 0.5rem)',
          paddingBottom: '0.5rem',
          paddingLeft: 'calc(env(safe-area-inset-left) + 1rem)',
          paddingRight: 'calc(env(safe-area-inset-right) + 1rem)',
        }}
      >
        {/* Left: Compact Brand */}
        <div
          className="flex items-center gap-2 min-w-0 shrink-0"
          title={`ONLINE · ${nodeCount} nodes · ${edgeCount} synapses`}
        >
          <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee] animate-pulse shrink-0" />
          <span className="font-mono text-[11px] tracking-[0.2em] uppercase font-semibold text-cyan-400 whitespace-nowrap">
            EXOCORTEX
          </span>
          <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 font-mono text-[10px] text-white/65 tabular-nums whitespace-nowrap">
            {nodeCount}
          </span>
        </div>

        {/* Center: Camera Mode Segmented Toggle & Optional Angle Readout */}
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
            className="hidden md:inline-flex items-center px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 font-mono text-[11px] tracking-wider text-cyan-200/85 tabular-nums shrink-0 whitespace-nowrap"
          >
            {modeLabel} · {String(yawDeg).padStart(3, '0')}° / {pitchLabel}°
          </div>
        </div>

        {/* Right: Search & Tools Popover */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onSearchClick}
            data-testid="hud-search-button"
            className="p-1.5 sm:px-2.5 sm:py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-white/80 hover:text-white transition-all flex items-center gap-1.5 shadow-sm shrink-0 whitespace-nowrap cursor-pointer"
            aria-label="Search entities"
            title="Search entities (Cmd+K)"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <kbd className="hidden sm:inline text-[9px] px-1.5 py-0.5 rounded bg-white/10 border border-white/10 text-white/60">
              ⌘K
            </kbd>
          </button>

          <div ref={toolsContainerRef} className="relative">
            <button
              type="button"
              onClick={() => setIsToolsOpen(prev => !prev)}
              aria-expanded={isToolsOpen}
              aria-haspopup="menu"
              data-testid="hud-tools-button"
              className={`px-2.5 py-1 rounded-full border text-[11px] font-mono tracking-wider transition-all flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer ${
                isToolsOpen || activeToolCount > 0
                  ? 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/40 text-cyan-200 shadow-[0_0_12px_rgba(6,182,212,0.2)]'
                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/80 hover:text-white'
              }`}
              title="Open Brain Tools"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="18" x2="20" y2="18" />
                <circle cx="9" cy="6" r="2" fill="currentColor" />
                <circle cx="15" cy="12" r="2" fill="currentColor" />
                <circle cx="10" cy="18" r="2" fill="currentColor" />
              </svg>
              <span>Tools</span>
              {activeToolCount > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_#22d3ee]" />
              )}
            </button>

            {isToolsOpen && (
              <div
                role="menu"
                aria-label="Brain Tools"
                data-testid="hud-tools-menu"
                className="absolute right-0 mt-2 w-64 z-30 bg-[#0a0c16]/95 backdrop-blur-2xl border border-white/15 rounded-2xl p-2 shadow-[0_20px_60px_rgba(0,0,0,0.85)] text-white flex flex-col gap-1"
              >
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={showLenses}
                  data-testid="tool-toggle-lenses"
                  onClick={() => onToggleLenses?.()}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-mono transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    showLenses
                      ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                      : 'text-white/80 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Lenses &amp; Lobes</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full border ${
                      showLenses
                        ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                        : 'bg-white/5 border-white/10 text-white/40'
                    }`}
                  >
                    {showLenses ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={showTimeline}
                  data-testid="tool-toggle-timeline"
                  onClick={() => onToggleTimeline?.()}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-mono transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    showTimeline
                      ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                      : 'text-white/80 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">4D Timeline Scrubber</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full border ${
                      showTimeline
                        ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                        : 'bg-white/5 border-white/10 text-white/40'
                    }`}
                  >
                    {showTimeline ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={isReliving}
                  data-testid="tool-toggle-relive"
                  onClick={() => onToggleRelive?.()}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-mono transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isReliving
                      ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                      : 'text-white/80 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Relive Story Mode</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full border ${
                      isReliving
                        ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                        : 'bg-white/5 border-white/10 text-white/40'
                    }`}
                  >
                    {isReliving ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="tool-toggle-vectors"
                  onClick={() => {
                    onToggleMind?.();
                    setIsToolsOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-mono transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isMindOpen
                      ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40'
                      : 'text-white/80 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Vectors</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shadow-[0_0_6px_#818cf8]" />
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="tool-toggle-simulate"
                  onClick={() => {
                    onToggleSimulator?.();
                    setIsToolsOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-mono transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isSimulatorOpen
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                      : 'text-white/80 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Simulate</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_#22d3ee]" />
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="tool-toggle-briefing"
                  onClick={() => {
                    onToggleBriefing?.();
                    setIsToolsOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-mono transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isBriefingOpen
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                      : 'text-white/80 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Briefing</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_#fbbf24]" />
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="tool-open-clipper"
                  onClick={() => {
                    onToggleWebClipper?.();
                    setIsToolsOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-mono transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isWebClipperOpen
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                      : 'text-white/80 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Web Clipper</span>
                  <span className="text-[10px] text-cyan-300/80">URL</span>
                </button>

                <div className="my-1 border-t border-white/10" />

                <button
                  type="button"
                  role="menuitem"
                  data-testid="tool-toggle-spar"
                  onClick={() => {
                    onToggleQuickSpar?.();
                    setIsToolsOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-mono transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isQuickSparOpen
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                      : 'text-white/80 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Quick-Spar</span>
                  <kbd className="text-[9px] px-1.5 py-0.5 rounded bg-white/10 border border-white/10 text-white/60">
                    ⌘J
                  </kbd>
                </button>

                <Link
                  href="/import"
                  role="menuitem"
                  data-testid="tool-link-import"
                  onClick={() => setIsToolsOpen(false)}
                  className="w-full px-3 py-2 rounded-xl text-left text-xs font-mono text-white/80 hover:text-white hover:bg-white/5 transition-all flex items-center justify-between gap-2"
                >
                  <span className="truncate">Bulk Import</span>
                  <span className="text-[10px] text-white/45">/import</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
