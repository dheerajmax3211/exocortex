'use client';

import React from 'react';
import { BRAIN_LOBES, BrainLobeId } from '@/lib/graph/neural-atlas';

export interface LobeNodeItem {
  id: string;
  name: string;
  type: string;
  summary?: string;
  brainLobe?: BrainLobeId;
  isUser?: boolean;
  isDomainHub?: boolean;
  isCategory?: boolean;
  isTension?: boolean;
  tensionHeadline?: string;
  connectionCount?: number;
  startDate?: string;
  createdAt?: string;
}

interface LobeTelemetryCardProps {
  lobeId: BrainLobeId | null;
  nodes: LobeNodeItem[];
  hasLensBar?: boolean;
  onClose: () => void;
  onSelectNode: (node: LobeNodeItem) => void;
  onReliveLobe?: () => void;
}

export default function LobeTelemetryCard({
  lobeId,
  nodes,
  hasLensBar = false,
  onClose,
  onSelectNode,
  onReliveLobe,
}: LobeTelemetryCardProps) {
  if (!lobeId) return null;

  const lobe = BRAIN_LOBES[lobeId];
  if (!lobe) return null;

  const lobeNodes = nodes.filter(
    (n) => n.brainLobe === lobeId && !n.isUser && !n.isDomainHub && !n.isCategory
  );
  const tensionNodes = lobeNodes.filter((n) => n.isTension);

  const topNodes = [...lobeNodes]
    .sort((a, b) => {
      if (Boolean(a.isTension) !== Boolean(b.isTension)) return a.isTension ? -1 : 1;
      return (b.connectionCount || 0) - (a.connectionCount || 0);
    })
    .slice(0, 6);

  return (
    <div className={`fixed ${hasLensBar ? 'top-36' : 'top-20'} right-6 z-20 w-72 sm:w-80 pointer-events-auto animate-in fade-in slide-in-from-right-4 duration-300`}>
      <div
        className="bg-[#090b14]/85 backdrop-blur-2xl border rounded-2xl p-4 text-white shadow-[0_16px_48px_rgba(0,0,0,0.75)]"
        style={{ borderColor: `${lobe.color}40` }}
      >
        <div className="flex items-start justify-between gap-2 mb-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 animate-pulse"
                style={{ backgroundColor: lobe.color, boxShadow: `0 0 10px ${lobe.color}` }}
              />
              <span className="font-mono text-[10px] tracking-[0.18em] uppercase text-white/60">
                {lobe.shortLabel}
              </span>
            </div>
            <h3 className="text-base font-serif font-bold text-white mt-1 truncate">
              {lobe.name}
            </h3>
            <p className="text-[11px] text-white/55 leading-snug">{lobe.subtitle}</p>
          </div>
          <button
            onClick={onClose}
            className="text-white/40 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors text-xs"
            aria-label="Close lobe telemetry"
          >
            ✕
          </button>
        </div>

        {/* Live Telemetry Counters */}
        <div className="grid grid-cols-2 gap-2 my-3">
          <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
            <div className="text-[10px] font-mono uppercase text-white/45">Memories</div>
            <div className="text-lg font-mono font-bold text-white">{lobeNodes.length}</div>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
            <div className="text-[10px] font-mono uppercase text-white/45">Tensions</div>
            <div
              className={`text-lg font-mono font-bold ${
                tensionNodes.length > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {tensionNodes.length}
            </div>
          </div>
        </div>

        {/* Top Entities inside this Lobe */}
        {topNodes.length > 0 ? (
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-white/45">
              Active Nodes in Lobe
            </div>
            <div className="flex flex-wrap gap-1.5">
              {topNodes.map((n) => (
                <button
                  key={n.id}
                  onClick={() => onSelectNode(n)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-mono border transition-all truncate max-w-full ${
                    n.isTension
                      ? 'bg-rose-500/15 border-rose-500/35 text-rose-200 hover:bg-rose-500/25'
                      : 'bg-white/5 border-white/10 text-white/80 hover:text-white hover:border-cyan-400/50 hover:bg-cyan-500/10'
                  }`}
                  title={n.summary || n.name}
                >
                  {n.isTension ? '⚡ ' : ''}
                  {n.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-white/45 italic">No leaf memories mapped to this lobe yet.</p>
        )}

        {onReliveLobe && lobeNodes.length > 0 && (
          <button
            onClick={onReliveLobe}
            className="mt-3.5 w-full py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 font-mono text-xs tracking-wider transition-all flex items-center justify-center gap-1.5"
          >
            <span>✦</span>
            <span>Relive {lobe.name}</span>
          </button>
        )}
      </div>
    </div>
  );
}
