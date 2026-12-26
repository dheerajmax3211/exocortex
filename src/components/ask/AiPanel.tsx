'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import calm from '@/components/calm/calm.module.css'
import { IN_PHONE_APP } from '@/lib/in-phone'
import { cloudAiAccess, cloudAiIsOn, setCloudAi } from '@/lib/local-runtime/cloud-ai'
import { getLocalModel, listLocalModels, setLocalModel, SUGGESTED_MODEL } from '@/lib/local-runtime/local-model'
import PhoneAiStatus from './PhoneAiStatus'
import css from './ask.module.css'

const GET_MODEL = `ollama pull ${SUGGESTED_MODEL}`

/** Where a person chooses which AI may read the memories kept on this device. */
export default function AiPanel({ onChange }: { onChange: () => void }) {
  return (
    <section className={css.panel} aria-label="AI">
      <h2 className={calm.heading}>AI</h2>
      <p>With AI, Ask reads your memories and understands questions put in other words.</p>
      {IN_PHONE_APP ? <PhoneAiStatus /> : <><CloudAi onChange={onChange} /><ComputerAi onChange={onChange} /></>}
    </section>
  )
}

function CloudAi({ onChange }: { onChange: () => void }) {
  const [access, setAccess] = useState<Awaited<ReturnType<typeof cloudAiAccess>> | 'looking'>('looking')
  const [on, setOn] = useState(cloudAiIsOn)
  useEffect(() => { cloudAiAccess().then(setAccess) }, [])
  const change = (next: boolean) => { setCloudAi(next); setOn(next); onChange() }
  const allowed = access !== 'looking' && access?.signedIn && access.paid

  return (
    <div className={css.choice}>
      <h3>Cloud AI, part of the paid plan</h3>
      <p>Your question, and the memories that may answer it, are sent to our AI provider when you ask. Everything else stays on this device.</p>
      {access === 'looking' && <p role="status">Checking your plan.</p>}
      {access === null && <p>Your plan could not be checked. Look at your connection, then open this again.</p>}
      {access !== 'looking' && access && !access.signedIn && <p><Link className={calm.link} href="/auth/login">Sign in</Link> to use it.</p>}
      {access !== 'looking' && access?.signedIn && !access.paid && <p><Link className={calm.link} href="/settings">See the paid plan</Link></p>}
      {(allowed || on) && (
        <label><input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />Let cloud AI read my memories when I ask</label>
      )}
    </div>
  )
}

function ComputerAi({ onChange }: { onChange: () => void }) {
  const [models, setModels] = useState<string[] | null | 'looking'>('looking')
  const [chosen, setChosen] = useState(getLocalModel)
  const [copied, setCopied] = useState(false)

  const look = useCallback(() => { listLocalModels().then(setModels) }, [])
  useEffect(look, [look])

  const choose = (model: string | null) => { setLocalModel(model); setChosen(model); onChange() }
  const copy = () => navigator.clipboard.writeText(GET_MODEL).then(() => setCopied(true), () => setCopied(false))
  const none = models === null || (Array.isArray(models) && models.length === 0)

  return (
    <div className={css.choice}>
      <h3>AI on this computer, free</h3>
      <p>It runs here, so nothing you write leaves this computer.</p>
      {models === 'looking' && <p role="status">Looking for a model on this computer.</p>}

      {Array.isArray(models) && models.length > 0 && (
        <fieldset className={css.models}>
          <legend className={css.hidden}>Which model should answer?</legend>
          {models.map((m) => (
            <label key={m}><input type="radio" name="model" checked={chosen === m} onChange={() => choose(m)} />{m}</label>
          ))}
          <label><input type="radio" name="model" checked={chosen === null} onChange={() => choose(null)} />None of these</label>
        </fieldset>
      )}

      {none && (
        <details>
          <summary>Set it up (an 8 GB download)</summary>
          <ol>
            {models === null && <li>Install Ollama, a free app that runs AI models, from <a className={calm.link} href="https://ollama.com/download" target="_blank" rel="noreferrer">ollama.com/download</a>. Then open it.</li>}
            <li>
              Paste this into Terminal. Your computer needs 16 GB of memory.
              <span className={css.command}>
                <code>{GET_MODEL}</code>
                <button type="button" className={calm.link} onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
              </span>
            </li>
            <li>Come back here and choose it.</li>
          </ol>
          <div className={calm.actions}>
            <button type="button" className={calm.primary} onClick={() => { setModels('looking'); look() }}>Look again</button>
          </div>
        </details>
      )}
      {none && chosen && <button type="button" className={calm.link} onClick={() => choose(null)}>Stop using {chosen}</button>}
    </div>
  )
}
