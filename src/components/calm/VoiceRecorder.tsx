'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useDictation } from '@/lib/use-dictation'
import css from './calm.module.css'

export interface Recording { sound: Blob; seconds: number }

const LONGEST = 30 * 60
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** An iPhone gives the microphone to one listener at a time, so there it only records. */
const canDoBoth = () => !/iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** Keeps the person's own voice, and writes down the words at the same time where the device can. */
export default function VoiceRecorder({ onRecorded, onWords, disabled }: { onRecorded: (r: Recording) => void; onWords: (words: string) => void; disabled?: boolean }) {
  const [able, setAble] = useState(false)
  const [seconds, setSeconds] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const { supported, start: listen, stop: stopListening } = useDictation(onWords)

  useEffect(() => {
    setAble(typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia))
    return () => { if (recorder.current?.state === 'recording') recorder.current.stop() }
  }, [])

  const stop = useCallback(() => {
    if (recorder.current?.state === 'recording') recorder.current.stop()
    stopListening()
  }, [stopListening])

  const start = async () => {
    setError(null)
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setError('The microphone could not be used. Check that it is allowed in your browser or phone settings.')
      return
    }
    const parts: Blob[] = []
    const began = performance.now()
    const r = new MediaRecorder(stream, { audioBitsPerSecond: 48_000 })
    const passed = () => (performance.now() - began) / 1000
    const timer = setInterval(() => { setSeconds(passed()); if (passed() > LONGEST) stop() }, 500)
    const end = () => { clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); setSeconds(null) }
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
    r.onstop = () => {
      end()
      const sound = new Blob(parts, { type: r.mimeType })
      if (sound.size) onRecorded({ sound, seconds: passed() })
      else setError('Nothing was heard. Try again.')
    }
    r.onerror = () => { end(); setError('The recording stopped. Try again.') }
    r.start(1000)
    recorder.current = r
    setSeconds(0)
    if (supported && canDoBoth()) listen()
  }

  if (!able) return null
  return (
    <>
      <button type="button" className={css.secondary} disabled={disabled && seconds === null} onClick={seconds === null ? start : stop}>
        {seconds === null ? 'Record my voice' : <><span className={css.live} aria-hidden="true" />Stop recording, {clock(seconds)}</>}
      </button>
      {error && <p role="alert" className={css.error}>{error}</p>}
    </>
  )
}
