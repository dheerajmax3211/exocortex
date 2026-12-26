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
        className="bg-field border rounded-2xl p-4 text-ink"
        style={{ borderColor: `${lobe.color}40` }}
      >
        <div className="flex items-start justify-between gap-2 mb-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 animate-pulse"
                style={{ backgroundColor: lobe.color, boxShadow: `0 0 10px ${lobe.color}` }}
              />
              <span className="text-xs text-soft">
                {lobe.shortLabel}
              </span>
            </div>
            <h3 className="text-base font-serif text-ink mt-1 truncate">
              {lobe.name}
            </h3>
            <p className="text-xs text-soft">{lobe.subtitle}</p>
          </div>
          <button
            onClick={onClose}
            className="text-soft hover:text-ink p-1 rounded-lg hover:bg-ink/10 transition-colors text-xs"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Live Telemetry Counters */}
        <div className="grid grid-cols-2 gap-2 my-3">
          <div className="bg-ink/5 border border-ink/20 rounded-xl px-3 py-2">
            <div className="text-xs text-soft">Memories</div>
            <div className="text-lg font-bold text-ink">{lobeNodes.length}</div>
          </div>
          <div className="bg-ink/5 border border-ink/20 rounded-xl px-3 py-2">
            <div className="text-xs text-soft">Pulling two ways</div>
            <div
              className={`text-lg font-bold ${
                tensionNodes.length > 0 ? 'text-bad' : 'text-good'
              }`}
            >
              {tensionNodes.length}
            </div>
          </div>
        </div>

        {/* Top Entities inside this Lobe */}
        {topNodes.length > 0 ? (
          <div className="space-y-1.5">
            <div className="text-xs text-soft">
              What is here
            </div>
            <div className="flex flex-wrap gap-1.5">
              {topNodes.map((n) => (
                <button
                  key={n.id}
                  onClick={() => onSelectNode(n)}
                  className={`px-2.5 py-1 rounded-lg text-xs border transition-all truncate max-w-full ${
                    n.isTension
                      ? 'bg-bad/15 border-bad/35 text-bad hover:bg-bad/25'
                      : 'bg-ink/5 border-ink/20 text-ink hover:text-ink hover:border-accent/50 hover:bg-accent/10'
                  }`}
                  title={n.summary || n.name}
                >
                  {n.isTension ? '' : ''}
                  {n.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-soft italic">Nothing is here yet.</p>
        )}

        {onReliveLobe && lobeNodes.length > 0 && (
          <button
            onClick={onReliveLobe}
            className="mt-3.5 w-full py-2 rounded-xl bg-accent/15 hover:bg-accent/25 border border-accent/35 text-accent text-xs transition-all flex items-center justify-center gap-1.5"
          >
            <span></span>
            <span>Relive {lobe.name}</span>
          </button>
        )}
      </div>
    </div>
  );
}
