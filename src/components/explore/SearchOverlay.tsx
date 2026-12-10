'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { BRAIN_LOBE_LIST, type BrainLobeId } from '@/lib/graph/neural-atlas';

interface SearchEntityResult {
  id: string;
  name: string;
  type: string;
  summary?: string | null;
}

interface SearchOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectNode: (id: string) => void;
  onSelectLobe?: (lobe: BrainLobeId | null) => void;
}

export default function SearchOverlay({
  isOpen,
  onClose,
  onSelectNode,
  onSelectLobe,
}: SearchOverlayProps) {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<SearchEntityResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleClose = useCallback(() => {
    setSearch('');
    setResults([]);
    setIsSearching(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => inputRef.current?.focus(), 100);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isOpen]);

  const handleSearch = async (q: string) => {
    setSearch(q);
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    setIsSearching(true);
    try {
      const res = await fetch(`/api/entities?search=${encodeURIComponent(q.trim())}`);
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.entities || data.data || [];
      setResults(list);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSearching(false);
    }
  };

  const handleLobeJump = (lobeId: BrainLobeId | null) => {
    onSelectLobe?.(lobeId);
    handleClose();
  };

  if (!isOpen) return null;

  const trimmedQuery = search.trim().toLowerCase();
  const matchingLobes =
    trimmedQuery.length >= 2
      ? BRAIN_LOBE_LIST.filter(lobe =>
          `${lobe.name} ${lobe.subtitle} ${lobe.domains.join(' ')}`
            .toLowerCase()
            .includes(trimmedQuery)
        )
      : BRAIN_LOBE_LIST;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={handleClose}
    >
      <div
        className="bg-[#12131d]/95 border border-white/15 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl animate-in slide-in-from-top-10 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-4 border-b border-white/10 flex items-center gap-3">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-white/50 shrink-0"
          >
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            ref={inputRef}
            type="text"
            placeholder="Search memories, entities, or brain regions..."
            value={search}
            onChange={e => handleSearch(e.target.value)}
            className="w-full bg-transparent border-none text-white text-base sm:text-lg focus:outline-none placeholder-white/30"
          />
          <button
            type="button"
            onClick={handleClose}
            className="text-xs border border-white/20 rounded px-1.5 py-0.5 text-white/50 hover:bg-white/10 hover:text-white transition-colors"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-3 space-y-4">
          {/* Jump to Brain Region Quick-Select Grid */}
          {onSelectLobe && matchingLobes.length > 0 && (
            <div data-testid="search-lobe-grid">
              <div className="flex items-center justify-between px-1 mb-2">
                <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/45">
                  Jump to Brain Region
                </span>
                {trimmedQuery.length < 2 && (
                  <button
                    type="button"
                    onClick={() => handleLobeJump(null)}
                    className="text-[10px] font-mono text-cyan-300 hover:text-white px-2 py-0.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
                  >
                    All Regions
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {matchingLobes.map(lobe => (
                  <button
                    key={lobe.id}
                    type="button"
                    onClick={() => handleLobeJump(lobe.id)}
                    className="text-left p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 hover:border-white/25 transition-all flex items-start gap-2.5 cursor-pointer group"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
                      style={{
                        backgroundColor: lobe.color,
                        boxShadow: `0 0 10px ${lobe.color}88`,
                      }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-semibold text-white group-hover:text-cyan-200 transition-colors flex items-center gap-1.5">
                        <span>{lobe.name}</span>
                      </div>
                      <div className="text-[11px] text-white/50 truncate mt-0.5">
                        {lobe.subtitle}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Entity Search Results */}
          {trimmedQuery.length >= 2 && (
            <div className="space-y-1">
              <div className="px-1 mb-1">
                <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/45">
                  Memory Nodes
                </span>
              </div>

              {isSearching && results.length === 0 && (
                <div className="p-4 text-white/50 text-center text-sm">
                  Searching neural pathways...
                </div>
              )}

              {!isSearching && results.length === 0 && (
                <div className="p-4 text-white/50 text-center text-sm">
                  No memory nodes found for &quot;{search}&quot;
                </div>
              )}

              {results.map(entity => (
                <button
                  key={entity.id}
                  type="button"
                  onClick={() => {
                    onSelectNode(entity.id);
                    handleClose();
                  }}
                  className="w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-white/5 text-white flex flex-col gap-1 transition-colors cursor-pointer"
                >
                  <div className="font-medium flex items-center justify-between gap-2">
                    <span className="truncate">{entity.name}</span>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-white/45 bg-white/5 px-2 py-0.5 rounded-full shrink-0">
                      {entity.type}
                    </span>
                  </div>
                  {entity.summary && (
                    <div className="text-xs text-white/50 truncate">
                      {entity.summary}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}

          {trimmedQuery.length < 2 && (
            <div className="px-2 pt-1 text-white/35 text-center text-xs font-mono">
              Type 2+ characters to search memory nodes, or select a lobe above
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
