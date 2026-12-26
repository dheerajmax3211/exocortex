'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import CalmPage from '@/components/calm/CalmPage'
import calm from '@/components/calm/calm.module.css'
import { setStorageMode } from '@/lib/local-runtime/local-brain-client'
import { phoneNumber, waysFrom } from '@/lib/sign-in-ways'
import { createClient } from '@/lib/supabase/client'
import css from './login.module.css'

const WAYS = waysFrom(process.env.NEXT_PUBLIC_SIGN_IN_WAYS)
const NAMES = { apple: 'Apple', google: 'Google' } as const

export default function LoginPage() {
  const [by, setBy] = useState<'email' | 'phone'>('email')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('problem') === 'link') setNote({ text: 'That sign-in did not go through. A link works once, and only for a short time. Try again.', bad: true })
  }, [])

  const stayHere = () => {
    setStorageMode('local')
    window.location.assign('/memories')
  }

  const run = async (work: (auth: ReturnType<typeof createClient>['auth']) => Promise<void>) => {
    setBusy(true)
    setNote(null)
    try {
      if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) throw new Error('Accounts are not set up on this server. You can still keep memories on this device.')
      await work(createClient().auth)
    } catch (err) {
      setNote({ text: (err as Error)?.message || 'That did not work. Try again.', bad: true })
    } finally {
      setBusy(false)
    }
  }
  const redirectTo = () => `${window.location.origin}/auth/callback`

  const withService = (provider: 'apple' | 'google') => run(async (auth) => {
    const { error } = await auth.signInWithOAuth({ provider, options: { redirectTo: redirectTo() } })
    if (error) throw error
  })
  const sendLink = (e: FormEvent) => {
    e.preventDefault()
    void run(async (auth) => {
      const { error } = await auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } })
      if (error) throw error
      setNote({ text: `Check ${email} for a link. Open it on this device to sign in.` })
    })
  }
  const sendCode = (e: FormEvent) => {
    e.preventDefault()
    void run(async (auth) => {
      const number = phoneNumber(phone)
      if (!number) throw new Error('Start the number with + and your country, such as +44 or +1.')
      const { error } = await auth.signInWithOtp({ phone: number })
      if (error) throw error
      setSentTo(number)
    })
  }
  const checkCode = (e: FormEvent) => {
    e.preventDefault()
    void run(async (auth) => {
      const { error } = await auth.verifyOtp({ phone: sentTo!, token: code.trim(), type: 'sms' })
      if (error) throw error
      window.location.assign('/auth/done')
    })
  }

  return (
    <CalmPage bare>
      <main className={`${calm.scene} ${css.page}`}>
        <div className={`${calm.sceneText} ${css.box}`}>
          <h1 className={calm.heading}>Sign in</h1>

          {WAYS.map((w) => w !== 'phone' && <button key={w} type="button" className={`${calm.secondary} ${css.way}`} disabled={busy} onClick={() => withService(w)}>Continue with {NAMES[w]}</button>)}

          {by === 'email' && (
            <form onSubmit={sendLink} className={calm.form}>
              <label>Your email <span>We send you a link. There is no password to remember.</span>
                <input type="email" required autoComplete="email" className={calm.field} value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <button type="submit" className={calm.primary} disabled={busy}>{busy ? 'Sending the link' : 'Send me a link'}</button>
            </form>
          )}
          {by === 'phone' && !sentTo && (
            <form onSubmit={sendCode} className={calm.form}>
              <label>Your phone number <span>We send you a code by text message.</span>
                <input type="tel" required autoComplete="tel" placeholder="+44 7700 900123" className={calm.field} value={phone} onChange={(e) => setPhone(e.target.value)} />
              </label>
              <button type="submit" className={calm.primary} disabled={busy}>{busy ? 'Sending the code' : 'Send me a code'}</button>
            </form>
          )}
          {by === 'phone' && sentTo && (
            <form onSubmit={checkCode} className={calm.form}>
              <label>The code we sent to {sentTo}
                <input type="text" required inputMode="numeric" autoComplete="one-time-code" className={calm.field} value={code} onChange={(e) => setCode(e.target.value)} />
              </label>
              <button type="submit" className={calm.primary} disabled={busy}>{busy ? 'Checking' : 'Sign in'}</button>
              <button type="button" className={calm.link} onClick={() => { setSentTo(null); setCode('') }}>Use another number</button>
            </form>
          )}
          {note && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? calm.error : calm.said}>{note.text}</p>}
          {WAYS.includes('phone') && <p><button type="button" className={calm.link} onClick={() => { setBy(by === 'email' ? 'phone' : 'email'); setNote(null) }}>{by === 'email' ? 'Use my phone number' : 'Use my email'}</button></p>}

          <p>No account? <button type="button" className={calm.link} onClick={stayHere}>Keep memories on this device only</button></p>
          {process.env.NODE_ENV === 'development' && <p><a href="/api/auth/dev-login" className={calm.link}>Developer sign-in</a></p>}
          <p className={css.foot}>
            <Link href="/welcome" className={calm.link}>About Exocortex</Link>
            <Link href="/privacy" className={calm.link}>Privacy</Link>
            <Link href="/terms" className={calm.link}>Terms</Link>
          </p>
        </div>
      </main>
    </CalmPage>
  )
}
