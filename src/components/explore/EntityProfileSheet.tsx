'use client'

import React, { useEffect, useState } from 'react'
import BottomSheet from '../ui/BottomSheet'
import Link from 'next/link'
import EntityEditModal from '@/components/entity/EntityEditModal'

interface EntityProfileSheetProps {
  entityId: string | null
  isOpen: boolean
  onClose: () => void
}

export default function EntityProfileSheet({ entityId, isOpen, onClose }: EntityProfileSheetProps) {
  const [data, setData] = useState<any>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [reflectionInput, setReflectionInput] = useState('')
  const [savingReflection, setSavingReflection] = useState(false)

  const fetchEntity = () => {
    if (entityId) {
      setIsLoading(true)
      fetch(`/api/entities/${entityId}`)
        .then(res => res.json())
        .then(resData => {
          setData(resData)
          setIsLoading(false)
        })
        .catch(err => {
          console.error(err)
          setIsLoading(false)
        })
    }
  }

  const handleReconsolidate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!entityId || reflectionInput.trim().length < 3 || savingReflection) return
    setSavingReflection(true)
    try {
      const res = await fetch(`/api/graph/node/${entityId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reconsolidate', text: reflectionInput.trim() }),
      })
      if (res.ok) {
        setReflectionInput('')
        fetchEntity()
      }
    } finally {
      setSavingReflection(false)
    }
  }

  useEffect(() => {
    if (isOpen && entityId) {
      fetchEntity()
    } else {
      setData(null)
    }
  }, [isOpen, entityId])

  if (!isOpen) return null

  const entity = data?.entity
  const facts = data?.facts || []
  const edges = data?.edges || []
  const entries = data?.entries || []

  return (
    <>
      <BottomSheet isOpen={isOpen} onClose={onClose} fullHeight>
        <div className="flex flex-col space-y-6 pt-2 pb-8">
          {isLoading ? (
            <div className="space-y-4 py-8 animate-pulse">
              <div className="h-8 bg-white/10 rounded w-1/2"></div>
              <div className="h-4 bg-white/10 rounded w-1/3"></div>
              <div className="h-24 bg-white/10 rounded"></div>
            </div>
          ) : entity ? (
            <>
              <header className="flex flex-wrap justify-between items-start gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono uppercase px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                      {entity.type}
                    </span>
                    {Number(entity.props?.recall_count || 0) > 0 && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                        ⚡ {entity.props.recall_count}× recalled (LTP)
                      </span>
                    )}
                    {entity.props?.affect?.isFlashbulb && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35">
                        🔥 Flashbulb Memory
                      </span>
                    )}
                    {entity.props?.affect?.emotion && entity.props.affect.emotion !== 'neutral' && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-violet-500/15 text-violet-200 border border-violet-400/30">
                        {entity.props.affect.emotion}
                      </span>
                    )}
                  </div>
                  <h2 className="text-3xl font-serif font-bold text-white mt-2">
                    {entity.name}
                  </h2>
                  {entity.aliases && entity.aliases.length > 0 && (
                    <p className="text-xs text-white/50 mt-1 font-mono">
                      Also known as: {entity.aliases.join(', ')}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => setIsEditOpen(true)}
                    className="text-xs px-3.5 py-1.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-500/40 text-indigo-200 transition-colors flex items-center gap-1.5 font-medium"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
                    </svg>
                    Edit / Delete Node
                  </button>
                  <Link 
                    href={`/browse/${entity.id}`}
                    className="text-xs px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                  >
                    Full Page &rarr;
                  </Link>
                </div>
              </header>

            {entity.summary && (
              <section className="bg-white/5 border border-white/10 rounded-xl p-4">
                <p className="text-sm text-white/80 leading-relaxed">{entity.summary}</p>
              </section>
            )}

            {/* Memory Reconsolidation ("Looking Back") */}
            <section className="space-y-3 bg-violet-500/[0.06] border border-violet-400/20 rounded-xl p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-mono uppercase tracking-wider text-violet-300">
                  Memory Reconsolidation · Looking Back
                </h3>
                <span className="text-[10px] font-mono text-white/40">
                  Original memory stays untouched
                </span>
              </div>

              {Array.isArray(entity.props?.perspectives) && entity.props.perspectives.length > 0 ? (
                <div className="space-y-2">
                  {entity.props.perspectives.map((p: any) => (
                    <div
                      key={p.id || p.createdAt}
                      className="bg-black/30 border border-violet-400/20 rounded-lg p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono text-violet-300/75">
                        <span>{new Date(p.createdAt).toLocaleDateString()}</span>
                        {p.mood && p.mood !== 'neutral' && <span>{p.mood}</span>}
                      </div>
                      <p className="text-white/85 leading-relaxed italic">&ldquo;{p.text}&rdquo;</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-white/50">
                  No updated perspectives yet. Add how this memory looks through who you are today.
                </p>
              )}

              <form onSubmit={handleReconsolidate} className="flex gap-2">
                <input
                  type="text"
                  value={reflectionInput}
                  onChange={(e) => setReflectionInput(e.target.value)}
                  placeholder="Looking back today, what does this mean to you now?"
                  className="flex-1 rounded-lg bg-black/40 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-violet-400"
                />
                <button
                  type="submit"
                  disabled={savingReflection || reflectionInput.trim().length < 3}
                  className="px-3.5 py-2 rounded-lg text-xs font-mono bg-violet-500/25 hover:bg-violet-500/35 border border-violet-400/40 text-violet-100 disabled:opacity-40 transition-colors shrink-0"
                >
                  {savingReflection ? 'Saving…' : 'Save Layer'}
                </button>
              </form>
            </section>

            {/* Facts */}
            {facts.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-white/60">Grounded Facts</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {facts.map((f: any) => (
                    <div key={f.id} className="bg-white/5 border border-white/5 rounded-lg p-3 text-sm">
                      <span className="text-white/40 font-mono text-xs block">{f.key}</span>
                      <span className="text-white font-medium">{f.value}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Belief Evolution / Superseded Fact History */}
            {data?.fact_history && data.fact_history.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-amber-300/80">
                  Belief Evolution (Past Truths)
                </h3>
                <div className="space-y-1.5">
                  {data.fact_history.map((fh: any) => (
                    <div key={fh.id} className="bg-amber-500/5 border border-amber-500/15 rounded-lg p-2.5 text-xs flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-white/40 font-mono mr-2">{fh.key}:</span>
                        <span className="text-white/60 line-through">{fh.value}</span>
                      </div>
                      <span className="text-[10px] font-mono text-amber-400/70 shrink-0">
                        superseded {new Date(fh.invalidated_at).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Model-Audited Sentiment Grounding */}
            {data?.sentiment_scores && data.sentiment_scores.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-white/60">
                  ML Sentiment Grounding (Audited Evidence)
                </h3>
                <div className="space-y-1.5">
                  {data.sentiment_scores.map((s: any, idx: number) => (
                    <div key={idx} className="bg-white/5 border border-white/10 rounded-lg p-2.5 text-xs flex items-center justify-between gap-3">
                      <span className="text-white/80 italic truncate">"{s.clause}"</span>
                      <span className={`px-2 py-0.5 rounded font-mono font-medium shrink-0 ${
                        s.label === 'POSITIVE' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                      }`}>
                        {(s.score * 100).toFixed(1)}% {s.label}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Connections */}
            {edges.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-white/60">
                  Connections ({edges.length})
                </h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {edges.map((e: any) => (
                    <div key={e.id} className="bg-white/5 border border-white/5 rounded-lg px-3 py-2 text-sm flex items-center justify-between">
                      <span className="text-indigo-400 font-mono text-xs">{e.relation.replace(/_/g, ' ')}</span>
                      {e.props?.rating_10 && (
                        <span className="text-amber-400 text-xs font-mono">★ {e.props.rating_10}/10</span>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Source entries */}
            {entries.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-white/60">
                  Source Memories ({entries.length})
                </h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {entries.map((entry: any) => (
                    <div key={entry.id} className="bg-white/5 border border-white/5 rounded-lg p-3 text-xs text-white/70 space-y-1">
                      <div className="font-mono text-white/40">
                        {entry.event_date || new Date(entry.entered_at).toLocaleDateString()}
                      </div>
                      <p className="line-clamp-2 italic">"{entry.raw_text}"</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        ) : (
          <p className="text-white/50 text-sm py-8 text-center">Entity details could not be loaded.</p>
        )}
      </div>
    </BottomSheet>

    {entity && (
      <EntityEditModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        entity={entity}
        onSuccess={(action) => {
          if (action === 'deleted') {
            onClose();
            window.location.reload();
          } else {
            fetchEntity();
          }
        }}
      />
    )}
  </>
  )
}
