'use client';

import React, { useEffect, useRef, useState } from 'react';

interface InstantVoiceMicProps {
  onTranscript: (finalChunk: string) => void;
  onInterim?: (interimText: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

/**
 * Zero-API-Key, 1-Tap On-Device Voice Dictation using Web Speech API
 * (works natively offline/on-device in macOS Safari, iOS Safari, Chrome, and Edge).
 */
export default function InstantVoiceMic({
  onTranscript,
  onInterim,
  disabled = false,
  compact = false,
}: InstantVoiceMicProps) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<any>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as unknown as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => {
      try {
        recRef.current?.stop();
      } catch {}
    };
  }, []);

  const toggleDictation = () => {
    if (disabled || !supported) return;
    setError(null);

    if (listening) {
      try {
        recRef.current?.stop();
      } catch {}
      setListening(false);
      onInterim?.('');
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) return;

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';

      rec.onresult = (event: any) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalText += piece;
          } else {
            interim += piece;
          }
        }
        onInterim?.(interim.trim());
        if (finalText.trim()) {
          onTranscript(finalText.trim());
        }
      };

      rec.onerror = (ev: any) => {
        if (ev?.error === 'not-allowed') {
          setError('Mic permission blocked');
        } else if (ev?.error !== 'no-speech' && ev?.error !== 'aborted') {
          setError('Voice unavailable');
        }
        setListening(false);
        onInterim?.('');
      };

      rec.onend = () => {
        setListening(false);
        onInterim?.('');
      };

      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setError('Voice failed to start');
      setListening(false);
    }
  };

  if (!supported) return null;

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={toggleDictation}
        disabled={disabled}
        aria-label={listening ? 'Stop voice dictation' : 'Start 1-tap voice capture'}
        className={`flex items-center gap-2 rounded-full font-mono text-xs transition-all cursor-pointer disabled:opacity-50 ${
          compact ? 'px-3 py-1.5' : 'px-4 py-2'
        } ${
          listening
            ? 'bg-rose-500/20 text-rose-200 border border-rose-400/50 shadow-[0_0_20px_rgba(244,63,94,0.35)]'
            : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/35'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full ${
            listening ? 'bg-rose-400 animate-ping' : 'bg-cyan-400'
          }`}
        />
        <span>{listening ? 'Listening… Tap to stop' : 'Speak (0-Key)'}</span>
      </button>
      {error && <span className="text-[10px] font-mono text-amber-300">{error}</span>}
    </div>
  );
}
