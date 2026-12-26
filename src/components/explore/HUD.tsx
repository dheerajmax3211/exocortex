'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { CameraMode } from '@/lib/graph/neural-atlas';

interface HUDProps {
  nodeCount?: number;
  edgeCount?: number;
  onSearchClick?: () => void;
  cameraMode?: CameraMode;
  onChangeCameraMode?: (mode: CameraMode) => void;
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
        className="bg-paper/35 border-b border-ink/20 text-ink flex items-center justify-between gap-2 py-2 pointer-events-auto transition-all"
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
          title={`${nodeCount} people, places and things, with ${edgeCount} connections`}
        >
          <span className="w-2 h-2 rounded-full bg-accent animate-pulse shrink-0" />
          <span className="text-xs font-semibold text-accent whitespace-nowrap">
            Exocortex
          </span>
          <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-lg bg-ink/[0.06] border border-ink/20 text-xs text-soft tabular-nums whitespace-nowrap">
            {nodeCount}
          </span>
        </div>

        {/* Center: Camera Mode Segmented Toggle */}
        <div className="flex items-center gap-2 min-w-0">
          <div
            role="group"
            aria-label="Camera mode"
            className="bg-paper/45 border border-ink/20 rounded-full p-0.5 flex items-center gap-0.5 shrink-0 whitespace-nowrap"
          >
            <button
              type="button"
              onClick={() => onChangeCameraMode?.('orbit')}
              aria-pressed={cameraMode === 'orbit'}
              data-testid="camera-mode-orbit"
              title="Look from outside"
              className={`px-2.5 py-1 rounded-lg text-xs transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                cameraMode === 'orbit'
                  ? 'bg-accent/20 text-accent border border-accent/40 '
                  : 'text-soft hover:text-ink hover:bg-ink/5 border border-transparent'
              }`}
            >
              Outside
            </button>
            <button
              type="button"
              onClick={() => onChangeCameraMode?.('inside')}
              aria-pressed={cameraMode === 'inside'}
              data-testid="camera-mode-inside"
              title="Look from inside"
              className={`px-2.5 py-1 rounded-lg text-xs transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                cameraMode === 'inside'
                  ? 'bg-accent/20 text-accent border border-accent/40 '
                  : 'text-soft hover:text-ink hover:bg-ink/5 border border-transparent'
              }`}
            >
              Inside
            </button>
          </div>

        </div>

        {/* Right: Search & Tools Popover */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onSearchClick}
            data-testid="hud-search-button"
            className="p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-ink/5 hover:bg-ink/10 border border-ink/20 text-xs text-ink hover:text-ink transition-all flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
            aria-label="Search"
            title="Search (Cmd+K)"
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
            <kbd className="hidden sm:inline text-xs px-1.5 py-0.5 rounded bg-ink/10 border border-ink/20 text-soft">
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
              className={`px-2.5 py-1 rounded-lg border text-xs transition-all flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer ${
                isToolsOpen || activeToolCount > 0
                  ? 'bg-accent/15 hover:bg-accent/25 border-accent/40 text-accent '
                  : 'bg-ink/5 hover:bg-ink/10 border-ink/20 text-ink hover:text-ink'
              }`}
              title="Open tools"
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
                <span className="w-1.5 h-1.5 rounded-full bg-accent" />
              )}
            </button>

            {isToolsOpen && (
              <div
                role="menu"
                aria-label="Tools"
                data-testid="hud-tools-menu"
                className="absolute right-0 mt-2 w-64 z-30 bg-field border border-ink/20 rounded-2xl p-2 text-ink flex flex-col gap-1"
              >
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={showLenses}
                  data-testid="tool-toggle-lenses"
                  onClick={() => onToggleLenses?.()}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    showLenses
                      ? 'bg-accent/15 text-accent border border-accent/35'
                      : 'text-ink hover:text-ink hover:bg-ink/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Show only some kinds</span>
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded-lg border ${
                      showLenses
                        ? 'bg-accent/20 border-accent/40 text-accent'
                        : 'bg-ink/5 border-ink/20 text-soft'
                    }`}
                  >
                    {showLenses ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={showTimeline}
                  data-testid="tool-toggle-timeline"
                  onClick={() => onToggleTimeline?.()}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    showTimeline
                      ? 'bg-accent/15 text-accent border border-accent/35'
                      : 'text-ink hover:text-ink hover:bg-ink/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Move through the years</span>
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded-lg border ${
                      showTimeline
                        ? 'bg-accent/20 border-accent/40 text-accent'
                        : 'bg-ink/5 border-ink/20 text-soft'
                    }`}
                  >
                    {showTimeline ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={isReliving}
                  data-testid="tool-toggle-relive"
                  onClick={() => onToggleRelive?.()}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isReliving
                      ? 'bg-accent/15 text-accent border border-accent/35'
                      : 'text-ink hover:text-ink hover:bg-ink/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Relive a time</span>
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded-lg border ${
                      isReliving
                        ? 'bg-accent/20 border-accent/40 text-accent'
                        : 'bg-ink/5 border-ink/20 text-soft'
                    }`}
                  >
                    {isReliving ? 'On' : 'Off'}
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
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isMindOpen
                      ? 'bg-accent/20 text-accent border border-accent/40'
                      : 'text-ink hover:text-ink hover:bg-ink/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Where life is heading</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="tool-toggle-simulate"
                  onClick={() => {
                    onToggleSimulator?.();
                    setIsToolsOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isSimulatorOpen
                      ? 'bg-accent/20 text-accent border border-accent/40'
                      : 'text-ink hover:text-ink hover:bg-ink/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Think through a decision</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="tool-toggle-briefing"
                  onClick={() => {
                    onToggleBriefing?.();
                    setIsToolsOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isBriefingOpen
                      ? 'bg-warn/20 text-warn border border-warn/40'
                      : 'text-ink hover:text-ink hover:bg-ink/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">This morning</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="tool-open-clipper"
                  onClick={() => {
                    onToggleWebClipper?.();
                    setIsToolsOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isWebClipperOpen
                      ? 'bg-accent/20 text-accent border border-accent/40'
                      : 'text-ink hover:text-ink hover:bg-ink/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Keep a web page</span>
                </button>

                <div className="my-1 border-t border-ink/20" />

                <button
                  type="button"
                  role="menuitem"
                  data-testid="tool-toggle-spar"
                  onClick={() => {
                    onToggleQuickSpar?.();
                    setIsToolsOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isQuickSparOpen
                      ? 'bg-accent/20 text-accent border border-accent/40'
                      : 'text-ink hover:text-ink hover:bg-ink/5 border border-transparent'
                  }`}
                >
                  <span className="truncate">Talk it over</span>
                  <kbd className="text-xs px-1.5 py-0.5 rounded bg-ink/10 border border-ink/20 text-soft">
                    ⌘J
                  </kbd>
                </button>

                <Link
                  href="/import"
                  role="menuitem"
                  data-testid="tool-link-import"
                  onClick={() => setIsToolsOpen(false)}
                  className="w-full px-3 py-2 rounded-xl text-left text-xs text-ink hover:text-ink hover:bg-ink/5 transition-all flex items-center justify-between gap-2"
                >
                  <span className="truncate">Bring in notes and lists</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
