'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'

interface Heard { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }> }
interface Listener {
  continuous: boolean; interimResults: boolean; lang: string
  onresult: (e: Heard) => void; onerror: (e: { error?: string }) => void; onend: () => void
  start: () => void; stop: () => void
}
const listenerClass = () => {
  const w = window as unknown as { SpeechRecognition?: new () => Listener; webkitSpeechRecognition?: new () => Listener }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/** Turns speech into words with what the device already has. */
export function useDictation(onWords: (words: string) => void, onInterim?: (words: string) => void) {
  const [supported, setSupported] = useState(false)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const current = useRef<Listener | null>(null)
  const words = useRef(onWords)
  const interim = useRef(onInterim)
  useEffect(() => { words.current = onWords; interim.current = onInterim })

  useEffect(() => {
    // Android gives this to apps in name only; its keyboard has a microphone that works.
    setSupported(Capacitor.getPlatform() !== 'android' && Boolean(listenerClass()))
    return () => current.current?.stop()
  }, [])

  const stop = useCallback(() => {
    current.current?.stop()
    current.current = null
    setListening(false)
    interim.current?.('')
  }, [])

  const start = useCallback(() => {
    const Class = listenerClass()
    if (!Class) return
    setError(null)
    const l = new Class()
    l.continuous = true
    l.interimResults = true
    l.lang = navigator.language?.startsWith('en') ? navigator.language : 'en-US'
    l.onresult = (e) => {
      let sure = ''
      let maybe = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const piece = e.results[i][0]?.transcript ?? ''
        if (e.results[i].isFinal) sure += piece
        else maybe += piece
      }
      interim.current?.(maybe.trim())
      if (sure.trim()) words.current(sure.trim())
    }
    l.onerror = (e) => {
      if (e.error === 'not-allowed') setError('The microphone is not allowed. You can change that in your browser or phone settings.')
      else if (e.error !== 'no-speech' && e.error !== 'aborted') setError('Speech could not be turned into words just now.')
      setListening(false)
    }
    l.onend = () => { setListening(false); interim.current?.('') }
    try {
      l.start()
      current.current = l
      setListening(true)
    } catch {
      setError('Speech could not be turned into words just now.')
    }
  }, [])

  return { supported, listening, error, start, stop }
}
