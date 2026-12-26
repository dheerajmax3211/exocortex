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
              <div className="h-8 bg-ink/10 rounded w-1/2"></div>
              <div className="h-4 bg-ink/10 rounded w-1/3"></div>
              <div className="h-24 bg-ink/10 rounded"></div>
            </div>
          ) : entity ? (
            <>
              <header className="flex flex-wrap justify-between items-start gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs px-2 py-0.5 rounded bg-accent/20 text-accent border border-accent/30">
                      {entity.type}
                    </span>
                    {Number(entity.props?.recall_count || 0) > 0 && (
                      <span className="text-xs px-2 py-0.5 rounded bg-accent/15 text-accent border border-accent/30">
                        {entity.props.recall_count}× recalled (LTP)
                      </span>
                    )}
                    {entity.props?.affect?.isFlashbulb && (
                      <span className="text-xs px-2 py-0.5 rounded bg-warn/20 text-warn border border-warn/35">
                        A vivid memory
                      </span>
                    )}
                    {entity.props?.affect?.emotion && entity.props.affect.emotion !== 'neutral' && (
                      <span className="text-xs px-2 py-0.5 rounded bg-accent/15 text-accent border border-accent/30">
                        {entity.props.affect.emotion}
                      </span>
                    )}
                  </div>
                  <h2 className="text-3xl font-serif text-ink mt-2">
                    {entity.name}
                  </h2>
                  {entity.aliases && entity.aliases.length > 0 && (
                    <p className="text-xs text-soft mt-1">
                      Also known as: {entity.aliases.join(', ')}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => setIsEditOpen(true)}
                    className="text-xs px-3.5 py-1.5 rounded-lg bg-accent/30 hover:bg-accent/50 border border-accent/40 text-accent transition-colors flex items-center gap-1.5 font-medium"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
                    </svg>
                    Edit
                  </button>
                  <Link 
                    href={`/browse/${entity.id}`}
                    className="text-xs px-3 py-1.5 rounded-lg bg-ink/10 hover:bg-ink/20 text-ink transition-colors"
                  >
                    Open its page
                  </Link>
                </div>
              </header>

            {entity.summary && (
              <section className="bg-ink/5 border border-ink/20 rounded-xl p-4">
                <p className="text-sm text-ink leading-relaxed">{entity.summary}</p>
              </section>
            )}

            {/* Memory Reconsolidation ("Looking Back") */}
            <section className="space-y-3 bg-accent/[0.06] border border-accent/20 rounded-xl p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs text-accent">
                  Looking back
                </h3>
                <span className="text-xs text-soft">
                  What you first wrote never changes
                </span>
              </div>

              {Array.isArray(entity.props?.perspectives) && entity.props.perspectives.length > 0 ? (
                <div className="space-y-2">
                  {entity.props.perspectives.map((p: any) => (
                    <div
                      key={p.id || p.createdAt}
                      className="bg-paper/30 border border-accent/20 rounded-lg p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs text-accent">
                        <span>{new Date(p.createdAt).toLocaleDateString()}</span>
                        {p.mood && p.mood !== 'neutral' && <span>{p.mood}</span>}
                      </div>
                      <p className="text-ink leading-relaxed italic">&ldquo;{p.text}&rdquo;</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-soft">
                  You have not looked back at this yet.
                </p>
              )}

              <form onSubmit={handleReconsolidate} className="flex gap-2">
                <input
                  type="text"
                  value={reflectionInput}
                  onChange={(e) => setReflectionInput(e.target.value)}
                  placeholder="Looking back today, what does this mean to you now?"
                  className="flex-1 rounded-lg bg-paper/40 border border-ink/20 px-3 py-2 text-xs text-ink placeholder:text-soft focus:outline-none focus:border-accent"
                />
                <button
                  type="submit"
                  disabled={savingReflection || reflectionInput.trim().length < 3}
                  className="px-3.5 py-2 rounded-lg text-xs bg-accent/25 hover:bg-accent/35 border border-accent/40 text-accent disabled:opacity-40 transition-colors shrink-0"
                >
                  {savingReflection ? 'Saving…' : 'Save Layer'}
                </button>
              </form>
            </section>

            {/* Facts */}
            {facts.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs text-soft">What you wrote down</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {facts.map((f: any) => (
                    <div key={f.id} className="bg-ink/5 border border-ink/20 rounded-lg p-3 text-sm">
                      <span className="text-soft text-xs block">{f.key}</span>
                      <span className="text-ink font-medium">{f.value}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Belief Evolution / Superseded Fact History */}
            {data?.fact_history && data.fact_history.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs text-warn">
                  What used to be true
                </h3>
                <div className="space-y-1.5">
                  {data.fact_history.map((fh: any) => (
                    <div key={fh.id} className="bg-warn/5 border border-warn/15 rounded-lg p-2.5 text-xs flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-soft mr-2">{fh.key}:</span>
                        <span className="text-soft line-through">{fh.value}</span>
                      </div>
                      <span className="text-xs text-warn shrink-0">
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
                <h3 className="text-xs text-soft">
                  How you felt about it
                </h3>
                <div className="space-y-1.5">
                  {data.sentiment_scores.map((s: any, idx: number) => (
                    <div key={idx} className="bg-ink/5 border border-ink/20 rounded-lg p-2.5 text-xs flex items-center justify-between gap-3">
                      <span className="text-ink italic truncate">"{s.clause}"</span>
                      <span className={`px-2 py-0.5 rounded font-medium shrink-0 ${
                        s.label === 'POSITIVE' ? 'bg-good/20 text-good border border-good/30' : 'bg-bad/20 text-bad border border-bad/30'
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
                <h3 className="text-xs text-soft">
                  Connections ({edges.length})
                </h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {edges.map((e: any) => (
                    <div key={e.id} className="bg-ink/5 border border-ink/20 rounded-lg px-3 py-2 text-sm flex items-center justify-between">
                      <span className="text-accent text-xs">{e.relation.replace(/_/g, ' ')}</span>
                      {e.props?.rating_10 && (
                        <span className="text-warn text-xs">{e.props.rating_10} out of 10</span>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Source entries */}
            {entries.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs text-soft">
                  Source Memories ({entries.length})
                </h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {entries.map((entry: any) => (
                    <div key={entry.id} className="bg-ink/5 border border-ink/20 rounded-lg p-3 text-xs text-ink space-y-1">
                      <div className="text-soft">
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
          <p className="text-soft text-sm py-8 text-center">This could not be opened.</p>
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
