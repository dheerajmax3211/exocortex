'use client'

import { Fragment, useEffect, useState } from 'react'
import Link from 'next/link'
import HearIt from '@/components/calm/HearIt'
import KeepBox from '@/components/calm/KeepBox'
import calm from '@/components/calm/calm.module.css'
import type { EntityCitation } from '@/lib/graph/neural-atlas'
import { voicesKept } from '@/lib/brain'
import { IN_PHONE_APP } from '@/lib/in-phone'
import { whenItWas } from '@/lib/memory-return'
import css from './ask.module.css'

export interface Receipt { id: string; date: string; title: string; quote: string; kind: string; entryId?: string }
export interface Reply {
  content: string
  failed?: boolean
  isNotRecorded?: boolean
  model?: 'none' | 'used' | 'failed' | 'not_needed'
  entityCitations?: EntityCitation[]
  neocortex?: { active: boolean; snapshotId: string; baseModel: string } | null
  verification?: { source: string; receipts?: Receipt[] } | null
}

/** Shows **bold** words and [2024-01-31] dates the way a person would write them. */
function Plain({ text }: { text: string }) {
  return text.split(/(\*\*[^*]+\*\*|\[\d{4}-\d{2}-\d{2}\])/).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>
    const date = /^\[(\d{4}-\d{2}-\d{2})\]$/.exec(part)
    return <Fragment key={i}>{date ? `${whenItWas(date[1])}:` : part}</Fragment>
  })
}

const shorten = (quote: string) => (quote.length > 320 ? `${quote.slice(0, 320).trimEnd()}…` : quote)

export default function Answer({ reply, local, streaming, speaking, onSpeak, onAskAgain, onConnect }: {
  reply: Reply
  local: boolean
  streaming: boolean
  speaking: boolean
  /** Left out when this device cannot read aloud. */
  onSpeak?: () => void
  onAskAgain: () => void
  onConnect: () => void
}) {
  const [kept, setKept] = useState(false)
  const [voices, setVoices] = useState<Set<string>>(new Set())
  useEffect(() => { voicesKept().then(setVoices, (e) => console.error('Recordings could not be listed:', e)) }, [])
  const quotesOnly = reply.verification?.source === 'deterministic_composer'
  const receipts = (reply.verification?.receipts ?? [])
    .filter((r, i, all) => all.findIndex((x) => x.quote === r.quote) === i)
    .filter((r) => quotesOnly || !reply.content.includes(r.quote))
    .slice(0, 4)

  return (
    <div aria-live="polite" aria-busy={streaming}>
      <p className={css.answer}>
        {quotesOnly && receipts.length > 0 ? (reply.model === 'used' ? 'I can’t find a clear answer. These may help.' : reply.content) : <Plain text={reply.content} />}
      </p>

      {!reply.isNotRecorded && receipts.length > 0 && (
        <div className={css.found}>
          {receipts.map((r) => (
            <figure key={r.id} className={calm.memory}>
              <blockquote>{shorten(r.quote)}</blockquote>
              <figcaption>Your words, {whenItWas(r.date, undefined, r.quote)}</figcaption>
              {r.entryId && voices.has(r.entryId) && <HearIt of={r.entryId} label="Hear yourself" />}
            </figure>
          ))}
        </div>
      )}

      {reply.isNotRecorded && (
        <div className={css.write}>
          {kept
            ? <p role="status">Kept, in your own words. <button type="button" className={calm.link} onClick={onAskAgain}>Ask again</button></p>
            : <KeepBox label="If you know, write it here and it will be found next time." rows={2} onKept={({ voiceLost }) => setKept(!voiceLost)} />}
        </div>
      )}

      {!streaming && (reply.entityCitations?.length ?? 0) > 0 && (
        <p className={css.people}>
          {reply.entityCitations!.slice(0, 5).map((c) => (
            <Link key={c.id || c.name} className={calm.link} href={`/timeline?search=${encodeURIComponent(c.name)}`}>{c.name}</Link>
          ))}
        </p>
      )}

      {local && reply.model === 'none' && !reply.isNotRecorded && (
        <p className={css.aside}>{IN_PHONE_APP ? 'These are your own words, closest first.' : 'No AI is connected, so these are your own words, closest first.'} <button type="button" className={calm.link} onClick={onConnect}>{IN_PHONE_APP ? 'Why?' : 'Connect one'}</button></p>
      )}
      {local && reply.model === 'failed' && (
        <p className={css.aside}>The AI did not answer, so these are your own words. <button type="button" className={calm.link} onClick={onConnect}>Check it</button></p>
      )}
      {!local && reply.model === 'failed' && (
        <p className={css.aside}>The AI did not answer, so this only looked for the same words. <Link className={calm.link} href="/settings">Check its key in Settings</Link></p>
      )}
      {reply.neocortex?.active && <p className={css.aside}>Answered by <Link className={calm.link} href="/neocortex">your own model</Link>.</p>}

      {(reply.failed || (onSpeak && !reply.isNotRecorded)) && !streaming && (
        <div className={calm.actions}>
          {reply.failed && <button type="button" className={calm.secondary} onClick={onAskAgain}>Try again</button>}
          {onSpeak && !reply.failed && <button type="button" className={calm.link} onClick={onSpeak}>{speaking ? 'Stop reading' : 'Read it to me'}</button>}
        </div>
      )}
    </div>
  )
}
