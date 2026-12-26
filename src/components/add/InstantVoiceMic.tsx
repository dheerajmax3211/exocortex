'use client';

import { useDictation } from '@/lib/use-dictation';

interface InstantVoiceMicProps {
  onTranscript: (finalChunk: string) => void;
  onInterim?: (interimText: string) => void;
  disabled?: boolean;
  compact?: boolean;
  /** Replaces the default button styling. */
  className?: string;
  label?: string;
}

/** One tap turns speech into words, with what the device already has. */
export default function InstantVoiceMic({ onTranscript, onInterim, disabled = false, compact = false, className, label = 'Speak' }: InstantVoiceMicProps) {
  const { supported, listening, error, start, stop } = useDictation(onTranscript, onInterim);
  if (!supported) return null;

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={listening ? stop : start}
        disabled={disabled}
        aria-label={listening ? 'Stop listening' : 'Speak it'}
        className={className ?? `flex items-center gap-2 rounded-full text-sm transition-all cursor-pointer disabled:opacity-50 ${
          compact ? 'px-3 py-1.5' : 'px-4 py-2'
        } ${
          listening
            ? 'bg-bad/20 text-bad border border-bad/50 '
            : 'bg-accent/15 hover:bg-accent/25 text-accent border border-accent/35'
        }`}
      >
        <span className={`w-2 h-2 rounded-full ${listening ? 'bg-bad animate-ping' : className ? 'bg-current' : 'bg-accent'}`} />
        <span>{listening ? 'Listening… Tap to stop' : label}</span>
      </button>
      {error && <span role="alert" className="text-sm text-warn">{error}</span>}
    </div>
  );
}
