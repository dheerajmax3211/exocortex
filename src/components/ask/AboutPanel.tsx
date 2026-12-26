'use client'

import { useCallback, useEffect, useState } from 'react'
import calm from '@/components/calm/calm.module.css'
import type { CognitiveFingerprint } from '@/lib/cognitive-memory'
import css from './ask.module.css'

/** What a person's memories say about them as a whole. */
export default function AboutPanel() {
  const [about, setAbout] = useState<CognitiveFingerprint | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  const load = useCallback((method: 'GET' | 'POST') => {
    fetch('/api/fingerprint', { method })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body) => { setAbout(body.fingerprint ?? null); setState('ready') })
      .catch(() => setState('failed'))
  }, [])
  useEffect(() => load('GET'), [load])

  const rows = about
    ? [
        ['What matters to you', about.coreValues.join(', ')],
        ['What gives you energy', about.energyGivers.join(', ')],
        ['What you may not notice', about.blindSpots[0]],
        ['Something you live by', about.personalPrinciples[0]],
      ].filter((row): row is [string, string] => Boolean(row[1]))
    : []

  return (
    <section className={css.panel} aria-label="About you" aria-busy={state === 'loading'}>
      <h2 className={calm.heading}>About you</h2>
      {state === 'loading' && <p role="status">Reading your memories.</p>}
      {state === 'failed' && <p role="alert">This could not be read just now.</p>}
      {state === 'ready' && rows.length === 0 && <p>There is not enough here yet. It fills in as you keep more memories.</p>}
      {rows.length > 0 && <dl>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
      <div className={calm.actions}>
        <button type="button" className={calm.secondary} disabled={state === 'loading'} onClick={() => { setState('loading'); load('POST') }}>Read again</button>
      </div>
    </section>
  )
}
