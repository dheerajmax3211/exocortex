'use client'

import { useId, useState, type FormEvent } from 'react'
import calm from '@/components/calm/calm.module.css'
import { answer, whatWouldIDo, type Brain, type Would } from '@/lib/brain'
import { whenItWas } from '@/lib/memory-return'
import css from './you.module.css'

/** A choice the person is facing, in their own words. */
export default function OwnChoice({ brain, onTaught }: { brain: Brain; onTaught: () => void }) {
  const id = useId()
  const [text, setText] = useState('')
  const [would, setWould] = useState<Would | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const think = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim() || busy) return
    setBusy(true)
    setNote(null)
    setWould(null)
    try {
      const w = await whatWouldIDo(brain, text)
      if (w) setWould(w)
      else setNote('Write it as a choice, such as “Should I take the job in Berlin or stay in Leeds?”')
    } catch (err) {
      console.error(err)
      setNote('I could not think about that just now. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const chose = async (choice: number) => {
    if (!would || busy) return
    setBusy(true)
    try {
      await answer(brain, would, choice)
      setWould(null)
      setText('')
      setNote('Thank you. I will remember that.')
      onTaught()
    } catch (err) {
      console.error(err)
      setNote('Your choice could not be kept. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={css.section}>
      <h2 className={calm.heading}>What would you do?</h2>
      <form onSubmit={think} className={css.own}>
        <label htmlFor={id}>Tell me a choice you are facing.</label>
        <input id={id} type="text" className={calm.field} autoComplete="off" placeholder="Should I sell the car or keep it?" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className={calm.primary} disabled={!text.trim() || busy}>{busy ? 'Thinking' : 'Guess what I would do'}</button>
      </form>
      {note && <p role="status">{note}</p>}
      {would && (
        <div className={css.would} aria-live="polite">
          <p className={css.verdict}>{would.sure
            ? `I think you would choose “${would.question.options[would.best]}”.`
            : `I do not know you well enough to say. My weak guess is “${would.question.options[would.best]}”.`}</p>
          {would.why.length > 0 && <ul>{would.why.map((a) => <li key={a.at}>You chose “{a.question.options[a.choice]}” when it was “{a.question.ask}”</li>)}</ul>}
          {would.memories.map(({ memory }) => (
            <figure key={memory.id} className={calm.memory}>
              <blockquote>{memory.text}</blockquote>
              <figcaption>{whenItWas(memory.date, undefined, memory.text)}</figcaption>
            </figure>
          ))}
          <p>This is what I expect you to do, not what is best. What did you choose?</p>
          <div className={css.options}>{would.question.options.map((o, i) => <button key={o} type="button" className={`${calm.secondary} ${css.option}`} disabled={busy} onClick={() => chose(i)}>{o}</button>)}</div>
        </div>
      )}
    </section>
  )
}
