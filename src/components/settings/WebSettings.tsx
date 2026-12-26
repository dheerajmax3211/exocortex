'use client'

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import calm from '@/components/calm/calm.module.css'
import { generateRecoveryKey } from '@/lib/crypto/vault-crypto'
import { extractPhotoMemoryDraft, parseAppleHealthExport, parseIcsCalendarEvents } from '@/lib/importers/passive-importers'
import {
  checkAndDispatchOfflineNotifications, exportEncryptedExocortexArchive, getLocalBrowserStats, getLocalConsolidationAudit,
  getStorageMode, hydrateBrowserFromCloudVault, importEncryptedExocortexArchive, ingestPassiveMemoriesLocally,
  resetLocalBrowserBrain, setStorageMode, syncBrowserDeltasToCloud, type StorageMode,
} from '@/lib/local-runtime/local-brain-client'
import { tidyUp } from '@/lib/brain'
import { PAID_PRICE } from '@/lib/price'
import { chooseSky, skyChoice, type Sky } from '@/lib/sky'
import css from './settings.module.css'

const SHORTEST = 8
const DELETE_WORDS = 'DELETE_MY_ACCOUNT'

const PLACES = [
  { href: '/today', name: 'Your day', about: 'Plans coming up, promises to keep, and a day from the past.' },
  { href: '/explore', name: 'Memory map', about: 'See in 3D how your people, places and days connect.' },
  { href: '/browse', name: 'People and places', about: 'Everyone and everywhere in your memories.' },
  { href: '/brief', name: 'Before you meet someone', about: 'What you last talked about and what you promised.' },
  { href: '/quiz', name: 'Test your memory', about: 'Short questions about things you wrote down.' },
]
const WAYS_IN = [
  { href: '/backfill', name: 'An earlier time in your life', about: 'Questions that help you write down school, a job or a year.' },
  { href: '/bootstrap', name: 'ChatGPT or Claude chats', about: 'Finds the personal memories in your old conversations.' },
  { href: '/import', name: 'Notes, lists and web pages', about: 'Text files, Obsidian, calendars and links.' },
]
const AI_SERVICES = {
  OpenAI: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  DeepSeek: { provider: 'openai', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
  Groq: { provider: 'openai', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  Ollama: { provider: 'ollama', baseUrl: 'http://localhost:11434', model: 'llama3.2' },
}

interface Billing { configured: boolean; plan: 'free' | 'pro'; hasStripeCustomer?: boolean }
interface AiInfo { provider: string; model: string }
interface Tidy {
  report: { duplicateCount: number; duplicateGroups?: { canonicalDate: string; snippet: string; duplicateEntryIds: string[] }[] }
  archivedCount?: number
}
interface Reply { error?: string; message?: string; url?: string; success?: boolean; ok?: boolean; deleted?: boolean; [key: string]: unknown }

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const today = () => new Date().toLocaleDateString('en-CA')

async function send(url: string, body?: unknown, method = 'POST'): Promise<Reply> {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const data = await res.json().catch(() => ({})) as Reply
  if (!res.ok) throw new Error(data.error || 'The server did not answer. Try again in a minute.')
  return data
}
const get = <T,>(url: string) => fetch(url).then((r) => (r.ok ? r.json() as Promise<T> : null), () => null)

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  URL.revokeObjectURL(link.href)
}
async function downloadFrom(url: string, name: string, init?: RequestInit) {
  const res = await fetch(url, init)
  if (!res.ok) throw new Error('Your memories could not be downloaded.')
  download(await res.blob(), name)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className={css.section}><h2 className={calm.heading}>{title}</h2>{children}</section>
}
function Links({ items }: { items: typeof PLACES }) {
  return <ul className={css.links}>{items.map((i) => <li key={i.href}><Link href={i.href}>{i.name}</Link><span>{i.about}</span></li>)}</ul>
}
function FileButton({ children, accept, multiple, disabled, onFiles }: { children: ReactNode; accept: string; multiple?: boolean; disabled: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={calm.secondary} disabled={disabled} onClick={() => input.current?.click()}>{children}</button>
      <input ref={input} type="file" accept={accept} multiple={multiple} className={css.file} tabIndex={-1} aria-hidden="true" onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) onFiles(files) }} />
    </>
  )
}

