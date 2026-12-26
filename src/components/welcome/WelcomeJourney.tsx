'use client'

import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { IN_PHONE_APP } from '@/lib/in-phone'
import { useRouter } from 'next/navigation'
import { PAID_PRICE } from '@/lib/price'
import InstantVoiceMic from '@/components/add/InstantVoiceMic'
import { ingestMemoryLocally, setStorageMode } from '@/lib/local-runtime/local-brain-client'
import {
  CHAPTERS, FIRST_YEAR, MEMORIES, QUESTIONS, SENTENCE, chapterAt, chapterOpacity, clamp01, mix, sampleLight, sampleStory, smooth, type Vec3,
} from './valley/story'
import type { FrameInfo, ValleyScene } from './valley/ValleyScene'
import css from './welcome.module.css'

const DARK_INK: Vec3 = [20, 27, 78]
const LIGHT_INK: Vec3 = [255, 246, 224]
const paint = (c: Vec3, a = 1) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')} / ${a})`

const INSIDE = [
  { name: 'Speak it or type it', text: 'Your exact words are kept as you said them.' },
  { name: 'Walk through your mind', text: 'A 3D brain of the people, places and things you mention, and how they connect.' },
  { name: 'Ask about your own life', text: 'Answers come with the memory they were found in, so you can check.' },
  { name: 'Be reminded', text: 'An old day comes back to you, along with the plans you made.' },
  { name: 'Bring the past with you', text: 'Import Markdown notes, calendar files and ChatGPT or Claude exports.' },
  { name: 'Take it all with you', text: 'Save an encrypted copy of everything from Settings, whenever you like.' },
]

function Chapter({ index, place, className, children }: {
  index: number
  place: (index: number, el: HTMLDivElement | null) => void
  className: string
  children: ReactNode
}) {
  return (
    <div
      ref={(el) => place(index, el)}
      className={`${css.chapter} ${className}`}
      style={index === 0 ? undefined : { opacity: 0, visibility: 'hidden' }}
    >
      {children}
    </div>
  )
}

