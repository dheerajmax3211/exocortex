'use client'

import { useState } from 'react'
import BottomSheet from '../ui/BottomSheet'

interface ReviewSheetProps {
  isOpen: boolean
  onClose: () => void
  data: any
  onEdit: () => void
}

const TYPE_COLORS: Record<string, string> = {
  person: 'bg-accent/20 text-accent border-accent/30',
  place: 'bg-good/20 text-good border-good/30',
  restaurant: 'bg-warn/20 text-warn border-warn/30',
  dish: 'bg-bad/20 text-bad border-bad/30',
  movie: 'bg-accent/20 text-accent border-accent/30',
  show: 'bg-accent/20 text-accent border-accent/30',
  book: 'bg-warn/20 text-warn border-warn/30',
  period: 'bg-bad/20 text-bad border-bad/30',
  event: 'bg-accent/20 text-accent border-accent/30',
  org: 'bg-accent/20 text-accent border-accent/30',
  school: 'bg-accent/20 text-accent border-accent/30',
  item: 'bg-warn/20 text-warn border-warn/30',
  other: 'bg-ink/10 text-soft border-ink/20'
}

export default function ReviewSheet({ isOpen, onClose, data, onEdit }: ReviewSheetProps) {
  const [isSaving, setIsSaving] = useState(false)
  
  const extraction = data?.extraction || data || {}
  const entryId = data?.entry_id
  const candidates = data?.candidates || []

  // Local state to allow resolving ambiguous entity matches
  const [entityMatches, setEntityMatches] = useState<Record<string, string | null>>(() => {
    const initial: Record<string, string | null> = {}
    for (const ent of extraction.entities || []) {
      if (ent.match?.existing_id) {
        initial[ent.temp_id] = ent.match.existing_id
      }
    }
    return initial
  })

  const eventDateFormatted = extraction.event_date || new Date().toISOString().split('T')[0]

  const handleSave = async () => {
    setIsSaving(true)
    try {
      // Map entities with user-selected matches
      const resolvedEntities = (extraction.entities || []).map((ent: any) => ({
        ...ent,
        match: entityMatches[ent.temp_id] 
          ? { existing_id: entityMatches[ent.temp_id], confidence: 1.0 }
          : ent.match
      }))

      const payload = {
        entry_id: entryId,
        entities: resolvedEntities,
        edges: extraction.edges || [],
        facts: extraction.facts || [],
        event_date: extraction.event_date || null
      }

      const res = await fetch('/api/ingest/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      if (!res.ok) {
        throw new Error('Failed to commit memory')
      }

      onClose()
      // Refresh home graph view
      window.location.reload()
    } catch (err) {
      console.error('Commit failed:', err)
      alert('Could not save memory. Please check console.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} fullHeight>
      <div className="flex flex-col space-y-6 pt-2 pb-8">
        <header>
          <p className="text-base text-soft">Filed under: {eventDateFormatted}</p>
          <h2 className="text-2xl font-serif mt-1 text-ink">Is this right?</h2>
        </header>

        {/* Entities Section */}
        <section className="space-y-3">
          <h3 className="text-sm text-soft">
            Entities Extracted ({extraction.entities?.length || 0})
          </h3>
          <div className="flex flex-wrap gap-2">
            {extraction.entities?.map((entity: any) => {
              const colorClass = TYPE_COLORS[entity.type] || TYPE_COLORS.other
              const isMatched = !!entityMatches[entity.temp_id] || (entity.match?.existing_id && entity.match?.confidence > 0.8)
              
              // Find matching candidates for ambiguous picker
              const potentialMatches = candidates.filter((c: any) => 
                c.name.toLowerCase().includes(entity.name.toLowerCase()) || 
                entity.name.toLowerCase().includes(c.name.toLowerCase())
              )

              return (
                <div 
                  key={entity.temp_id} 
                  className={`px-3 py-1.5 rounded-lg text-base font-medium border flex items-center gap-2 ${colorClass}`}
                >
                  <span>{entity.name}</span>
                  <span className="text-sm opacity-70">({entity.type})</span>
                  {isMatched && (
                    <span className="text-sm bg-good/20 text-good px-1.5 py-0.5 rounded">
                      matched
                    </span>
                  )}
                  {potentialMatches.length > 1 && (
                    <select
                      value={entityMatches[entity.temp_id] || ''}
                      onChange={(e) => {
                        const val = e.target.value
                        setEntityMatches(prev => ({ ...prev, [entity.temp_id]: val || null }))
                      }}
                      className="bg-paper text-sm text-ink border border-ink/20 rounded px-1 py-0.5 ml-1"
                    >
                      <option value="">Someone or something new</option>
                      {potentialMatches.map((cand: any) => (
                        <option key={cand.id} value={cand.id}>
                          Link to: {cand.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        {/* Connections / Edges Section */}
        <section className="space-y-3">
          <h3 className="text-sm text-soft">
            Connections & Opinions ({extraction.edges?.length || 0})
          </h3>
          <ul className="space-y-2">
            {extraction.edges?.map((edge: any, i: number) => {
              const srcEnt = extraction.entities?.find((e: any) => e.temp_id === edge.src_temp_id)?.name || 'Source'
              const dstEnt = extraction.entities?.find((e: any) => e.temp_id === edge.dst_temp_id)?.name || 'Target'
              const rating = edge.props?.rating_10 ? `${edge.props.rating_10} out of 10` : null
              const sentiment = edge.props?.sentiment ? `[${edge.props.sentiment}]` : null
              const quote = edge.props?.quote ? `"${edge.props.quote}"` : null

              return (
                <li key={i} className="text-base px-4 py-2.5 rounded-xl bg-ink/5 border border-ink/20 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{srcEnt}</span>
                    <span className="text-sm text-accent">-- {edge.relation} --&gt;</span>
                    <span className="font-medium text-ink">{dstEnt}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    {rating && <span className="text-warn">{rating}</span>}
                    {sentiment && <span className="text-soft">{sentiment}</span>}
                    {quote && <span className="text-soft italic">{quote}</span>}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        {/* Facts & Attributes Section */}
        {extraction.facts?.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm text-soft">
              Grounded Facts & Attributes ({extraction.facts.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {extraction.facts.map((fact: any, i: number) => {
                const entName = extraction.entities?.find((e: any) => e.temp_id === fact.entity_temp_id)?.name || 'You'
                return (
                  <div key={i} className="text-sm p-3 rounded-xl bg-ink/5 border border-ink/20 flex flex-col gap-1">
                    <div className="flex items-center justify-between text-soft text-sm">
                      <span className="text-accent font-semibold">{fact.key.replace(/_/g, ' ').toUpperCase()}</span>
                      <span className="truncate max-w-[120px] text-soft">{entName}</span>
                    </div>
                    <div className="text-ink font-medium leading-relaxed">{fact.value}</div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* Clarifying Questions from LLM */}
        {extraction.questions?.length > 0 && (
          <section className="space-y-3 p-4 rounded-xl bg-warn/10 border border-warn/20">
            <h3 className="text-sm text-warn font-semibold">
              Please check
            </h3>
            <ul className="space-y-1">
              {extraction.questions.map((q: string, i: number) => (
                <li key={i} className="text-base text-warn">
                  • {q}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-3 pt-4 border-t border-ink/20 mt-auto">
          <button 
            onClick={handleSave} 
            disabled={isSaving}
            className="flex-1 px-4 py-3 rounded-xl bg-accent hover:bg-accent text-paper font-medium transition-colors"
          >
            {isSaving ? 'Saving to Graph...' : 'Save to Memory'}
          </button>
          <button 
            onClick={onEdit} 
            disabled={isSaving}
            className="px-4 py-3 rounded-xl border border-ink/20 text-ink hover:bg-ink/5 font-medium transition-colors"
          >
            Edit
          </button>
          <button 
            onClick={onClose} 
            disabled={isSaving}
            className="px-4 py-3 rounded-xl bg-bad/10 text-bad hover:bg-bad/20 font-medium transition-colors"
          >
            Discard
          </button>
        </div>
      </div>
    </BottomSheet>
  )
}
