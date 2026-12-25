'use client'

import { useState, useRef, useEffect } from 'react'
import BottomSheet from '../ui/BottomSheet'
import ReviewSheet from './ReviewSheet'
import { AudioRecorder } from './AudioRecorder'
import InstantVoiceMic from './InstantVoiceMic'
import { subscribeMicVerified } from '@/lib/voice-support'
import {
  inferHistoricalEventDate,
  ingestMemoryLocally,
  isLocalFirstMode,
  resonateLocally,
} from '@/lib/local-runtime/local-brain-client'
import { resolveFutureDateFromSentence } from '@/lib/neuro-symbolic'

interface AddMemorySheetProps {
  isOpen: boolean
  onClose: () => void
  initialText?: string
}

export default function AddMemorySheet({ isOpen, onClose, initialText = '' }: AddMemorySheetProps) {
  const [text, setText] = useState(initialText)
  const [customEventDate, setCustomEventDate] = useState('')
  const [interimVoice, setInterimVoice] = useState('')
  const [micVerified, setMicVerified] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [showReview, setShowReview] = useState(false)
  const [extractedData, setExtractedData] = useState<any>(null)
  const [isPolling, setIsPolling] = useState(false)
  const [pollStep, setPollStep] = useState(0)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [resonanceMatches, setResonanceMatches] = useState<
    Array<{ id: string; date: string; title: string; excerpt: string; reason: string; kind: string }>
  >([])
  
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    return subscribeMicVerified(setMicVerified)
  }, [])

  // Live Associative Resonance as the user types a new memory
  useEffect(() => {
    const trimmed = text.trim()
    if (!isOpen || trimmed.length < 16) {
      setResonanceMatches([])
      return
    }
    const timer = setTimeout(async () => {
      try {
        if (isLocalFirstMode()) {
          const matches = await resonateLocally(trimmed, 3)
          setResonanceMatches(matches)
          return
        }
        const res = await fetch('/api/resonate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: trimmed, limit: 3 }),
        })
        if (res.ok) {
          const data = await res.json()
          setResonanceMatches(Array.isArray(data.matches) ? data.matches : [])
        }
      } catch {
        // non-blocking associative whisper
      }
    }, 320)
    return () => clearTimeout(timer)
  }, [text, isOpen])

  useEffect(() => {
    if (isOpen && initialText) {
      setText(initialText)
    }
  }, [isOpen, initialText])

  useEffect(() => {
    if (isOpen && textareaRef.current && !showReview) {
      setTimeout(() => textareaRef.current?.focus(), 300)
    }
  }, [isOpen, showReview])

  const handleSubmit = async () => {
    if (!text.trim()) return
    setErrorMessage(null)
    setIsProcessing(true)

    try {
      if (isLocalFirstMode()) {
        await ingestMemoryLocally(text, {
          eventDate: customEventDate || undefined,
          source: 'local_quick_add',
        })
        setText('')
        setCustomEventDate('')
        setResonanceMatches([])
        onClose()
        return
      }

      const payloadText = customEventDate ? `[Date: ${customEventDate}] ${text}` : text
      const res = await fetch('/api/ingest?async=true', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: payloadText, event_date: customEventDate || undefined })
      })
      
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to ingest memory');
      }
      
      let data = await res.json()

      if (res.status === 202) {
        setIsPolling(true)
        let step = 0
        let consecutiveErrors = 0
        const maxPolls = 120
        let pollCount = 0

        while (pollCount < maxPolls) {
          pollCount++
          step++
          if (step > 3) step = 3
          setPollStep(step)
          await new Promise(r => setTimeout(r, 1000))
          
          let statusRes
          try {
            statusRes = await fetch(`/api/ingest/status/${data.entry_id}`)
          } catch {
            consecutiveErrors++
            if (consecutiveErrors > 6) throw new Error('Network error checking extraction status')
            continue
          }

          if (!statusRes.ok) {
            consecutiveErrors++
            if (consecutiveErrors > 6) {
              const errJson = await statusRes.json().catch(() => ({}))
              throw new Error(errJson.error || 'Failed to check status')
            }
            continue
          }
          consecutiveErrors = 0

          const statusData = await statusRes.json()
          
          if (statusData.status === 'ready' || statusData.status === 'draft') {
            data = {
              entry_id: data.entry_id,
              extraction: statusData.extraction || statusData.props?.extraction,
              candidates: statusData.candidates || statusData.props?.candidates
            }
            break
          } else if (statusData.status === 'error' || statusData.status === 'failed') {
            throw new Error(statusData.error || 'Extraction failed')
          }
        }

        if (pollCount >= maxPolls) {
          throw new Error('Extraction timed out. Memory was saved to drafts.')
        }
        setIsPolling(false)
      }

      const isAutoSave = typeof window !== 'undefined' && localStorage.getItem('autoSave') !== 'false'
      const extraction = data?.extraction
      const hasQuestions = extraction?.questions && extraction.questions.length > 0

      if (isAutoSave && !hasQuestions) {
        const commitRes = await fetch('/api/ingest/commit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entry_id: data.entry_id,
            entities: extraction?.entities || [],
            edges: extraction?.edges || [],
            facts: extraction?.facts || [],
            event_date: extraction?.event_date || null
          })
        })
        if (commitRes.ok) {
          const commitJson = await commitRes.json().catch(() => ({}))
          setText('')
          onClose()
          if (typeof window !== 'undefined' && window.location.pathname === '/') {
            window.dispatchEvent(
              new CustomEvent('vb:graph-updated', {
                detail: { createdEntities: commitJson.createdEntities || [] }
              })
            )
          } else {
            window.location.reload()
          }
          return
        }
        const commitErr = await commitRes.json().catch(() => ({}))
        console.warn('Auto-commit failed, falling back to review sheet:', commitErr)
      }

      setExtractedData(data)
      setShowReview(true)
    } catch (err: any) {
      console.error(err)
      setIsPolling(false)
      setErrorMessage(err?.message || 'Failed to save memory. Please try again.')
    } finally {
      setIsProcessing(false)
    }
  }

  if (isPolling) {
    return (
      <BottomSheet isOpen={isOpen} onClose={onClose}>
        <div className="flex flex-col items-center justify-center h-full space-y-6 text-center pb-20">
          <div className="text-4xl animate-pulse">🧠</div>
          <h3 className="text-xl font-medium text-[var(--foreground)]">Neural Graph Extraction in progress...</h3>
          <div className="flex flex-col items-start space-y-3 text-sm text-[var(--muted)] w-64 mx-auto">
            <div className={`flex items-center space-x-3 transition-opacity duration-300 ${pollStep >= 1 ? 'text-[var(--foreground)] opacity-100' : 'opacity-40'}`}>
              <span className="text-lg">{pollStep >= 2 ? '✓' : '•'}</span>
              <span>Chunking text</span>
            </div>
            <div className={`flex items-center space-x-3 transition-opacity duration-300 ${pollStep >= 2 ? 'text-[var(--foreground)] opacity-100' : 'opacity-40'}`}>
              <span className="text-lg">{pollStep >= 3 ? '✓' : '•'}</span>
              <span>Extracting semantic entities</span>
            </div>
            <div className={`flex items-center space-x-3 transition-opacity duration-300 ${pollStep >= 3 ? 'text-[var(--foreground)] opacity-100' : 'opacity-40'}`}>
              <span className="text-lg text-[var(--accent)] animate-pulse">⏳</span>
              <span>Resolving candidates</span>
            </div>
          </div>
        </div>
      </BottomSheet>
    )
  }

  if (showReview) {
    return (
      <ReviewSheet 
        isOpen={isOpen} 
        onClose={onClose} 
        data={extractedData} 
        onEdit={() => setShowReview(false)} 
      />
    )
  }

  const todayIso = new Date().toISOString().slice(0, 10)
  const detectedFutureDueDate =
    !customEventDate && text.trim().length >= 8
      ? resolveFutureDateFromSentence(text, todayIso)
      : null
  const detectedHistoricalDate =
    !customEventDate && !detectedFutureDueDate && text.trim().length >= 8
      ? inferHistoricalEventDate(text)
      : null
  const showDetectedPastBadge =
    Boolean(detectedHistoricalDate && detectedHistoricalDate !== todayIso)

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose}>
      <div className="flex flex-col h-full space-y-4 pt-2">
        <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono text-white/50">
          <span>
            Log today, a past memory (&ldquo;July 2016…&rdquo;), or a future plan (&ldquo;birthday in 4 days&rdquo;)
          </span>
          <label className="flex items-center gap-1.5 text-[10px] text-cyan-300/80 bg-white/5 border border-white/10 rounded-full px-2.5 py-1">
            <span>Date:</span>
            <input
              type="date"
              value={customEventDate}
              onChange={(e) => setCustomEventDate(e.target.value)}
              aria-label="Memory date (optional)"
              className="bg-transparent text-white/90 focus:outline-none text-[10px] font-mono"
            />
            {customEventDate && (
              <button
                type="button"
                onClick={() => setCustomEventDate('')}
                className="text-white/50 hover:text-white ml-0.5"
                title="Reset to auto-detect"
              >
                ×
              </button>
            )}
          </label>
        </div>

        {detectedFutureDueDate && (
          <div className="inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-mono text-emerald-200">
            <span>📅</span>
            <span>
              Future plan tracked for <strong>{detectedFutureDueDate}</strong> — will surface automatically in <strong>/today</strong>
            </span>
          </div>
        )}

        {showDetectedPastBadge && (
          <div className="inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-[10px] font-mono text-indigo-200">
            <span>🕰</span>
            <span>Auto-dated to past timeline: <strong>{detectedHistoricalDate}</strong></span>
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What happened today?"
          className="w-full h-40 resize-none bg-transparent border-none outline-none text-xl md:text-2xl font-inter leading-relaxed placeholder-[var(--muted)] text-[var(--foreground)]"
          disabled={isProcessing}
        />

        {resonanceMatches.length > 0 && (
          <div className="rounded-xl bg-cyan-500/[0.06] border border-cyan-500/20 p-3 space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <span>⚡</span>
              <span>Resonant Past Memories</span>
            </div>
            <div className="space-y-1.5">
              {resonanceMatches.map((m) => (
                <div key={m.id} className="text-xs border-l-2 border-cyan-400/40 pl-2.5">
                  <div className="font-mono text-[10px] text-white/50">
                    [{m.date}] {m.reason}
                  </div>
                  <div className="text-white/80 line-clamp-2">{m.excerpt}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-mono">
            {errorMessage}
          </div>
        )}

        {interimVoice && (
          <div className="px-3 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-xs font-mono text-cyan-200/80 italic">
            🎙 {interimVoice}…
          </div>
        )}

        <div className="flex items-center justify-between gap-2 flex-wrap mt-auto pt-4 border-t border-[var(--border)]">
          <div className="flex items-center gap-2">
            <InstantVoiceMic
              onTranscript={(chunk) => setText(prev => prev ? `${prev.trim()} ${chunk}` : chunk)}
              onInterim={setInterimVoice}
              disabled={isProcessing}
            />
            {micVerified && !isLocalFirstMode() && (
              <AudioRecorder
                onTranscription={(transcript) => setText(prev => prev ? `${prev} ${transcript}` : transcript)}
                isProcessing={isProcessing}
                onUnavailable={() => setMicVerified(false)}
              />
            )}
          </div>

          <button
            onClick={handleSubmit}
            disabled={isProcessing || !text.trim()}
            className="px-6 py-2.5 rounded-full bg-[var(--accent)] text-white font-medium flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isProcessing ? <span>Processing...</span> : <span>Save Memory</span>}
          </button>
        </div>
      </div>
    </BottomSheet>
  )
}
