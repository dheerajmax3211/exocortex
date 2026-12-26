'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import calm from '@/components/calm/calm.module.css'
import { getLocalTimelinePayload, isLocalFirstMode } from '@/lib/local-runtime/local-brain-client'
import { whenItWas } from '@/lib/memory-return'
import { voicesKept } from '@/lib/brain'
import EntryView, { type Entry } from './EntryView'
import css from './timeline.module.css'

/** Groups memories under the date as the person gave it: a day, a month or only a year. */
function asDays(byDate: Record<string, Entry[]>): Array<[string, Entry[]]> {
  return Object.entries(byDate).flatMap(([date, entries]) => {
    const groups = new Map<string, Entry[]>()
    for (const e of entries) {
      const when = whenItWas(date, undefined, e.text_content)
      groups.set(when, [...(groups.get(when) ?? []), e])
    }
    return [...groups]
  })
}

type ByDate = Record<string, Entry[]>
const PAGE = 100
async function readPage(search: string, page: number): Promise<{ byDate: ByDate; more: boolean }> {
  if (isLocalFirstMode()) return { byDate: (await getLocalTimelinePayload(search)).entriesByDate, more: false }
  const res = await fetch(`/api/timeline?limit=${PAGE}&page=${page}${search ? `&search=${encodeURIComponent(search)}` : ''}`)
  if (!res.ok) throw new Error(`Timeline answered ${res.status}`)
  const { entriesByDate, meta } = await res.json()
  return { byDate: entriesByDate ?? {}, more: page < (meta?.totalPages ?? 0) }
}

/** One day can be split over two pages. */
function joined(a: ByDate, b: ByDate): ByDate {
  const all = { ...a }
  for (const [date, entries] of Object.entries(b)) {
    const here = new Set(all[date]?.map((e) => e.id))
    all[date] = [...(all[date] ?? []), ...entries.filter((e) => !here.has(e.id))]
  }
  return all
}

export default function Timeline() {
  const [byDate, setByDate] = useState<ByDate | null>(null)
  const [older, setOlder] = useState<number | null>(null)
  const [fetching, setFetching] = useState(false)
  const asked = useRef(0)
  const [failed, setFailed] = useState(false)
  const [search, setSearch] = useState('')
  const [typed, setTyped] = useState('')
  const [voices, setVoices] = useState<Set<string>>(new Set())

  const show = useCallback((words: string) => {
    setSearch(words)
    setTyped(words)
    window.history.replaceState(null, '', words ? `/timeline?search=${encodeURIComponent(words)}` : '/timeline')
    const turn = ++asked.current
    readPage(words, 1).then((p) => {
      if (turn !== asked.current) return
      setByDate(p.byDate)
      setOlder(p.more ? 2 : null)
      setFailed(false)
    }, () => { if (turn === asked.current) setFailed(true) })
  }, [])
  const showOlder = async () => {
    if (!older) return
    const turn = asked.current
    setFetching(true)
    try {
      const p = await readPage(search, older)
      if (turn !== asked.current) return
      setByDate((d) => joined(d ?? {}, p.byDate))
      setOlder(p.more ? older + 1 : null)
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setFetching(false)
    }
  }
  const days = byDate && asDays(byDate)
  useEffect(() => { voicesKept().then(setVoices, (e) => console.error('Recordings could not be listed:', e)) }, [])
  useEffect(() => show(new URLSearchParams(window.location.search).get('search') ?? ''), [show])

  return (
    <main className={`${calm.column} ${calm.clear}`}>
      <header className={css.top}>
        <h1 className={calm.heading}>Every memory</h1>
        <form className={css.find} role="search" onSubmit={(e) => { e.preventDefault(); show(typed.trim()) }}>
          <input type="search" className={calm.field} aria-label="Find a word, a name or a place" placeholder="A word, a name, a place" value={typed} onChange={(e) => setTyped(e.target.value)} />
          <button type="submit" className={calm.primary}>Find</button>
        </form>
      </header>

      {search && <p role="status">Memories with “{search}”. <button type="button" className={calm.link} onClick={() => show('')}>Show every memory</button></p>}
      {failed && <p role="alert" className={calm.error}>Your memories could not be opened just now. <button type="button" className={calm.link} onClick={() => show(search)}>Try again</button></p>}
      {!days && !failed && <p role="status" className={css.state}>Opening your memories.</p>}
      {days?.length === 0 && !failed && (
        <p className={css.state}>{search ? 'No memory has those words.' : <>Nothing is kept here yet. <Link href="/memories" className={calm.link}>Write the first one</Link></>}</p>
      )}

      {days?.map(([when, entries]) => (
        <section key={`${when} ${entries[0].id}`} className={css.day}>
          <h2 className={calm.heading}>{when}</h2>
          <div className={css.entries}>
            {entries.map((e) => <EntryView key={`${e.id} ${e.text_content}`} entry={e} hasVoice={voices.has(e.id)} onName={(name) => { show(name); window.scrollTo(0, 0) }} onChanged={() => show(search)} />)}
          </div>
        </section>
      ))}
      {older && <button type="button" className={calm.secondary} disabled={fetching} onClick={showOlder}>{fetching ? 'Finding older memories' : 'Show older memories'}</button>}
    </main>
  )
}
