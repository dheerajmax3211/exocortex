'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import HearIt from '@/components/calm/HearIt'
import KeepBox from '@/components/calm/KeepBox'
import calm from '@/components/calm/calm.module.css'
import { remindedOf, voicesKept, type Recalled } from '@/lib/brain'
import { getLocalTimelinePayload, getLocalTodayPayload, isLocalFirstMode } from '@/lib/local-runtime/local-brain-client'
import { whenItWas } from '@/lib/memory-return'
import css from './memories.module.css'

interface Kept { id: string; text: string; date: string }
interface Plan { id: string; title: string; countdownLabel: string }
interface Home { returned: { text: string; date: string } | null; lately: Kept[]; plans: Plan[] }

const EXCERPT = 260

async function read(path: string) {
  const res = await fetch(path)
  if (!res.ok) throw new Error(`${path} answered ${res.status}`)
  return res.json()
}

async function loadHome(): Promise<Home> {
  const [today, timeline] = isLocalFirstMode()
    ? await Promise.all([getLocalTodayPayload(), getLocalTimelinePayload()])
    : await Promise.all([read('/api/today'), read('/api/timeline?limit=6')])
  const echo = today.memoryEcho as { excerpt: string; date: string } | null
  const lately = Object.entries(timeline.entriesByDate as Record<string, Array<{ id: string; text_content: string }>>)
    .flatMap(([date, list]) => list.map((e) => ({ id: e.id, text: e.text_content, date })))
    .slice(0, 6)
  return {
    returned: echo && { text: echo.excerpt.length >= EXCERPT ? `${echo.excerpt.trimEnd()}…` : echo.excerpt, date: echo.date },
    lately,
    plans: (today.upcomingPlans ?? []) as Plan[],
  }
}

export default function MemoriesHome() {
  const [home, setHome] = useState<Home | null>(null)
  const [failed, setFailed] = useState(false)
  const [kept, setKept] = useState(false)
  const [reminded, setReminded] = useState<Recalled | null>(null)
  const [voices, setVoices] = useState<Set<string>>(new Set())

  const load = useCallback(() => {
    loadHome().then((h) => { setHome(h); setFailed(false) }).catch(() => setFailed(true))
    voicesKept().then(setVoices, (e) => console.error('Recordings could not be listed:', e))
  }, [])
  useEffect(load, [load])

  const onKept = (memory: { id: string; text: string }) => {
    setKept(true)
    setReminded(null)
    load()
    remindedOf(memory.text, memory.id).then(setReminded, (e) => console.error('Nothing could be brought back:', e))
  }

  const returned = home?.returned
  return (
    <main className={calm.clear}>
      <section className={`${calm.scene} ${css.scene}`} aria-busy={!home && !failed}>
        <div className={calm.sceneText}>
          <div className={css.returned}>
            {returned ? (
              <>
                <h2>{whenItWas(returned.date, undefined, returned.text)}</h2>
                <p>{returned.text}</p>
              </>
            ) : (
              <h1>{!home ? 'Your memories' : home.lately.length ? 'Every day you keep will come back to you here.' : 'Nothing is kept here yet. Start with today.'}</h1>
            )}
          </div>
        </div>
      </section>

      <div className={calm.column}>
        <KeepBox label="What happened today, or long ago?" onKept={onKept} />
        {kept && <p role="status" className={css.kept}>Kept, in your own words.</p>}
        {reminded && (
          <section className={css.reminded} aria-live="polite">
            <h2 className={calm.heading}>That reminded me of this</h2>
            <figure className={calm.memory}>
              <blockquote>{reminded.memory.text}</blockquote>
              <figcaption>{whenItWas(reminded.memory.date, undefined, reminded.memory.text)}</figcaption>
            </figure>
            {(reminded.clarity === 'faded' || reminded.clarity === 'deep') && <p>You had not been back to it for a long time.</p>}
          </section>
        )}

        {failed && (
          <div role="alert" className={calm.error}>
            Your memories could not be opened just now.{' '}
            <button type="button" className={calm.link} onClick={load}>Try again</button>
          </div>
        )}

        {home && home.plans.length > 0 && (
          <section className={css.section}>
            <h2 className={calm.heading}>Coming up</h2>
            <ul className={css.plans}>
              {home.plans.slice(0, 4).map((p) => <li key={p.id}><strong>{p.countdownLabel}:</strong> {p.title}</li>)}
            </ul>
          </section>
        )}

        {home && home.lately.length > 0 && (
          <section className={css.section}>
            <h2 className={calm.heading}>Lately</h2>
            <div className={css.list}>
              {home.lately.map((m) => (
                <figure key={m.id} className={calm.memory}>
                  <blockquote>{m.text}</blockquote>
                  <figcaption>{whenItWas(m.date, undefined, m.text)}</figcaption>
                  {voices.has(m.id) && <HearIt of={m.id} label="Hear yourself" />}
                </figure>
              ))}
            </div>
            <Link href="/timeline" className={`${calm.link} ${css.more}`}>See every memory</Link>
          </section>
        )}
      </div>
    </main>
  )
}
