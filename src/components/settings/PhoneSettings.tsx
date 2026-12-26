'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import PhoneAiStatus from '@/components/ask/PhoneAiStatus'
import calm from '@/components/calm/calm.module.css'
import {
  exportEncryptedExocortexArchive, forgetEverything, getLocalBrowserStats, importEncryptedExocortexArchive,
} from '@/lib/local-runtime/local-brain-client'
import css from './settings.module.css'

const SHORTEST = 8

/** Settings for the phone app, where everything is kept on the phone. */
export default function PhoneSettings() {
  const [count, setCount] = useState<number | null>(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  const [sure, setSure] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const passwordId = useId()

  const recount = useCallback(() => { getLocalBrowserStats().then((s) => setCount(s.entries), () => setCount(null)) }, [])
  useEffect(recount, [recount])

  const run = async (work: () => Promise<string | null>, problem: string) => {
    setBusy(true)
    setNote(null)
    try {
      const text = await work()
      if (text) setNote({ text })
      recount()
    } catch (e) {
      console.error(e)
      setNote({ text: problem, bad: true })
    } finally {
      setBusy(false)
    }
  }

  const saveCopy = () => run(async () => {
    const path = `Exocortex ${new Date().toLocaleDateString('en-CA')}.exocortex`
    const data = JSON.stringify(await exportEncryptedExocortexArchive(password))
    const { uri } = await Filesystem.writeFile({ path, data, directory: Directory.Cache, encoding: Encoding.UTF8 })
    try {
      await Share.share({ title: 'My memories', files: [uri] })
    } catch (e) {
      if (/cancel/i.test(String((e as Error).message))) return null
      throw e
    }
    return 'Your copy is made. You need the same password to open it, and nobody can recover it for you.'
  }, 'The copy could not be made.')

  const bringBack = (chosen: File) => run(async () => {
    const { entries } = await importEncryptedExocortexArchive(JSON.parse(await chosen.text()), password)
    return `${entries} ${entries === 1 ? 'memory is' : 'memories are'} back.`
  }, 'That copy could not be opened. Check the file and its password.')

  const short = password.length < SHORTEST
  return (
    <main className={`${calm.column} ${calm.clear}`}>
      <header className={calm.top}><h1 className={calm.heading}>Settings</h1></header>

      <section className={css.section}>
        <h2 className={calm.heading}>AI on this phone</h2>
        <PhoneAiStatus />
      </section>

      <section className={css.section}>
        <h2 className={calm.heading}>Keep a copy somewhere else</h2>
        <p>{count === 1 ? 'Your 1 memory is' : count ? `Your ${count} memories are` : 'Your memories are'} kept on this phone. If you lose the phone, a copy brings everything back.</p>
        <label htmlFor={passwordId}>Password for the copy, {SHORTEST} letters or more</label>
        <input id={passwordId} type="password" autoComplete="new-password" className={`${calm.field} ${css.field}`} value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className={calm.actions}>
          <button type="button" className={calm.primary} disabled={busy || short || !count} onClick={saveCopy}>Save a copy</button>
          <button type="button" className={calm.secondary} disabled={busy || short} onClick={() => file.current?.click()}>Bring back a copy</button>
          <input ref={file} type="file" className={css.file} tabIndex={-1} aria-hidden="true" onChange={(e) => { const chosen = e.target.files?.[0]; e.target.value = ''; if (chosen) bringBack(chosen) }} />
        </div>
      </section>

      {note && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? calm.error : undefined}>{note.text}</p>}

      <section className={css.section}>
        <h2 className={calm.heading}>Erase everything</h2>
        {!sure
          ? <button type="button" className={`${calm.secondary} ${css.danger}`} disabled={busy || !count} onClick={() => setSure(true)}>Erase every memory</button>
          : (
            <>
              <p role="alert">This erases every memory on this phone, with the recordings and what was learned about you. It cannot be undone.</p>
              <div className={calm.actions}>
                <button type="button" className={calm.primary} onClick={() => setSure(false)}>Keep my memories</button>
                <button type="button" className={`${calm.secondary} ${css.danger}`} disabled={busy} onClick={() => run(async () => { await forgetEverything(); setSure(false); return 'Every memory is erased.' }, 'They could not be erased.')}>Erase them all</button>
              </div>
            </>
          )}
      </section>

      <p className={css.section}><Link href="/privacy" className={calm.link}>Privacy</Link></p>
    </main>
  )
}
