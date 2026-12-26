'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import calm from '@/components/calm/calm.module.css'
import ToolPage from '@/components/calm/ToolPage'
import { isLocalFirstMode } from '@/lib/local-runtime/local-brain-client'
import { saveMemory } from '@/lib/save-memory'

const QUESTIONS = [
  { key: 'school', ask: 'Where were you?', hint: 'The school, the workplace or the town.' },
  { key: 'classTeacher', ask: 'Who was in charge?', hint: 'A class teacher, a boss, a coach.' },
  { key: 'subjectTeachers', ask: 'Who taught you, and what?', hint: 'Mrs. Sharma taught maths.' },
  { key: 'classmates', ask: 'Who was around you?', hint: 'Classmates, neighbours, people at work.' },
  { key: 'friends', ask: 'Who were your closest friends?', hint: 'And what you did together.' },
  { key: 'memorableEvents', ask: 'What do you still remember?', hint: 'A trip, a match, a good day, a bad one.' },
] as const
const EMPTY = Object.fromEntries(QUESTIONS.map((q) => [q.key, ''])) as Record<(typeof QUESTIONS)[number]['key'], string>

export default function BackfillPage() {
  const [name, setName] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [answers, setAnswers] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)

  const written = QUESTIONS.filter((q) => answers[q.key].trim())

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      if (isLocalFirstMode()) {
        const years = [from, to].map((y) => y.trim()).filter(Boolean).join(' to ')
        for (const q of written) await saveMemory(`${name.trim()}${years ? ` (${years})` : ''}. ${answers[q.key].trim()}`)
      } else {
        const res = await fetch('/api/backfill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ period_name: name.trim(), start_date: from.trim() || null, end_date: to.trim() || null, fields: answers }),
        })
        const data = await res.json().catch(() => ({})) as { success?: boolean }
        if (!res.ok || !data.success) throw new Error(res.status === 401 ? 'Sign in to save this.' : 'It was not saved. Check your connection and try again.')
      }
      setNote({ text: `${name.trim()} is kept.` })
      setName(''); setFrom(''); setTo(''); setAnswers(EMPTY)
    } catch (err) {
      setNote({ text: err instanceof Error ? err.message : 'It was not saved. Try again.', bad: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <ToolPage title="An earlier time in your life" about="Pick a time, then answer whatever you still remember. Leave the rest empty.">
      <form onSubmit={save} className={calm.form}>
        <label>Which time?
          <input required className={calm.field} value={name} onChange={(e) => setName(e.target.value)} placeholder="8th grade, my first job, the year in Pune" />
        </label>
        <div className="grid w-full grid-cols-2 gap-4">
          <label>From
            <input className={calm.field} value={from} onChange={(e) => setFrom(e.target.value)} placeholder="2012" pattern="\d{4}(-\d{2}(-\d{2})?)?" title="A year, like 2012, or a date, like 2012-06-01" />
          </label>
          <label>To
            <input className={calm.field} value={to} onChange={(e) => setTo(e.target.value)} placeholder="2013" pattern="\d{4}(-\d{2}(-\d{2})?)?" title="A year, like 2013, or a date, like 2013-05-31" />
          </label>
        </div>
        {QUESTIONS.map((q) => (
          <label key={q.key}>{q.ask}
            <span>{q.hint}</span>
            <textarea rows={2} className={calm.field} value={answers[q.key]} onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })} />
          </label>
        ))}
        <button type="submit" className={calm.primary} disabled={busy || !name.trim() || !written.length}>{busy ? 'Keeping it' : 'Keep these memories'}</button>
      </form>
      {note && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? calm.error : calm.said} style={{ marginTop: '1rem' }}>{note.text} {!note.bad && <Link href="/timeline" className={calm.link}>See it in your timeline</Link>}</p>}
    </ToolPage>
  )
}
