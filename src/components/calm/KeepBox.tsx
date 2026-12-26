'use client'

import { useId, useState } from 'react'
import InstantVoiceMic from '@/components/add/InstantVoiceMic'
import { keepVoice } from '@/lib/brain'
import { saveMemory } from '@/lib/save-memory'
import HearIt from './HearIt'
import VoiceRecorder, { type Recording } from './VoiceRecorder'
import css from './calm.module.css'

/** Where a person writes or speaks something to keep. */
export default function KeepBox({ label, rows = 3, onKept }: { label: string; rows?: number; onKept: (kept: { id: string; text: string; voiceLost: boolean }) => void }) {
  const id = useId()
  const [text, setText] = useState('')
  const [voice, setVoice] = useState<Recording | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const add = (words: string) => setText((n) => (n ? `${n.trimEnd()} ${words}` : words))

  const keep = async () => {
    const words = text.trim()
    if (!words || saving) return
    setSaving(true)
    setError(null)
    try {
      const memory = await saveMemory(words)
      setText('')
      let voiceLost = false
      if (voice) {
        try {
          await keepVoice(memory, voice.sound, voice.seconds)
          setVoice(null)
        } catch (e) {
          console.error(e)
          voiceLost = true
          setError('Your words are kept, but the recording did not fit on this device.')
        }
      }
      onKept({ id: memory, text: words, voiceLost })
    } catch (e) {
      setError(`${e instanceof Error ? e.message : 'It was not saved.'} Your words are still in the box.`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <label htmlFor={id} className={css.label}>{label}</label>
      <textarea id={id} className={css.field} rows={rows} value={text} onChange={(e) => setText(e.target.value)} />
      {voice && (
        <p className={css.voice}>
          Your voice is ready. <HearIt of={voice} /> <button type="button" className={css.link} onClick={() => setVoice(null)}>Throw it away</button>
          {!text.trim() && <span>Write a few words about it, so it can be found later.</span>}
        </p>
      )}
      <div className={css.actions}>
        <button type="button" className={css.primary} onClick={keep} disabled={!text.trim() || saving}>{saving ? 'Keeping it' : 'Keep this memory'}</button>
        <InstantVoiceMic className={css.secondary} label="Speak it" disabled={saving} onTranscript={add} />
        {!voice && <VoiceRecorder onRecorded={setVoice} onWords={add} disabled={saving} />}
      </div>
      {error && <p role="alert" className={css.error}>{error}</p>}
    </div>
  )
}
