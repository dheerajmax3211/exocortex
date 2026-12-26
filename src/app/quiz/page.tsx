'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import calm from '@/components/calm/calm.module.css'
import ToolPage from '@/components/calm/ToolPage'
import { isLocalFirstMode } from '@/lib/local-runtime/local-brain-client'

interface Question { question?: string; message?: string; entity_id?: string; correct_answer?: string; question_type?: string }
interface Result { correct: boolean; correctAnswer: string; message: string }

export default function QuizPage() {
  const [question, setQuestion] = useState<Question | null>(null)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [onDevice, setOnDevice] = useState(false)

  const next = useCallback(async () => {
    setQuestion(null)
    setResult(null)
    setAnswer('')
    setProblem(null)
    try {
      const res = await fetch('/api/quiz')
      if (!res.ok) throw new Error(res.status === 401 ? 'Sign in to be asked about your memories.' : 'A question could not be found just now.')
      setQuestion(await res.json())
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'A question could not be found just now.')
    }
  }, [])

  useEffect(() => {
    if (isLocalFirstMode()) setOnDevice(true)
    else void next()
  }, [next])

  const check = async (e: FormEvent) => {
    e.preventDefault()
    if (!question || !answer.trim()) return
    setBusy(true)
    setProblem(null)
    try {
      const res = await fetch('/api/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_id: question.entity_id, answer: answer.trim(), correct_answer: question.correct_answer, question_type: question.question_type }),
      })
      if (!res.ok) throw new Error()
      setResult(await res.json())
    } catch {
      setProblem('Your answer could not be checked. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ToolPage title="Test your memory" about="Short questions about things you wrote down. What you miss comes round again sooner.">
      {onDevice && <p>The questions are made from memories in your account, and yours are kept only on this device. You can change that in <Link href="/settings" className={calm.link}>Settings</Link>.</p>}
      {!onDevice && !question && !problem && <p role="status">Finding a question.</p>}
      {question?.question && (
        <form onSubmit={check} className={calm.form}>
          <h2 className={calm.heading}>{question.question}</h2>
          <label>Your answer
            <input className={calm.field} value={answer} onChange={(e) => setAnswer(e.target.value)} disabled={Boolean(result)} autoComplete="off" autoFocus />
          </label>
          {!result && <button type="submit" className={calm.primary} disabled={busy || !answer.trim()}>Check</button>}
        </form>
      )}
      {result && (
        <div role="status">
          <p className={calm.said}>{result.correct ? 'That is right.' : <>Not quite. You wrote down <strong>{result.correctAnswer}</strong>.</>}</p>
          <div className={calm.actions}><button type="button" className={calm.primary} onClick={next}>Next question</button></div>
        </div>
      )}
      {question && !question.question && <p>There is nothing to ask about yet. <Link href="/memories" className={calm.link}>Write a memory</Link></p>}
      {problem && <p role="alert" className={calm.error}>{problem} <button type="button" className={calm.link} onClick={next}>Try again</button></p>}
    </ToolPage>
  )
}
