'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import calm from '@/components/calm/calm.module.css'
import ToolPage from '@/components/calm/ToolPage'
import { getLocalEntitiesPayload, isLocalFirstMode } from '@/lib/local-runtime/local-brain-client'

interface Item { id: string; name: string; type: string; summary?: string | null }

const KINDS = [['All', 'Everything'], ['Person', 'People'], ['Place', 'Places'], ['Organization', 'Groups'], ['Event', 'Events'], ['Concept', 'Ideas']] as const

async function find(kind: string, words: string): Promise<Item[]> {
  if (isLocalFirstMode()) return getLocalEntitiesPayload(kind, words)
  const query = new URLSearchParams()
  if (kind !== 'All') query.set('type', kind)
  if (words) query.set('search', words)
  const res = await fetch(`/api/entities?${query}`)
  if (!res.ok) throw new Error(`Entities answered ${res.status}`)
  const data = await res.json()
  return Array.isArray(data) ? data : data.entities ?? data.data ?? []
}

export default function BrowsePage() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [kind, setKind] = useState('All')
  const [words, setWords] = useState('')

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      find(kind, words.trim()).then(
        (found) => { if (current) { setItems(found.filter((item) => item.name !== 'Me')); setFailed(false) } },
        (e) => { console.error(e); if (current) setFailed(true) },
      )
    }, 300)
    return () => { current = false; clearTimeout(timer) }
  }, [kind, words])

  return (
    <ToolPage wide title="People and places" about="Everyone and everywhere found in your memories.">
      <input type="search" className={`${calm.field} max-w-xl`} aria-label="Find a name" placeholder="Find a name" value={words} onChange={(e) => setWords(e.target.value)} />
      <div className="mt-4 flex flex-wrap gap-x-6" role="group" aria-label="What to show">
        {KINDS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className={`min-h-11 cursor-pointer underline-offset-8 ${kind === value ? 'font-bold underline decoration-[3px] decoration-[var(--rule)]' : 'text-soft hover:text-ink'}`}>{label}</button>
        ))}
      </div>

      {failed && <p role="alert" className={calm.error}>They could not be opened just now. Check your connection and try again.</p>}
      {!items && !failed && <p role="status" className="mt-8">Opening your memories.</p>}
      {items?.length === 0 && !failed && <p className="mt-8">{words || kind !== 'All' ? 'Nothing here matches that.' : <>Names appear here as you write. <Link href="/memories" className={calm.link}>Write a memory</Link></>}</p>}
      {!failed && <ul className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {items?.map((item) => (
          <li key={item.id}>
            <Link href={`/browse/${item.id}`} className="font-serif text-2xl underline decoration-transparent decoration-[3px] underline-offset-4 hover:decoration-[var(--rule)]">{item.name}</Link>
            {item.summary && <p className="mt-1 line-clamp-3 text-soft">{item.summary}</p>}
          </li>
        ))}
      </ul>}
    </ToolPage>
  )
}
