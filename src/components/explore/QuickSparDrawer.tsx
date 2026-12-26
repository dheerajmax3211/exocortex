'use client';

import { sayError } from '@/lib/say-error';
import React, { useState, useRef, useEffect } from 'react';
import { playNodeTone, playSuccessChime } from '@/lib/audio/soundscapes';
import { BRAIN_LOBES, type EntityCitation } from '@/lib/graph/neural-atlas';

interface QuickSparDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onHighlightEntities: (entityNames: string[]) => void;
  onFocusEntity?: (citation: EntityCitation) => void;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: string[];
  entityCitations?: EntityCitation[];
}

export default function QuickSparDrawer({
  isOpen,
  onClose,
  onHighlightEntities,
  onFocusEntity,
}: QuickSparDrawerProps) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Tell me what is on your mind. I will answer from what you have written.',
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages, isLoading]);

  const handleCitationClick = (citation: EntityCitation) => {
    onHighlightEntities([citation.name]);
    onFocusEntity?.(citation);
  };

  const renderMessageContent = (m: Message) => {
    const parts = m.content.split(/(\[\[[^\]]+\]\])/g);
    return parts.map((part, i) => {
      const match = part.match(/^\[\[([^\]]+)\]\]$/);
      if (match) {
        const entityName = match[1].trim();
        const resolved =
          m.entityCitations?.find(
            c => c.name.toLowerCase().trim() === entityName.toLowerCase()
          ) || { name: entityName };
        return (
          <button
            key={i}
            type="button"
            onClick={() => handleCitationClick(resolved)}
            className="inline-flex items-center gap-1 mx-0.5 px-1.5 py-0.5 rounded-md bg-accent/20 hover:bg-accent/35 border border-accent/40 text-accent text-xs transition-colors cursor-pointer align-baseline"
            title={`Show on the map: ${resolved.name}`}
          >
            <span>{resolved.name}</span>
          </button>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const query = input.trim();
    setInput('');
    const userMessage: Message = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: query,
    };
    const assistantId = `a-${Date.now() + 1}`;

    setMessages(prev => [...prev, userMessage]);
    setIsLoading(true);
    setIsStreaming(false);
    playNodeTone('other');

    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: query, stream: true }),
      });

      if (!res.ok) throw new Error('Sparring failed');

      const contentType = res.headers.get('content-type') || '';
      let finalAnswer = '';
      let finalCitations: string[] = [];
      let finalEntityCitations: EntityCitation[] = [];

      if (contentType.includes('text/event-stream') && res.body) {
        setMessages(prev => [
          ...prev,
          { id: assistantId, role: 'assistant', content: '' },
        ]);
        setIsStreaming(true);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let streamError: string | null = null;

        const processLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) return;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') return;

          try {
            const payload = JSON.parse(jsonStr);
            if (payload.type === 'delta' && typeof payload.text === 'string') {
              finalAnswer += payload.text;
              setMessages(prev =>
                prev.map(msg =>
                  msg.id === assistantId ? { ...msg, content: finalAnswer } : msg
                )
              );
            } else if (payload.type === 'done') {
              finalAnswer =
                typeof payload.answer === 'string'
                  ? payload.answer
                  : typeof payload.content === 'string'
                    ? payload.content
                    : finalAnswer;
              finalCitations = Array.isArray(payload.citations)
                ? payload.citations
                : [];
              finalEntityCitations = Array.isArray(payload.entityCitations)
                ? payload.entityCitations
                : [];
              setMessages(prev =>
                prev.map(msg =>
                  msg.id === assistantId
                    ? {
                        ...msg,
                        content:
                          finalAnswer ||
                          "No answer came back. Try again.",
                        citations: finalCitations,
                        entityCitations: finalEntityCitations,
                      }
                    : msg
                )
              );
            } else if (payload.type === 'error') {
              streamError = sayError(payload.error, 'The answer stopped. Try again.');
            }
          } catch {
            // Ignore partial/malformed SSE JSON frame
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            processLine(line);
          }
        }
        if (buffer.trim()) {
          processLine(buffer);
        }

        if (streamError && !finalAnswer) {
          throw new Error(streamError);
        }
      } else {
        const data = await res.json();
        finalAnswer =
          data.answer ||
          data.content ||
          "No answer came back. Try again.";
        finalCitations = Array.isArray(data.citations) ? data.citations : [];
        finalEntityCitations = Array.isArray(data.entityCitations)
          ? data.entityCitations
          : [];

        setMessages(prev => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            content: finalAnswer,
            citations: finalCitations,
            entityCitations: finalEntityCitations,
          },
        ]);
      }

      playSuccessChime();

      // Highlight cited entities on the 3D graph
      const mentioned = new Set<string>();
      for (const ec of finalEntityCitations) {
        if (ec.name) mentioned.add(ec.name);
      }
      const bracketMatches = finalAnswer.match(/\[\[(.*?)\]\]/g);
      if (bracketMatches) {
        for (const m of bracketMatches) {
          const clean = m.replace(/\[\[|\]\]/g, '').trim();
          if (clean) mentioned.add(clean);
        }
      }

      if (mentioned.size > 0) {
        onHighlightEntities(Array.from(mentioned));
      }
    } catch (err) {
      console.error(err);
      setMessages(prev => {
        const hasPlaceholder = prev.some(m => m.id === assistantId);
        const fallbackText =
          'No answer came back. Try again.';
        if (hasPlaceholder) {
          return prev.map(m =>
            m.id === assistantId && !m.content
              ? { ...m, content: fallbackText }
              : m
          );
        }
        return [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            content: fallbackText,
          },
        ];
      });
    } finally {
      setIsLoading(false);
      setIsStreaming(false);
    }
  };

  if (!isOpen) return null;

  const scanningLabel = 'Looking through your memories';

  return (
    <div className="fixed inset-y-0 right-0 z-30 w-full sm:w-96 md:w-[420px] bg-field border-l border-ink/20 flex flex-col text-ink animate-in slide-in-from-right duration-300">
      {/* Drawer Header */}
      <div className="p-4 border-b border-ink/20 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-full bg-accent/10 border border-accent/30 flex items-center justify-center">
            <span className="w-2 h-2 rounded-full bg-accent animate-ping" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-accent">
              Talk it over
            </h3>
            <p className="text-xs text-soft">
              Uses your memories
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-soft hover:text-ink hover:bg-ink/5 transition-colors"
          title="Close (Esc)"
          aria-label="Close"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
        {messages.map((m, idx) => (
          <div
            key={m.id || idx}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`p-3 rounded-2xl max-w-[90%] leading-relaxed ${
                m.role === 'user'
                  ? 'bg-accent/15 border border-accent/30 text-accent rounded-br-sm'
                  : 'bg-ink/5 border border-ink/20 text-ink rounded-bl-sm'
              }`}
            >
              <p className="whitespace-pre-wrap">
                {m.role === 'assistant' ? renderMessageContent(m) : m.content}
                {isStreaming &&
                  m.role === 'assistant' &&
                  idx === messages.length - 1 && (
                    <span className="inline-block w-1.5 h-3.5 ml-1 bg-accent/80 animate-pulse align-middle rounded-sm" />
                  )}
              </p>

              {/* Clickable 3D Entity Citations */}
              {m.entityCitations && m.entityCitations.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-ink/20 flex flex-wrap gap-1.5">
                  {m.entityCitations.map((cit, cIdx) => {
                    const lobeColor = cit.lobe
                      ? BRAIN_LOBES[cit.lobe]?.color
                      : undefined;
                    return (
                      <button
                        key={cit.id || `${cit.name}-${cIdx}`}
                        type="button"
                        onClick={() => handleCitationClick(cit)}
                        style={
                          lobeColor
                            ? { borderColor: `${lobeColor}55` }
                            : undefined
                        }
                        className="px-2 py-0.5 rounded-lg text-xs bg-accent/15 hover:bg-accent/30 border border-accent/30 text-accent hover:text-ink transition-colors flex items-center gap-1 cursor-pointer"
                        title={`Show on the map: ${cit.name}`}
                      >
                                    <span>{cit.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Date Citations */}
              {m.citations && m.citations.length > 0 && (
                <div className="mt-2 pt-2 border-t border-ink/20 flex flex-wrap gap-1">
                  {m.citations.map((c, cIdx) => (
                    <button
                      key={cIdx}
                      type="button"
                      onClick={() => onHighlightEntities([c])}
                      className="px-1.5 py-0.5 rounded text-xs bg-ink/5 text-soft hover:text-ink hover:bg-ink/10 transition-colors cursor-pointer"
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {isLoading && !isStreaming && (
          <div className="flex items-center gap-2 text-xs text-accent p-2">
            <span className="w-1.5 h-1.5 rounded-full bg-accent animate-bounce" />
            <span className="w-1.5 h-1.5 rounded-full bg-accent animate-bounce [animation-delay:0.2s]" />
            <span className="w-1.5 h-1.5 rounded-full bg-accent animate-bounce [animation-delay:0.4s]" />
            <span>{scanningLabel}</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input Dock */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-ink/20 shrink-0"
      >
        <div className="flex items-center gap-2 bg-ink/5 border border-ink/20 rounded-xl px-3 py-2 focus-within:border-accent/50 transition-colors">
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="What is on your mind?"
            className="flex-1 bg-transparent text-xs text-ink placeholder:text-soft focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            aria-label="Send message"
            className="w-7 h-7 rounded-lg bg-accent/20 hover:bg-accent/30 text-accent disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-all"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <line x1="22" y1="2" x2="11" y2="13"></line>
              <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
            </svg>
          </button>
        </div>
      </form>
    </div>
  );
}
