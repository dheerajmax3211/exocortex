'use client'

import { useState } from 'react'
import HearIt from '@/components/calm/HearIt'
import calm from '@/components/calm/calm.module.css'
import { changeMemory, removeMemory } from '@/lib/save-memory'
import css from './timeline.module.css'

export interface Entry { id: string; text_content: string; entities?: Array<{ id: string; name: string }> }

/** One memory, with ways to correct it or take it out. */
export default function EntryView({ entry, hasVoice, onName, onChanged }: { entry: Entry; hasVoice: boolean; onName: (name: string) => void; onChanged: () => void }) {
  const [doing, setDoing] = useState<'change' | 'remove' | null>(null)
  const [text, setText] = useState(entry.text_content)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
      setDoing(null)
      onChanged()
    } catch (e) {
      console.error(e)
      setError(e instanceof Error ? e.message : 'That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article>
      {doing === 'change'
        ? <textarea className={calm.field} aria-label="Change this memory" rows={4} value={text} onChange={(e) => setText(e.target.value)} />
        : <p>{entry.text_content}</p>}
      {doing === 'remove' && <p role="alert" className={css.sure}>Remove this memory for good? {hasVoice && 'Its recording goes too. '}It cannot be brought back.</p>}

      <div className={css.people}>
        {doing === null && (
          <>
            {hasVoice && <HearIt of={entry.id} label="Hear yourself" />}
            {entry.entities?.map((p) => <button key={p.id} type="button" className={calm.link} onClick={() => onName(p.name)}>{p.name}</button>)}
            <button type="button" className={`${calm.link} ${css.quiet}`} onClick={() => { setText(entry.text_content); setDoing('change') }}>Change</button>
            <button type="button" className={`${calm.link} ${css.quiet}`} onClick={() => setDoing('remove')}>Remove</button>
          </>
        )}
        {doing === 'change' && <button type="button" className={calm.primary} disabled={busy || !text.trim() || text.trim() === entry.text_content.trim()} onClick={() => run(() => changeMemory(entry.id, text.trim()))}>{busy ? 'Keeping it' : 'Keep the change'}</button>}
        {doing === 'remove' && <button type="button" className={calm.primary} disabled={busy} onClick={() => run(() => removeMemory(entry.id))}>{busy ? 'Removing it' : 'Remove it'}</button>}
        {doing !== null && <button type="button" className={calm.secondary} disabled={busy} onClick={() => { setDoing(null); setError(null) }}>Leave it as it is</button>}
      </div>
      {error && <p role="alert" className={calm.error}>{error}</p>}
    </article>
  )
}