export default function WelcomeJourney() {
  const router = useRouter()
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const track = useRef<HTMLElement>(null)
  const details = useRef<HTMLElement>(null)
  const chapters = useRef<Array<HTMLElement | null>>([])
  const words = useRef<Array<HTMLSpanElement | null>>([])
  const names = useRef<Array<HTMLButtonElement | null>>([])
  const year = useRef<HTMLSpanElement>(null)
  const scene = useRef<ValleyScene | null>(null)
  const picked = useRef({ memory: 0, question: 0 })

  const [painted, setPainted] = useState(false)
  const [failed, setFailed] = useState(false)
  const [chapter, setChapter] = useState(0)
  const [memory, setMemory] = useState(0)
  const [question, setQuestion] = useState(0)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  /** Puts the words, colours and names where the walk has reached. */
  const show = useCallback((p: number, labels?: FrameInfo['labels']) => {
    const el = root.current
    if (!el) return
    const light = sampleLight(p)
    const story = sampleStory(p)
    const ink = smooth(0.3, 0.62, light.ink)
    el.style.setProperty('--ink', `rgb(${DARK_INK.map((v, i) => Math.round(mix(v, LIGHT_INK[i], ink))).join(' ')})`)
    el.style.setProperty('--paper', ink > 0.5 ? 'rgb(20 27 78)' : 'rgb(255 246 224)')
    el.style.setProperty('--halo', paint(ink > 0.5 ? light.zenith : light.horizon, 0.9))
    el.style.setProperty('--wash', paint(ink > 0.5 ? light.zenith : light.horizon, 0.78))
    el.style.setProperty('--wash-0', paint(ink > 0.5 ? light.zenith : light.horizon, 0))
    el.style.setProperty('--sky-top', paint(light.zenith))
    el.style.setProperty('--sky-mid', paint(light.middle))
    el.style.setProperty('--sky-low', paint(light.horizon))

    CHAPTERS.forEach((_, i) => {
      const box = chapters.current[i]
      if (!box) return
      const o = chapterOpacity(i, p)
      box.style.opacity = String(o)
      box.style.visibility = o < 0.01 ? 'hidden' : 'visible'
      box.inert = o < 0.5
    })
    SENTENCE.forEach((s, i) => words.current[i]?.style.setProperty('opacity', String(mix(0.16, 1, smooth(s.at, s.at + 0.022, p)))))
    if (year.current) year.current.textContent = String(story.year)

    const connect = CHAPTERS.findIndex((c) => c.id === 'connect')
    MEMORIES.forEach((_, i) => {
      const b = names.current[i]
      if (!b) return
      const l = labels?.[i]
      const o = l?.visible ? chapterOpacity(connect, p) * smooth(0.46 + i * 0.008, 0.48 + i * 0.008, p) : 0
      b.style.opacity = String(o)
      b.style.visibility = o < 0.01 ? 'hidden' : 'visible'
      if (l) b.dataset.flip = String(l.x > el.clientWidth * 0.55)
      if (l) b.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px)`
    })

    if (scene.current) {
      const id = CHAPTERS[chapterAt(p)].id
      scene.current.hot = id === 'connect' ? picked.current.memory : id === 'ask' ? QUESTIONS[picked.current.question].memory : -1
    }
    setChapter(chapterAt(p))
  }, [])

  useEffect(() => {
    const view = canvas.current
    if (!view) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let live = true
    let broken = false

    const read = () => {
      const t = track.current
      if (!t) return
      const vh = window.innerHeight
      const raw = clamp01((window.scrollY - t.offsetTop) / Math.max(1, t.offsetHeight - vh))
      const p = still ? CHAPTERS[chapterAt(raw)].rest : raw
      const s = scene.current
      if (s) {
        s.target = p
        s.after = Math.max(0, (window.scrollY - t.offsetTop - t.offsetHeight + vh) / vh)
        s.covered = (details.current?.getBoundingClientRect().top ?? 1) <= 0
      }
      if (!s || broken) show(p)
    }
    const fail = () => { if (live) { broken = true; setFailed(true); read() } }
    const resize = () => { scene.current?.resize(); read() }

    read()
    window.addEventListener('scroll', read, { passive: true })
    window.addEventListener('resize', resize)
    import('./valley/ValleyScene')
      .then(({ ValleyScene }) => {
        if (!live) return
        scene.current = new ValleyScene({
          canvas: view,
          small: window.innerWidth < 820 || (navigator.hardwareConcurrency || 8) <= 4,
          still,
          onReady: () => setPainted(true),
          onFrame: (info) => { if (!broken) show(info.progress, info.labels) },
          onFail: fail,
        })
        read()
      })
      .catch(fail)

    return () => {
      live = false
      window.removeEventListener('scroll', read)
      window.removeEventListener('resize', resize)
      scene.current?.dispose()
      scene.current = null
    }
  }, [show])

  const goTo = (i: number) => {
    const t = track.current
    if (!t) return
    window.scrollTo({ top: t.offsetTop + CHAPTERS[i].rest * (t.offsetHeight - window.innerHeight) })
  }

  const pickMemory = (i: number) => { picked.current.memory = i; setMemory(i) }
  const pickQuestion = (i: number) => { picked.current.question = i; setQuestion(i) }

  const start = () => {
    setStorageMode('local')
    router.push('/memories')
  }

  const keep = async () => {
    const text = note.trim()
    if (!text || saving) return
    setSaving(true)
    setSaveError(null)
    try {
      await ingestMemoryLocally(text, { source: 'welcome' })
      setStorageMode('local')
      router.push('/memories')
    } catch {
      setSaveError('This browser would not save it. Private windows often block storage. Copy your words, then try a normal window.')
      setSaving(false)
    }
  }

  const onMove = (e: PointerEvent) => scene.current?.move(e.clientX, e.clientY)
  const inBrain = CHAPTERS[chapter].id === 'brain'
  const onDown = (e: PointerEvent) => {
    if (!inBrain || (e.target as HTMLElement).closest('a, button, textarea, input')) return
    scene.current?.move(e.clientX, e.clientY)
    scene.current?.grab(true)
  }
  const release = () => scene.current?.grab(false)

  const place = useCallback((i: number, el: HTMLDivElement | null) => { chapters.current[i] = el }, [])
  const answer = QUESTIONS[question]
  const source = MEMORIES[answer.memory]

  return (
    <div
      ref={root}
      className={css.root}
      onPointerMove={onMove}
      onPointerDown={onDown}
      onPointerUp={release}
      onPointerCancel={() => scene.current?.leave()}
      onPointerLeave={() => scene.current?.leave()}
    >
      <div className={css.backdrop} aria-hidden="true">
        <canvas ref={canvas} className={css.canvas} data-painted={painted && !failed} />
      </div>

      <header className={css.header}>
        <Link href="/welcome" className={css.mark}>Exocortex</Link>
        <nav className={css.headerLinks} aria-label="Account">
          <a href="#keep" className={css.quietLink}>Skip the walk</a>
          {!IN_PHONE_APP && <Link href="/auth/login" className={css.quietLink}>Sign in</Link>}
        </nav>
      </header>

      <main>
        <section ref={track} className={css.track} aria-label="A walk through one memory">
          <div className={css.stage} data-grab={inBrain}>
            <Chapter index={0} place={place} className={`${css.open}`}>
              <h1 className={css.title}>We grow old. Our&nbsp;memories shouldn’t.</h1>
              <p className={css.lead}>Exocortex remembers the days you won’t.</p>
              <div className={css.actions}>
                <button type="button" className={css.primary} onClick={start}>Start free</button>
                <button type="button" className={css.secondary} onClick={() => goTo(1)}>Walk in</button>
              </div>
            </Chapter>

            <Chapter index={1} place={place} className={`${css.forget}`}>
              <h2 className={css.heading}>One day, this morning will be gone.</h2>
              <p className={css.lead}>First the hills. Then the faces. Last of all, the house.</p>
            </Chapter>

            <Chapter index={2} place={place} className={`${css.low}`}>
              <h2 className={css.sentence}>
                {SENTENCE.map((s, i) => (
                  <span key={s.text} ref={(el) => { words.current[i] = el }}>{s.text} </span>
                ))}
              </h2>
              <p className={css.lead}>Say it once. Your words are kept, and so is the morning.</p>
            </Chapter>

            <Chapter index={3} place={place} className={`${css.low} ${css.connect}`}>
              <h2 className={css.heading}>Every memory leads to another.</h2>
              <p className={css.lead}>The people and places you mention are joined for you.{!failed && ' Choose a light.'}</p>
              <figure className={css.memory} aria-live="polite">
                <blockquote>{MEMORIES[memory].text}</blockquote>
                <figcaption>{MEMORIES[memory].date}</figcaption>
              </figure>
            </Chapter>
            {MEMORIES.map((m, i) => (
              <button
                key={m.name}
                type="button"
                ref={(el) => { names.current[i] = el }}
                className={css.name}
                style={{ opacity: 0, visibility: 'hidden' }}
                aria-pressed={memory === i}
                onClick={() => pickMemory(i)}
                onPointerEnter={(e) => { if (e.pointerType === 'mouse') pickMemory(i) }}
                onFocus={() => pickMemory(i)}
              >
                <span>{m.name}</span>
              </button>
            ))}

            <Chapter index={4} place={place} className={`${css.low}`}>
              <h2 className={css.heading}>Ask, and it takes you back.</h2>
              <div className={css.questions} role="group" aria-label="Example questions">
                {QUESTIONS.map((q, i) => (
                  <button key={q.q} type="button" aria-pressed={question === i} onClick={() => pickQuestion(i)}>{q.q}</button>
                ))}
              </div>
              <div aria-live="polite" key={question} className={css.answer}>
                <p>{answer.a}</p>
                <figure className={css.memory}>
                  <blockquote>{source.text}</blockquote>
                  <figcaption>Your words, {source.date}</figcaption>
                </figure>
              </div>
            </Chapter>

            <Chapter index={5} place={place} className={`${css.years}`}>
              <p className={css.year}><span ref={year}>{FIRST_YEAR}</span></p>
              <h2 className={css.heading}>You will change. That morning won’t.</h2>
            </Chapter>

            <Chapter index={6} place={place} className={`${css.low}`}>
              <h2 className={css.heading}>A whole life, in a place you can walk through.</h2>
              <p className={css.lead}>Every light is a day you kept.{!failed && ' Drag to turn it.'}</p>
              <div className={css.actions}>
                <button type="button" className={css.primary} onClick={start}>Start free</button>
                {!failed && <button type="button" className={css.secondary} onClick={() => scene.current?.nudge(0.05)}>Turn it</button>}
              </div>
            </Chapter>
          </div>
        </section>

        <section id="keep" className={css.keep}>
          <div className={css.keepInner}>
            <h2 className={css.heading}>Now one of yours.</h2>
            <label htmlFor="first-memory" className={css.lead}>What is a day you never want to lose?</label>
            <textarea
              id="first-memory"
              className={css.field}
              rows={4}
              value={note}
              onChange={(e) => { setNote(e.target.value); scene.current?.spark() }}
              aria-describedby="first-memory-help"
            />
            <div className={css.actions}>
              <button type="button" className={css.primary} onClick={keep} disabled={!note.trim() || saving}>
                {saving ? 'Keeping it' : 'Keep this memory'}
              </button>
              <InstantVoiceMic onTranscript={(t) => { setNote((n) => (n ? `${n.trimEnd()} ${t}` : t)); scene.current?.spark() }} disabled={saving} className={css.secondary} label="Speak it" />
            </div>
            <p id="first-memory-help" className={css.small}>No account needed. It is saved in this browser, on this device.</p>
            {saveError && <p role="alert" className={css.error}>{saveError}</p>}
          </div>
        </section>

        <section ref={details} className={css.details}>
          <h2 className={css.heading}>What it does for you</h2>
          <dl className={css.list}>
            {INSIDE.map((f) => (
              <div key={f.name}>
                <dt>{f.name}</dt>
                <dd>{f.text}</dd>
              </div>
            ))}
          </dl>
          <div className={css.plans}>
            <p><strong>Free</strong> on this device, for as many memories as you like.</p>
            {!IN_PHONE_APP && <p><strong>{PAID_PRICE}</strong> to keep them in step across your devices.</p>}
            <div className={css.actions}>
              <button type="button" className={css.primary} onClick={start}>Start free</button>
              {!IN_PHONE_APP && <Link href="/auth/login" className={css.secondary}>Create an account</Link>}
            </div>
          </div>
          <footer className={css.footer}>
            <span>The valley and its memories are invented.</span>
            <span><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></span>
          </footer>
        </section>
      </main>

      <nav className={css.steps} aria-label="Parts of the walk">
        {CHAPTERS.map((c, i) => (
          <button key={c.id} type="button" aria-current={chapter === i ? 'step' : undefined} onClick={() => goTo(i)}>
            <span>{c.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