/** Settings on the website: where memories live, copies, the plan, and the ways into the rest of the app. */
export default function WebSettings() {
  const [mode, setMode] = useState<StorageMode | null>(null)
  const [here, setHere] = useState<{ entries: number; pendingSync: number } | null>(null)
  const [billing, setBilling] = useState<Billing | null>(null)
  const [ai, setAi] = useState<AiInfo | null>(null)
  const [aiForm, setAiForm] = useState<{ provider: string; baseUrl: string; model: string; apiKey: string } | null>(null)
  const [password, setPassword] = useState('')
  const [madeKey, setMadeKey] = useState<string | null>(null)
  const [look, setLook] = useState<Sky | null>(null)
  const [speakAsMe, setSpeakAsMe] = useState(false)
  const [autoSave, setAutoSave] = useState(true)
  const [tidy, setTidy] = useState<Tidy | null>(null)
  const [deleteWords, setDeleteWords] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ where: string; text: string; bad?: boolean } | null>(null)
  const id = useId()
  const onDevice = mode === 'local'

  const recount = useCallback(() => { getLocalBrowserStats().then(setHere, () => setHere(null)) }, [])

  useEffect(() => {
    const current = getStorageMode()
    setMode(current)
    setLook(skyChoice())
    setSpeakAsMe(localStorage.getItem('speakAsMe') === 'true')
    setAutoSave(localStorage.getItem('autoSave') !== 'false')
    recount()
    if (current === 'local') return
    get<Billing>('/api/billing/checkout').then(setBilling)
    get<AiInfo>('/api/settings/info').then(setAi)
  }, [recount])

  const run = async (where: string, work: () => Promise<string | null | void>) => {
    setBusy(true)
    setNote(null)
    try {
      const text = await work()
      if (text) setNote({ where, text })
      recount()
    } catch (e) {
      console.error(e)
      setNote({ where, text: e instanceof Error && e.message ? e.message : 'That did not work. Try again.', bad: true })
    } finally {
      setBusy(false)
    }
  }
  const noteFor = (where: string) => note?.where === where && (
    <p role={note.bad ? 'alert' : 'status'} className={note.bad ? calm.error : css.said}>{note.text}</p>
  )

  const keepIn = (next: StorageMode) => {
    setStorageMode(next)
    setMode(next)
    if (next === 'local') return
    get<Billing>('/api/billing/checkout').then(setBilling)
    get<AiInfo>('/api/settings/info').then(setAi)
  }

  const goTo = (url: string) => run('plan', async () => {
    const { url: page } = await send(url)
    if (!page) throw new Error('The payment page could not be opened.')
    window.location.href = page
  })

  const saveCopy = () => run('copy', async () => {
    const archive = await exportEncryptedExocortexArchive(password.trim())
    download(new Blob([JSON.stringify(archive)], { type: 'application/json' }), `Exocortex ${today()}.exocortex`)
    return `Your copy has ${count(archive.unencryptedStats.entries, 'memory', 'memories')}. You need the same password to open it, and nobody can recover it for you.`
  })
  const bringBack = ([file]: File[]) => run('copy', async () => {
    try {
      const { entries } = await importEncryptedExocortexArchive(JSON.parse(await file.text()), password.trim())
      return `${count(entries, 'memory is', 'memories are')} back on this device.`
    } catch (e) {
      console.error(e)
      throw new Error('That copy could not be opened. Check the file and its password.')
    }
  })
  const addFiles = (files: File[]) => run('copy', async () => {
    const found = []
    for (const file of files) {
      const name = file.name.toLowerCase()
      if (name.endsWith('.xml')) found.push(...parseAppleHealthExport(await file.text()).memories)
      else if (name.endsWith('.ics')) found.push(...parseIcsCalendarEvents(await file.text()).memories)
      else if (file.type.startsWith('image/')) found.push(await extractPhotoMemoryDraft(file))
    }
    const { imported, skippedDuplicates } = await ingestPassiveMemoriesLocally(found)
    return `${count(imported, 'memory', 'memories')} added to this device${skippedDuplicates ? `, and ${skippedDuplicates} you already had` : ''}.`
  })

  const saveAi = (e: FormEvent) => {
    e.preventDefault()
    void run('ai', async () => {
      const { message } = await send('/api/settings/llm-config', aiForm)
      setAiForm(null)
      setAi(await get<AiInfo>('/api/settings/info'))
      return message || 'The AI is connected.'
    })
  }
  const testAi = () => run('ai', async () => {
    const health = await get<{ ok: boolean; message: string }>('/api/settings/llm-health')
    if (!health?.ok) throw new Error(health?.message || 'The AI did not answer.')
    return health.message
  })

  const lookForRepeats = async () => {
    const found = onDevice ? await getLocalConsolidationAudit() as unknown as Tidy : await get<Tidy>('/api/consolidate')
    if (!found?.report) throw new Error('Your memories could not be checked.')
    setTidy(found)
    return found
  }
  const checkRepeats = () => run('tools', async () => {
    const { report } = await lookForRepeats()
    return report.duplicateCount ? `${count(report.duplicateCount, 'memory looks', 'memories look')} written twice.` : 'Nothing is written twice.'
  })
  const setAside = () => {
    const groups = tidy?.report.duplicateGroups ?? []
    const list = groups.slice(0, 5).map((g) => `${g.canonicalDate}: "${g.snippet}"`).join('\n')
    if (!window.confirm(`Put away ${count(tidy?.report.duplicateCount ?? 0, 'repeated memory', 'repeated memories')}?\n\nCheck they really are the same. You can bring them back at any time.\n\n${list}`)) return
    void run('tools', async () => {
      const done = await send('/api/consolidate', { action: 'dedupe', confirm: true })
      await lookForRepeats()
      return `${count(Number(done.archivedEntries ?? done.removedEntries ?? 0), 'repeat', 'repeats')} put away.`
    })
  }

  const eraseDevice = () => {
    if (!window.confirm('Erase every memory kept in this browser, with the recordings and what was learned about you? This cannot be undone.')) return
    void run('kept', async () => {
      await resetLocalBrowserBrain()
      setStorageMode('local')
      setMode('local')
      return 'This browser is empty now, and new memories will be kept only here.'
    })
  }
  const deleteAccount = () => run('account', async () => {
    const { deleted, error } = await send('/api/account', { confirm: DELETE_WORDS }, 'DELETE')
    if (!deleted) throw new Error(error || 'Your account could not be deleted.')
    await resetLocalBrowserBrain().catch(() => {})
    window.location.href = '/welcome'
  })
  const signOut = async () => {
    await tidyUp().catch((e) => console.error('This browser was not tidied:', e))
    try { await fetch('/auth/signout', { method: 'POST' }) } finally { window.location.href = '/auth/login' }
  }

  const paid = billing?.plan === 'pro'
  return (
    <main className={`${calm.column} ${calm.clear}`}>
      <header className={calm.top}><h1 className={calm.heading}>Settings</h1></header>

      <Section title="Look around"><Links items={PLACES} /></Section>
      <Section title="Bring in older memories"><Links items={WAYS_IN} /></Section>

      <Section title="Your plan">
        {onDevice && <p>You are using Exocortex for free. Your memories stay in this browser, with no limit.</p>}
        {mode === 'cloud' && (paid ? <p>You are on the paid plan. Thank you.</p> : <p>You are on the free plan, which keeps up to 50 memories in your account.</p>)}
        {!paid && <p>The paid plan is <strong>{PAID_PRICE}</strong>. It keeps every memory in step across your devices, and adds cloud AI and Google Calendar.</p>}
        {mode === 'cloud' && billing && (
          <div className={calm.actions}>
            {!paid && billing.configured && <button type="button" className={calm.primary} disabled={busy} onClick={() => goTo('/api/billing/checkout')}>Upgrade</button>}
            {billing.hasStripeCustomer && <button type="button" className={calm.secondary} disabled={busy} onClick={() => goTo('/api/billing/portal')}>Manage or cancel</button>}
          </div>
        )}
        {mode === 'cloud' && billing && !paid && !billing.configured && <p className={calm.note}>Payments are not open yet.</p>}
        {noteFor('plan')}
      </Section>

      <Section title="Where your memories are kept">
        <fieldset className={css.choices}>
          <legend className={css.file}>Where your memories are kept</legend>
          <label><input type="radio" name={`${id}-mode`} checked={onDevice} onChange={() => keepIn('local')} /><span><strong>Only on this device</strong>Works without internet. Nothing is sent anywhere.</span></label>
          <label><input type="radio" name={`${id}-mode`} checked={mode === 'cloud'} onChange={() => keepIn('cloud')} /><span><strong>In your account</strong>The same memories wherever you sign in.</span></label>
        </fieldset>
        {here && <p>{count(here.entries, 'memory is', 'memories are')} kept in this browser.</p>}
        <div className={calm.actions}>
          {mode === 'cloud' && <button type="button" className={calm.secondary} disabled={busy} onClick={() => run('kept', async () => `${count((await hydrateBrowserFromCloudVault()).entries, 'memory is', 'memories are')} ready to use without internet.`)}>Copy my account to this device</button>}
          {mode === 'cloud' && Boolean(here?.pendingSync) && (
            <button type="button" className={calm.secondary} disabled={busy} onClick={() => run('kept', async () => {
              const { pushed, failed } = await syncBrowserDeltasToCloud()
              if (failed) throw new Error(`${pushed} sent. ${failed} could not be sent and are still safe on this device.`)
              return pushed ? 'Everything written on this device is in your account.' : 'There was nothing new to send.'
            })}>Send this device’s memories to my account</button>
          )}
          <button type="button" className={`${calm.secondary} ${css.danger}`} disabled={busy || !here?.entries} onClick={eraseDevice}>Erase this device</button>
        </div>
        {noteFor('kept')}
      </Section>

      <Section title="Keep a copy somewhere else">
        <p>A locked copy of what is on this device: memories, your answers on You, and your recordings. Only the password opens it.</p>
        <label htmlFor={`${id}-password`}>Password for the copy, {SHORTEST} letters or more</label>
        <input id={`${id}-password`} type="password" autoComplete="new-password" className={`${calm.field} ${css.field}`} value={password} onChange={(e) => { setPassword(e.target.value); setMadeKey(null) }} />
        {madeKey
          ? <p>Your password is <strong className={css.key}>{madeKey}</strong>. Write it down before you save the copy.</p>
          : <button type="button" className={calm.link} onClick={() => { const key = generateRecoveryKey(); setMadeKey(key); setPassword(key) }}>Make a strong password for me</button>}
        <div className={calm.actions}>
          <button type="button" className={calm.primary} disabled={busy || password.trim().length < SHORTEST || (onDevice && !here?.entries)} onClick={saveCopy}>Save a copy</button>
          <FileButton accept=".exocortex,.json" disabled={busy || !password.trim()} onFiles={bringBack}>Bring back a copy</FileButton>
          <FileButton accept=".xml,.ics,image/*" multiple disabled={busy} onFiles={addFiles}>Add photos, a calendar or Apple Health</FileButton>
        </div>
        {mode === 'cloud' && (
          <>
            <p>You can also download everything in your account. These files are not locked, so keep them somewhere safe.</p>
            <div className={calm.actions}>
              <button type="button" className={calm.secondary} disabled={busy} onClick={() => run('copy', () => downloadFrom('/api/export', `Exocortex ${today()}.json`))}>Download everything</button>
              <button type="button" className={calm.secondary} disabled={busy} onClick={() => run('copy', () => downloadFrom('/api/export?format=obsidian', `Exocortex ${today()}.zip`))}>Download for Obsidian</button>
            </div>
          </>
        )}
        {noteFor('copy')}
      </Section>

      <Section title="How it looks and answers">
        <label htmlFor={`${id}-look`}>Light or dark</label>
        <select id={`${id}-look`} className={`${calm.field} ${css.field}`} value={look ?? ''} onChange={(e) => { const next = (e.target.value || null) as Sky | null; chooseSky(next); setLook(next) }}>
          <option value="">Light by day, dark at night</option>
          <option value="day">Always light</option>
          <option value="night">Always dark</option>
        </select>
        <div className={css.choices}>
          <label><input type="checkbox" checked={speakAsMe} onChange={(e) => { setSpeakAsMe(e.target.checked); localStorage.setItem('speakAsMe', String(e.target.checked)) }} /><span><strong>Answer as me</strong>“I went to Lisbon”, not “You went to Lisbon”.</span></label>
          <label><input type="checkbox" checked={autoSave} onChange={(e) => { setAutoSave(e.target.checked); localStorage.setItem('autoSave', String(e.target.checked)) }} /><span><strong>Save without asking when it is clear</strong>On the memory map, you only check a memory when something in it is unclear.</span></label>
        </div>
      </Section>

      <Section title="AI">
        <p>Choose how your questions are read on the <Link href="/ask" className={calm.link}>Ask</Link> page.</p>
        {mode === 'cloud' && ai && (
          <details className={css.more}>
            <summary>The AI this server uses</summary>
            <p>It is set to use <strong>{ai.model}</strong> through {ai.provider}.</p>
            <div className={calm.actions}>
              <button type="button" className={calm.secondary} disabled={busy} onClick={testAi}>Check that it answers</button>
              {!aiForm && <button type="button" className={calm.secondary} onClick={() => setAiForm({ ...AI_SERVICES.OpenAI, apiKey: '' })}>Use another AI</button>}
            </div>
            {aiForm && (
              <form className={css.form} onSubmit={saveAi}>
                <label htmlFor={`${id}-service`}>Service</label>
                <select id={`${id}-service`} className={calm.field} value={Object.entries(AI_SERVICES).find(([, s]) => s.baseUrl === aiForm.baseUrl)?.[0] ?? ''} onChange={(e) => setAiForm({ ...AI_SERVICES[e.target.value as keyof typeof AI_SERVICES], apiKey: aiForm.apiKey })}>
                  {Object.keys(AI_SERVICES).map((name) => <option key={name}>{name}</option>)}
                  {!Object.values(AI_SERVICES).some((s) => s.baseUrl === aiForm.baseUrl) && <option value="">Another address</option>}
                </select>
                <label htmlFor={`${id}-address`}>Address</label>
                <input id={`${id}-address`} required className={calm.field} value={aiForm.baseUrl} onChange={(e) => setAiForm({ ...aiForm, baseUrl: e.target.value })} />
                <label htmlFor={`${id}-model`}>Model</label>
                <input id={`${id}-model`} required className={calm.field} value={aiForm.model} onChange={(e) => setAiForm({ ...aiForm, model: e.target.value })} />
                {aiForm.provider !== 'ollama' && (
                  <>
                    <label htmlFor={`${id}-key`}>API key</label>
                    <input id={`${id}-key`} type="password" autoComplete="off" required className={calm.field} value={aiForm.apiKey} onChange={(e) => setAiForm({ ...aiForm, apiKey: e.target.value })} />
                  </>
                )}
                <div className={calm.actions}>
                  <button type="submit" className={calm.primary} disabled={busy}>Check and save</button>
                  <button type="button" className={calm.secondary} onClick={() => setAiForm(null)}>Cancel</button>
                </div>
              </form>
            )}
            {noteFor('ai')}
          </details>
        )}
      </Section>

      <Section title="More tools">
        <details className={css.more}>
          <summary>Tidy up, reminders and experiments</summary>
          <div className={calm.actions}>
            <button type="button" className={calm.secondary} disabled={busy} onClick={checkRepeats}>Look for memories written twice</button>
            {mode === 'cloud' && Boolean(tidy?.report.duplicateCount) && <button type="button" className={calm.secondary} disabled={busy} onClick={setAside}>Put the repeats away</button>}
            {mode === 'cloud' && Boolean(tidy?.archivedCount) && <button type="button" className={calm.secondary} disabled={busy} onClick={() => run('tools', async () => { const done = await send('/api/consolidate', { action: 'restore_archived' }); await lookForRepeats(); return `${count(Number(done.restoredEntries ?? 0), 'memory is', 'memories are')} back.` })}>Bring repeats back</button>}
            <button type="button" className={calm.secondary} disabled={busy} onClick={() => run('tools', async () => {
              const { plan } = await checkAndDispatchOfflineNotifications({ dispatchNativeOrWeb: true })
              return plan.notifications.length ? plan.notifications.slice(0, 4).map((n) => `${n.title}: ${n.body}`).join(' ') : 'There is nothing to remind you about.'
            })}>Check for reminders</button>
            {mode === 'cloud' && (
              <>
                <button type="button" className={calm.secondary} disabled={busy} onClick={() => run('tools', async () => { const done = await send('/api/reprocess', { action: 'all' }); if (!done.success) throw new Error(done.error || 'That did not work.'); return done.message || 'Your people and places are up to date.' })}>Find people and places again</button>
                <button type="button" className={calm.secondary} disabled={busy} onClick={() => run('tools', async () => { const done = await send('/api/dream'); const dream = done.dream as { title: string; insight: string } | undefined; return dream ? `${dream.title}. ${dream.insight}` : done.message || 'Nothing new was found.' })}>Look for patterns in my life</button>
                <button type="button" className={calm.secondary} disabled={busy} onClick={() => run('tools', async () => { await send('/api/local-vault', { action: 'pull' }); return 'The copy on the server’s own disk is up to date.' })}>Update the server’s own copy</button>
                <button type="button" className={calm.secondary} disabled={busy} onClick={() => run('tools', () => downloadFrom('/api/local-vault', `Exocortex server copy ${today()}.json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'export' }) }))}>Download the server’s own copy</button>
              </>
            )}
          </div>
          <p>If you have a newer Mac, you can also <Link href="/neocortex" className={calm.link}>train a small AI on your own memories</Link>.</p>
          {noteFor('tools')}
        </details>
      </Section>

      <Section title="Your account">
        <button type="button" className={calm.secondary} onClick={signOut}>Sign out</button>
        {mode === 'cloud' && (
          <details className={css.more}>
            <summary>Delete my account</summary>
            <p>This cancels your plan and deletes your account and every memory in it. It cannot be undone, so download your memories first.</p>
            <label htmlFor={`${id}-delete`}>Type {DELETE_WORDS} to go ahead</label>
            <input id={`${id}-delete`} autoComplete="off" className={`${calm.field} ${css.field}`} value={deleteWords} onChange={(e) => setDeleteWords(e.target.value)} />
            <button type="button" className={`${calm.secondary} ${css.danger}`} disabled={busy || deleteWords.trim() !== DELETE_WORDS} onClick={deleteAccount}>Delete my account and memories</button>
            {noteFor('account')}
          </details>
        )}
        <p className={css.foot}>
          <Link href="/welcome" className={calm.link}>About Exocortex</Link>
          <Link href="/privacy" className={calm.link}>Privacy</Link>
          <Link href="/terms" className={calm.link}>Terms</Link>
        </p>
      </Section>
    </main>
  )
}
