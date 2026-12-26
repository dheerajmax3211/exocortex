'use client'

import { useEffect, useRef, useState } from 'react'
import { voiceOf } from '@/lib/brain'
import { clock, type Recording } from './VoiceRecorder'
import css from './calm.module.css'

/** Plays a recording: one just made, or the one kept with a memory. */
export default function HearIt({ of, label = 'Hear it' }: { of: string | Recording; label?: string }) {
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)
  const url = useRef<string | null>(null)

  const end = () => {
    audio.current?.pause()
    audio.current = null
    if (url.current) URL.revokeObjectURL(url.current)
    url.current = null
    setPlaying(false)
  }
  useEffect(() => end, [])

  const play = async () => {
    setFailed(false)
    try {
      const kept = typeof of === 'string' ? await voiceOf(of) : null
      const sound = typeof of === 'string' ? kept && new Blob([kept.data], { type: kept.type }) : of.sound
      if (!sound) throw new Error('There is no recording')
      url.current = URL.createObjectURL(sound)
      audio.current = new Audio(url.current)
      audio.current.onended = end
      await audio.current.play()
      setPlaying(true)
    } catch (e) {
      console.error(e)
      end()
      setFailed(true)
    }
  }

  return (
    <>
      <button type="button" className={css.link} onClick={playing ? end : play}>{playing ? 'Stop' : typeof of === 'string' ? label : `${label}, ${clock(of.seconds)}`}</button>
      {failed && <span role="alert"> The recording could not be played.</span>}
    </>
  )
}
