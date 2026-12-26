'use client'

import { useEffect, useState } from 'react'
import { phoneAiState, type PhoneAiState } from '@/lib/native/phone-ai'

const WORDS: Record<PhoneAiState, string> = {
  ready: 'This phone has its own AI, and Ask uses it. Your memories are read here and never leave the phone.',
  preparing: 'This phone has its own AI, and is still getting it ready. Until then, Ask looks for the same words.',
  off: 'This phone has its own AI, but it is turned off. Turn it on in the phone’s Settings, under Apple Intelligence. Until then, Ask looks for the same words.',
  missing: 'This phone does not have its own AI, so Ask looks for the same words. Names, places and dates work best.',
}

/** Says whether this phone has its own AI, and looks again when the person comes back from the phone's settings. */
export default function PhoneAiStatus() {
  const [state, setState] = useState<PhoneAiState | null>(null)
  useEffect(() => {
    const look = () => { if (!document.hidden) phoneAiState().then(setState) }
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [])
  return <p role="status">{state ? WORDS[state] : 'Checking this phone.'}</p>
}
