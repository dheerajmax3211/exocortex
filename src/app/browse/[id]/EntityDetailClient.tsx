'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import calm from '@/components/calm/calm.module.css'
import { whenItWas } from '@/lib/memory-return'
import EntityEditModal from '@/components/entity/EntityEditModal'
import EntityMergeModal from '@/components/entity/EntityMergeModal'
import { getLocalEntityDetail } from '@/lib/local-runtime/local-brain-client'

interface EntityDetailClientProps {
  localEntityId?: string
  entity: any
  facts: any[]
  edges: any[]
  entries: any[]
}

export default function EntityDetailClient({
  localEntityId,
  entity: initialEntity,
  facts: initialFacts,
  edges: initialEdges,
  entries: initialEntries,
}: EntityDetailClientProps) {
  const [entity, setEntity] = useState<any>(initialEntity)
  const [facts, setFacts] = useState<any[]>(initialFacts || [])
  const [edges, setEdges] = useState<any[]>(initialEdges || [])
  const [entries, setEntries] = useState<any[]>(initialEntries || [])
  const [isLocalLoaded, setIsLocalLoaded] = useState(false)
  const [loadingLocal, setLoadingLocal] = useState(!initialEntity && Boolean(localEntityId))
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isMergeOpen, setIsMergeOpen] = useState(false)

  useEffect(() => {
    if (initialEntity || !localEntityId) return
    let cancelled = false
    setLoadingLocal(true)
    getLocalEntityDetail(localEntityId)
      .then((res) => {
        if (cancelled) return
        if (res) {
          setEntity(res.entity)
          setFacts(res.facts)
          setEdges(res.edges)
          setEntries(res.entries)
          setIsLocalLoaded(true)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingLocal(false)
      })
    return () => {
      cancelled = true
    }
  }, [initialEntity, localEntityId])

  if (loadingLocal) {
    return (
      <div className="w-full py-20 text-center text-soft text-base">
        Opening this.
      </div>
    )
  }

  if (!entity) {
    return (
      <div className="w-full py-20 text-center space-y-4">
        <h1 className="text-xl font-serif text-ink">This is not here</h1>
        <p className="text-base text-soft">
          It may have been removed, or it is kept somewhere else.
        </p>
        <Link
          href="/browse"
          className="inline-flex px-4 py-2 rounded-xl bg-ink/10 hover:bg-ink/20 text-sm text-ink"
        >People and places
        </Link>
      </div>
    )
  }

  // The map's own groups ("People & Relationships") are not memories.
  const connections = edges
    .map((e) => {
      const other = e.dst?.name === entity.name ? e.src : e.dst
      const otherId = e.dst?.name === entity.name ? e.src_id || e.src : e.dst_id || e.dst
      return { id: e.id, name: other?.name, otherId, relation: e.relation, rating: e.props?.rating_10, group: other?.name === 'Me' || other?.props?.is_domain_hub || other?.props?.is_category }
    })
    .filter((c) => c.name && !c.group && c.relation !== 'contains')

  return (
    <div className="grid gap-12 pt-8">
      <header className="grid gap-3 justify-items-start">
        <Link href="/browse" className={calm.link}>Back to people and places</Link>
        <h1 className={calm.heading}>{entity.name}</h1>
        {entity.aliases?.length > 0 && <p className="text-soft">Also called {entity.aliases.join(', ')}</p>}
        {entity.summary && !entries.some((e) => e.raw_text === entity.summary) && <p>{entity.summary}</p>}
        <div className="flex flex-wrap gap-3 mt-2">
          <Link href={`/explore?focus=${entity.id}`} className={calm.secondary}>See it on the map</Link>
          {!isLocalLoaded && (
            <>
              <button type="button" onClick={() => setIsEditOpen(true)} className={calm.secondary}>Edit</button>
              <button type="button" onClick={() => setIsMergeOpen(true)} className={calm.secondary}>Join with another</button>
            </>
          )}
        </div>
      </header>

      {entries.length > 0 && (
        <section className="grid gap-5">
          <h2 className={calm.heading}>Your memories</h2>
          {entries.map((entry) => (
            <figure key={entry.id} className={calm.memory}>
              <blockquote>{entry.raw_text}</blockquote>
              <figcaption>{whenItWas(String(entry.event_date || entry.entered_at || ''), undefined, entry.raw_text)}</figcaption>
            </figure>
          ))}
        </section>
      )}

      {facts.length > 0 && (
        <section className="grid gap-4">
          <h2 className={calm.heading}>What you wrote down</h2>
          <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-4">
            {facts.map((fact) => (
              <div key={fact.id}>
                <dt className="text-soft">{String(fact.key).replace(/_/g, ' ')}</dt>
                <dd className="font-bold">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {connections.length > 0 && (
        <section className="grid gap-4">
          <h2 className={calm.heading}>Connected to</h2>
          <p className="flex flex-wrap gap-x-6 gap-y-2">
            {connections.map((c) => (
              <span key={c.id}>
                <Link href={`/browse/${c.otherId}`} className={calm.link}>{c.name}</Link>
                {c.rating && <span className="text-soft"> {c.rating} out of 10</span>}
              </span>
            ))}
          </p>
        </section>
      )}

      {/* Edit Modal */}
      <EntityEditModal 
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        entity={entity}
        onSuccess={(action) => {
          if (action === 'deleted') {
            window.location.href = '/browse'
          } else {
            window.location.reload()
          }
        }}
      />

      {/* Merge Modal */}
      <EntityMergeModal 
        isOpen={isMergeOpen}
        onClose={() => setIsMergeOpen(false)}
        primaryEntity={{ id: entity.id, name: entity.name }}
      />
    </div>
  )
}
