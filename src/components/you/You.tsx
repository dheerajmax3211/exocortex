'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import calm from '@/components/calm/calm.module.css'
import {
  answer, beliefsOf, bestOf, lastNight, openBrain, sayBelief, scoreOf, sealNext, thatIsWrong,
  type Answered, type Belief, type Brain, type Night, type Sealed,
} from '@/lib/brain'
import { because } from '@/lib/brain/guess'
import { chapterSpan, howOften, listOf, sayScore, saySteady } from '@/lib/brain/say'
import { whenItWas } from '@/lib/memory-return'
import OwnChoice from './OwnChoice'
import css from './you.module.css'

const FEW = 6
const LONG_ENOUGH = 15 * 60_000

/** Where a person sees how well the brain knows them, teaches it, and corrects it. */
export default function You() {
  const [brain, setBrain] = useState<Brain | null>(null)
  const [sealed, setSealed] = useState<Sealed | null>(null)
  const [told, setTold] = useState<Answered | null>(null)
  const [answers, setAnswers] = useState<Answered[]>([])
  const [beliefs, setBeliefs] = useState<Belief[] | null>(null)
  const [night, setNight] = useState<Night | null>(null)
  const [reading, setReading] = useState<{ done: number; of: number } | null>(null)
  const [all, setAll] = useState(false)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const first = await openBrain({ patience: 1500, onProgress: (done, of) => setReading(done < of ? { done, of } : null) })
      setBrain(first)
      setAnswers([...first.answers])
      setBeliefs(beliefsOf(first))
      setSealed(await sealNext(first))
      // The rest of the memories are read while the person answers.
      const whole = await openBrain({ patience: LONG_ENOUGH })
      whole.answers = first.answers
      whole.wrong = first.wrong
      setReading(null)
      setBrain(whole)
      setBeliefs(beliefsOf(whole))
      setNight(await lastNight(whole))
    } catch (e) {
      console.error(e)
      setFailed(true)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const tell = async (choice: number) => {
    if (!brain || !sealed || busy) return
    setBusy(true)
    try {
      setTold(await answer(brain, sealed, choice))
      setAnswers([...brain.answers])
    } catch (e) {
      console.error(e)
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const next = async () => {
    if (!brain) return
    try {
      const ready = await sealNext(brain)
      setTold(null)
      setSealed(ready)
    } catch (e) {
      console.error(e)
      setFailed(true)
    }
  }
  const reject = async (b: Belief) => {
    if (!brain) return
    try {
      await thatIsWrong(brain, b.id)
      setBeliefs(beliefsOf(brain))
    } catch (e) {
      console.error(e)
      setFailed(true)
    }
  }

  const score = scoreOf(answers)
  const guessed = sealed ? bestOf(sealed.guess) : 0
  const right = told !== null && told.choice === guessed
  const why = told && sealed && score.asked > 5 ? because(sealed.question, answers.filter((a) => a !== told), undefined, 2) : []
  const marks = answers.filter((a, i) => !a.question.id.startsWith('own:') && !answers.slice(0, i).some((b) => b.question.id === a.question.id)).slice(-60)

  return (
    <main className={`${calm.column} ${calm.clear}`}>
      <header className={calm.top}>
        <h1 className={calm.heading}>How well do I know you?</h1>
        <p>I guess your answer before you give it. The more you answer and write, the closer I should get.</p>
      </header>

      {failed && <p role="alert" className={calm.error}>Something went wrong on this page. <button type="button" className={calm.link} onClick={load}>Try again</button></p>}
      {!sealed && !failed && <p role="status">Thinking of something to ask you.</p>}

      {sealed && (
        <section className={css.ask} aria-live="polite">
          <h2 className={calm.heading}>{sealed.question.ask}</h2>
          <div className={css.table}>
            <div className={css.options}>
              {sealed.question.options.map((o, i) => (
                <button key={o} type="button" className={`${calm.secondary} ${css.option}`} data-chosen={told?.choice === i || undefined} aria-pressed={told ? told.choice === i : undefined} disabled={busy || told !== null} onClick={() => tell(i)}>{o}</button>
              ))}
            </div>
            <div className={css.note} data-open={told ? '' : undefined}>
              <p className={css.inside}>{told ? <>I guessed: <strong>{sealed.question.options[guessed]}</strong></> : null}</p>
              <p className={css.flap}>{told ? null : 'My guess is in here'}</p>
            </div>
          </div>
          {told && (
            <div className={css.after}>
              <p>{right ? 'I was right.' : 'I was wrong, and I will remember it.'}{score.asked <= 5 && ' I have hardly met you, so that was mostly luck.'}</p>
              {why.length > 0 && <ul>{why.map((a) => <li key={a.at}>When I asked “{a.question.ask}” you said “{a.question.options[a.choice]}”.</li>)}</ul>}
              <button type="button" className={calm.primary} onClick={next}>Ask me another</button>
            </div>
          )}
        </section>
      )}

      {marks.length > 0 && (
        <section className={css.section}>
          <div className={css.marks} role="img" aria-label={`${score.right} right and ${score.asked - score.right} wrong, oldest first`}>
            {marks.map((a) => <span key={a.at} data-right={bestOf(a.guess) === a.choice || undefined} />)}
          </div>
          <p>{sayScore(score)}</p>
          {saySteady(score) && <p>{saySteady(score)}</p>}
        </section>
      )}

      {brain && <OwnChoice brain={brain} onTaught={() => setAnswers([...brain.answers])} />}

      {reading && <p role="status" className={css.section}>Reading your memories for the first time: {reading.done.toLocaleString()} of {reading.of.toLocaleString()}. You can carry on.</p>}

      {beliefs && (
        <section className={css.section}>
          <h2 className={calm.heading}>What I think you are like</h2>
          {beliefs.length === 0
            ? <p>Nothing yet. I learn this from what you write, such as “I love swimming in the cold” or “I never lend books”. <Link href="/memories" className={calm.link}>Write something</Link></p>
            : (
              <ul className={css.beliefs}>
                {beliefs.slice(0, all ? undefined : FEW).map((b) => {
                  const said = b.said.filter((s) => s.way === b.way).at(-1)!
                  return (
                    <li key={b.id}>
                      <h3>{sayBelief(b)}.</h3>
                      <p>“{said.quote}” <span>{whenItWas(said.date, undefined, said.quote)}</span></p>
                      {b.changedFrom && <p>You used to say “{b.changedFrom.quote}” <span>{whenItWas(b.changedFrom.date, undefined, b.changedFrom.quote)}</span></p>}
                      <button type="button" className={calm.link} onClick={() => reject(b)}>That is not me</button>
                    </li>
                  )
                })}
              </ul>
            )}
          {beliefs.length > FEW && !all && <button type="button" className={calm.link} onClick={() => setAll(true)}>Show all {beliefs.length}</button>}
        </section>
      )}

      {night && night.chapters.length > 1 && (
        <section className={css.section}>
          <h2 className={calm.heading}>The chapters of your life so far</h2>
          <ol className={css.chapters}>
            {night.chapters.map((c) => (
              <li key={c.from}>
                <h3>{chapterSpan(c)}</h3>
                <p>{c.names.length > 0 ? `The time of ${listOf(c.names)}.` : c.words.length > 0 ? `You wrote about ${listOf(c.words)}.` : ''} {c.count} {c.count === 1 ? 'memory' : 'memories'}.</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {night && night.routines.length > 0 && (
        <section className={css.section}>
          <h2 className={calm.heading}>What you do again and again</h2>
          <ul className={css.beliefs}>
            {night.routines.slice(0, FEW).map((r) => (
              <li key={r.id}>
                <h3>“{r.example.text}”</h3>
                <p>{howOften(r)}, {r.ids.length} times{r.stopped ? `. You stopped after ${whenItWas(r.last)}.` : ' so far.'}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {night && night.links.length > 0 && (
        <section className={css.section}>
          <h2 className={calm.heading}>Days that belong together</h2>
          {night.links.map((l) => (
            <div key={l.a.id} className={css.pair}>
              {[l.a, l.b].map((m) => (
                <figure key={m.id} className={calm.memory}>
                  <blockquote>{m.text}</blockquote>
                  <figcaption>{whenItWas(m.date, undefined, m.text)}</figcaption>
                </figure>
              ))}
            </div>
          ))}
        </section>
      )}

      <section className={`${css.section} ${calm.note}`}>
        <p>All of this is worked out and kept on this device. I learn from what you write and what you answer. I am a record of you that gets better at guessing, not a living mind.</p>
      </section>
    </main>
  )
}
