'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  Camera,
  CheckCircle2,
  FileText,
  Repeat,
  Send,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { AudioRecorder } from '@/components/add/AudioRecorder';
import { BRAIN_LOBES, type EntityCitation } from '@/lib/graph/neural-atlas';
import {
  markTtsUnreliable,
  subscribeMicVerified,
  subscribeTtsVerified,
} from '@/lib/voice-support';
import type { CognitiveFingerprint } from '@/lib/cognitive-memory';
import { askLocalBrain, isLocalFirstMode } from '@/lib/local-runtime/local-brain-client';

interface VerificationReceipt {
  id: string;
  date: string;
  title: string;
  quote: string;
  kind: string;
}

interface MessageVerification {
  verified: boolean;
  source: 'symbolic' | 'verified_neural' | 'repaired_by_shield' | 'abstained' | 'deterministic_composer';
  receiptCount: number;
  violationsCount: number;
  receipts?: VerificationReceipt[];
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  image?: string;
  citations?: string[];
  entityCitations?: EntityCitation[];
  isNotRecorded?: boolean;
  neocortex?: { active: boolean; snapshotId: string; baseModel: string } | null;
  verification?: MessageVerification | null;
}

export default function AskChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [speakAsMe, setSpeakAsMe] = useState(true);
  const [activeSpeechId, setActiveSpeechId] = useState<string | null>(null);
  const [ttsVerified, setTtsVerified] = useState(false);
  const [micVerified, setMicVerified] = useState(false);
  const [showFingerprint, setShowFingerprint] = useState(false);
  const [fingerprint, setFingerprint] = useState<CognitiveFingerprint | null>(null);
  const [loadingFingerprint, setLoadingFingerprint] = useState(false);
  const [expandedReceiptsId, setExpandedReceiptsId] = useState<string | null>(null);
  const [neocortexLive, setNeocortexLive] = useState<{
    running: boolean;
    enabled: boolean;
    snapshotId: string | null;
  } | null>(null);

  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem('speakAsMe');
    if (saved !== null) {
      setSpeakAsMe(saved === 'true');
    }

    try {
      const savedMessages = sessionStorage.getItem('virtual_twin_messages');
      if (savedMessages) {
        setMessages(JSON.parse(savedMessages));
      }
    } catch {}

    const unsubTts = subscribeTtsVerified((verified) => {
      setTtsVerified(verified);
      if (!verified && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        setActiveSpeechId(null);
      }
    });
    const unsubMic = subscribeMicVerified(setMicVerified);

    if (!isLocalFirstMode()) {
      fetch('/api/neocortex/status?dataset=0')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.server) {
            setNeocortexLive({
              running: Boolean(data.server.running),
              enabled: Boolean(data.preferences?.enabled),
              snapshotId: data.server.activeSnapshotId || data.preferences?.activeSnapshotId || null,
            });
          }
        })
        .catch(() => {});
    }

    return () => {
      unsubTts();
      unsubMic();
    };
  }, []);

  useEffect(() => {
    try {
      if (messages.length > 0) {
        sessionStorage.setItem('virtual_twin_messages', JSON.stringify(messages));
      } else {
        sessionStorage.removeItem('virtual_twin_messages');
      }
    } catch {}
  }, [messages]);

  const handleClearChat = () => {
    if (activeSpeechId && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setActiveSpeechId(null);
    }
    setMessages([]);
    try {
      sessionStorage.removeItem('virtual_twin_messages');
    } catch {}
  };

  const toggleSpeakAsMe = () => {
    const next = !speakAsMe;
    setSpeakAsMe(next);
    localStorage.setItem('speakAsMe', String(next));
  };

  const loadFingerprint = async (forceRefresh = false) => {
    setLoadingFingerprint(true);
    try {
      const res = await fetch('/api/fingerprint', {
        method: forceRefresh ? 'POST' : 'GET',
      });
      if (res.ok) {
        const body = await res.json();
        if (body.fingerprint) setFingerprint(body.fingerprint);
      }
    } finally {
      setLoadingFingerprint(false);
    }
  };

  const toggleFingerprintDrawer = () => {
    const next = !showFingerprint;
    setShowFingerprint(next);
    if (next && !fingerprint) {
      loadFingerprint(false);
    }
  };

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSpeakText = (messageId: string, text: string) => {
    if (!ttsVerified) return;

    if (activeSpeechId === messageId) {
      window.speechSynthesis.cancel();
      setActiveSpeechId(null);
      return;
    }

    window.speechSynthesis.cancel();

    // Strip markdown formatting, symbols, and links for natural voice playback
    const cleanSpeech = text
      .replace(/###\s+/g, '')
      .replace(/####\s+/g, '')
      .replace(/\*\*/g, '')
      .replace(/\*/g, '')
      .replace(/>\s+/g, '')
      .replace(/\[.*?\]/g, '')
      .replace(/[-•]\s+/g, '. ')
      .replace(/[^\w\s.,!?'"%-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const utterance = new SpeechSynthesisUtterance(cleanSpeech);
    utterance.rate = 1.05;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const preferredVoice = voices.find(v => 
      v.lang.startsWith('en-IN') || 
      v.lang.startsWith('en-GB') || 
      v.name.includes('Natural') || 
      v.lang.startsWith('en-US')
    );
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    utterance.onend = () => setActiveSpeechId(null);
    utterance.onerror = () => {
      markTtsUnreliable();
      setActiveSpeechId(null);
    };

    window.speechSynthesis.speak(utterance);
    setActiveSpeechId(messageId);
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please select an image file');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      // Downscale and compress to keep payload safely within serverless limits (<400KB)
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 1280;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.85);
          setAttachedImage(compressed);
        } else {
          setAttachedImage(rawDataUrl);
        }
      };
      img.onerror = () => {
        setAttachedImage(rawDataUrl);
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = () => {
    setAttachedImage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent, customText?: string) => {
    if (e) e.preventDefault();
    const messageText = customText || input;
    if ((!messageText.trim() && !attachedImage) || isLoading) return;

    const userMessage: Message = { 
      id: Date.now().toString(), 
      role: 'user', 
      content: messageText,
      image: attachedImage || undefined
    };

    const nextHistory = [...messages, userMessage];
    setMessages(nextHistory);
    setInput('');
    const currentImage = attachedImage;
    setAttachedImage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setIsLoading(true);
    setIsStreaming(false);

    const assistantId = (Date.now() + 1).toString();

    try {
      // Zero-Server Local-First Offline Mode (runs 100% on-device IndexedDB + Neuro-Symbolic + OS-AI Bridge)
      if (isLocalFirstMode()) {
        const localRes = await askLocalBrain(messageText, speakAsMe);
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            content: localRes.answer,
            entityCitations: localRes.entityCitations,
            isNotRecorded: localRes.verification.source === 'abstained',
            verification: localRes.verification,
          },
        ]);
        return;
      }

      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          messages: nextHistory,
          speak_as_me: speakAsMe,
          image: currentImage,
          stream: true
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Ask API request failed');
      }

      const contentType = res.headers.get('content-type') || '';

      if (contentType.includes('text/event-stream') && res.body) {
        setMessages((prev) => [
          ...prev,
          { id: assistantId, role: 'assistant', content: '' }
        ]);
        setIsStreaming(true);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let streamedContent = '';
        let streamError: string | null = null;

        const processLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) return;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') return;

          try {
            const payload = JSON.parse(jsonStr);
            if (payload.type === 'delta' && typeof payload.text === 'string') {
              streamedContent += payload.text;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: streamedContent } : m
                )
              );
            } else if (payload.type === 'done') {
              const finalContent =
                typeof payload.content === 'string'
                  ? payload.content
                  : typeof payload.answer === 'string'
                    ? payload.answer
                    : streamedContent;
              const citations = Array.isArray(payload.citations) ? payload.citations : [];
              const entityCitations = Array.isArray(payload.entityCitations)
                ? payload.entityCitations
                : [];
              const isNotRecorded = Boolean(payload.isNotRecorded);
              const neocortexMeta = payload.neocortex || null;
              const verificationMeta = payload.verification || null;

              streamedContent = finalContent;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content: finalContent,
                        citations,
                        entityCitations,
                        isNotRecorded,
                        neocortex: neocortexMeta,
                        verification: verificationMeta,
                      }
                    : m
                )
              );
            } else if (payload.type === 'error') {
              streamError = payload.error || 'Stream error';
            }
          } catch {
            // Ignore partial/malformed JSON chunk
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

        if (streamError && !streamedContent) {
          throw new Error(streamError);
        }
      } else {
        const data = await res.json();
        if (!data.content && !data.answer) {
          throw new Error(data.error || 'Empty response from Ask API');
        }
        const assistantMessage: Message = {
          id: assistantId,
          role: 'assistant',
          content: data.content || data.answer,
          citations: Array.isArray(data.citations) ? data.citations : [],
          entityCitations: Array.isArray(data.entityCitations) ? data.entityCitations : [],
          isNotRecorded: Boolean(data.isNotRecorded),
          neocortex: data.neocortex || null,
          verification: data.verification || null,
        };
        setMessages((prev) => [...prev, assistantMessage]);
      }
    } catch (err) {
      console.error(err);
      const fallbackText = speakAsMe
        ? "I hit a momentary glitch processing that memory. Give me just a second and try asking me again."
        : "Encountered a momentary connection error while accessing your memory network. Please try again in a moment.";

      setMessages((prev) => {
        const hasPlaceholder = prev.some((m) => m.id === assistantId);
        if (hasPlaceholder) {
          return prev.map((m) =>
            m.id === assistantId && !m.content ? { ...m, content: fallbackText } : m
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

  const samplePrompts = [
    {
      title: 'Open Promises',
      text: 'What open promises or follow-ups do I still owe people?',
    },
    {
      title: 'Numbers & Changes',
      text: 'What metrics, weights, or numbers changed across my recent notes?',
    },
    {
      title: 'Upcoming Schedule',
      text: 'What upcoming calls, birthdays, or deadlines are coming up next?',
    },
    {
      title: 'Recent Highlights',
      text: 'Summarize my recent notes, key people, and top priorities with dates.',
    },
  ];

  return (
    <div className="flex flex-col h-full w-full max-w-3xl mx-auto px-4 pt-4 pb-safe relative">
      {/* Obsidian Glass Command Header */}
      <div className="flex items-center justify-between py-2.5 px-4 mb-3 rounded-full obsidian-glass specular-top text-xs font-mono shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-300 opacity-60"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#f5f4f0]"></span>
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] tracking-[0.22em] uppercase font-medium text-[#f5f4f0]">
              EXOCORTEX
            </span>
            <span className="text-white/20">&middot;</span>
            <span className="text-[11px] text-white/60">
              {speakAsMe ? '1st Person (My Notes)' : '3rd Person (Summary)'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {neocortexLive?.running && neocortexLive?.enabled && (
            <Link
              href="/neocortex"
              className="text-[11px] px-2.5 py-1 rounded-full border transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
              title={
                neocortexLive?.snapshotId
                  ? `Active local on-device model: ${neocortexLive.snapshotId}`
                  : 'Local on-device model active'
              }
            >
              <span className="h-1.5 w-1.5 rounded-full shrink-0 bg-emerald-400 animate-pulse" />
              <span className="hidden md:inline">
                Local {neocortexLive.snapshotId?.match(/v\d+/i)?.[0] || 'On-Device'}
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={toggleFingerprintDrawer}
            className={`text-[11px] px-2.5 py-1 rounded-full border transition-all flex items-center gap-1.5 ${
              showFingerprint
                ? 'bg-white/15 border-white/25 text-white'
                : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-white/70 hover:text-white'
            }`}
            title="Inspect recurring themes, values, and patterns extracted from your notes"
          >
            <Sparkles className="w-3 h-3 text-sky-300" />
            <span className="hidden sm:inline">Profile Summary</span>
          </button>
          {messages.length > 0 && (
            <button
              onClick={handleClearChat}
              className="text-[11px] text-white/40 hover:text-rose-300 px-2.5 py-1 rounded-full hover:bg-white/5 transition-all"
              title="Reset conversation"
            >
              Clear
            </button>
          )}
          <button
            onClick={toggleSpeakAsMe}
            className="text-[11px] px-3 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.11] border border-white/10 text-white/85 hover:text-white transition-all flex items-center gap-1.5"
          >
            <span>{speakAsMe ? '3rd' : '1st'}</span>
            <Repeat className="w-3 h-3 text-sky-300" />
          </button>
        </div>
      </div>

      {/* Collapsible Profile Summary Panel */}
      <AnimatePresence>
      {showFingerprint && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25 }}
          className="mb-3 rounded-2xl obsidian-glass p-4 text-xs shrink-0 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-sky-300/85">
              Profile Summary · Patterns from Your Notes
            </span>
            <button
              type="button"
              disabled={loadingFingerprint}
              onClick={() => loadFingerprint(true)}
              className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-white/80 disabled:opacity-40"
            >
              {loadingFingerprint ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          {!fingerprint ? (
            <p className="text-white/50 font-mono text-[11px]">Analyzing your notes…</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
                <div className="text-[10px] font-mono uppercase text-sky-300/80 mb-1">Core Anchors</div>
                <div className="text-white/85 leading-snug">
                  {fingerprint.coreValues.length > 0 ? fingerprint.coreValues.join(' · ') : 'Learning…'}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
                <div className="text-[10px] font-mono uppercase text-emerald-300/80 mb-1">Energy Givers</div>
                <div className="text-white/85 leading-snug">
                  {fingerprint.energyGivers.length > 0 ? fingerprint.energyGivers.join(' · ') : 'Log more memories'}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
                <div className="text-[10px] font-mono uppercase text-amber-300/80 mb-1">Blind Spots &amp; Tensions</div>
                <div className="text-white/80 leading-snug">
                  {fingerprint.blindSpots.length > 0 ? fingerprint.blindSpots[0] : 'No active blind spots flagged'}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
                <div className="text-[10px] font-mono uppercase text-indigo-300/80 mb-1">Voice Cadence</div>
                <div className="text-white/80 leading-snug">
                  {fingerprint.voiceCadence.style} (~{fingerprint.voiceCadence.avgWordsPerSentence} words/sentence)
                </div>
              </div>
              {fingerprint.personalPrinciples.length > 0 && (
                <div className="sm:col-span-2 rounded-xl bg-emerald-500/[0.07] border border-emerald-400/20 p-3">
                  <div className="text-[10px] font-mono uppercase text-emerald-300/80 mb-1">
                    Saved Personal Principles ({fingerprint.personalPrinciples.length})
                  </div>
                  <div className="text-emerald-100/90 leading-snug italic">
                    &ldquo;{fingerprint.personalPrinciples[0]}&rdquo;
                  </div>
                </div>
              )}
            </div>
          )}
        </motion.div>
      )}
      </AnimatePresence>

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto space-y-5 py-2 hide-scrollbar">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 space-y-8">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-2.5"
            >
              <div className="w-12 h-12 rounded-2xl obsidian-glass specular-top flex items-center justify-center mx-auto mb-3 text-sky-300">
                <FileText className="w-5 h-5" strokeWidth={1.6} />
              </div>
              <h2 className="text-4xl sm:text-5xl font-serif text-[#f5f4f0] font-normal tracking-[-0.02em]">
                Ask Your Notes
              </h2>
              <p className="text-xs sm:text-sm text-white/55 max-w-md mx-auto leading-relaxed font-light">
                Search every person, conversation, promise, and number — grounded strictly in your verbatim notes.{' '}
                {micVerified && ttsVerified
                  ? 'Speak, type, attach screenshots, or listen aloud.'
                  : micVerified
                    ? 'Speak, type, or attach screenshots.'
                    : ttsVerified
                      ? 'Type a question, attach screenshots, or listen aloud.'
                      : 'Type a question or attach a screenshot.'}
              </p>
            </motion.div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl">
              {samplePrompts.map((p, idx) => (
                <motion.button
                  key={idx}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.06 * idx, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  onClick={() => setInput(p.text)}
                  className="p-4 text-left rounded-2xl obsidian-card hover:border-white/20 hover:-translate-y-0.5 transition-all duration-200 group flex flex-col justify-between"
                >
                  <div className="text-xs font-mono tracking-wide text-sky-300/90 group-hover:text-sky-200 transition-colors flex items-center justify-between">
                    <span>{p.title}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-white/25 group-hover:text-white transition-colors" />
                  </div>
                  <div className="text-xs text-white/55 mt-2 line-clamp-2 leading-relaxed font-sans">
                    {p.text}
                  </div>
                </motion.button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] sm:max-w-[80%] rounded-2xl p-4 sm:p-5 relative group transition-all ${
                  msg.role === 'user'
                    ? 'bg-white/[0.08] border border-white/15 text-[#f5f4f0] rounded-tr-sm'
                    : msg.isNotRecorded
                      ? 'bg-rose-950/35 text-rose-200 border border-rose-400/25 rounded-tl-sm'
                      : 'obsidian-glass specular-top text-[#f5f4f0] rounded-tl-sm'
                }`}
              >
                {/* User attached image rendering */}
                {msg.image && (
                  <div className="mb-3 rounded-xl overflow-hidden border border-white/15 max-w-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={msg.image} alt="User upload" className="w-full h-auto max-h-60 object-cover" />
                  </div>
                )}

                <div
                  className={`whitespace-pre-wrap leading-relaxed ${
                    msg.role === 'user'
                      ? 'text-sm font-sans text-white/95'
                      : 'text-[15px] sm:text-base font-sans text-white/90 font-light'
                  }`}
                >
                  {msg.content}
                  {isStreaming && msg.role === 'assistant' && msg.id === messages[messages.length - 1]?.id && (
                    <span className="inline-block w-1.5 h-4 ml-1 bg-sky-300/80 animate-pulse align-middle rounded-sm" />
                  )}
                </div>

                {/* Verification Shield & Local Model Badges */}
                {msg.role === 'assistant' && (msg.neocortex?.active || msg.verification) && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {msg.verification && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedReceiptsId((cur) => (cur === msg.id ? null : msg.id))
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono border transition-colors ${
                          msg.verification.source === 'abstained'
                            ? 'bg-white/[0.05] border-white/15 text-white/60'
                            : msg.verification.source === 'repaired_by_shield'
                              ? 'bg-amber-400/10 border-amber-300/30 text-amber-200'
                              : 'bg-emerald-400/10 border-emerald-300/30 text-emerald-200 hover:bg-emerald-400/20'
                        }`}
                        title="Click to inspect exact verbatim memory receipts"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>
                          {msg.verification.source === 'abstained'
                            ? 'Not in Notes'
                            : msg.verification.source === 'repaired_by_shield'
                              ? 'Source-Checked'
                              : msg.verification.source === 'symbolic'
                                ? 'Exact Note Match'
                                : 'Source-Verified'}
                        </span>
                        {msg.verification.receiptCount > 0 && (
                          <span className="text-white/55">
                            · {msg.verification.receiptCount}{' '}
                            {msg.verification.receiptCount === 1 ? 'receipt' : 'receipts'}
                          </span>
                        )}
                      </button>
                    )}

                    {msg.neocortex?.active && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-400/25 text-[10px] font-mono text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        <span>Local On-Device Model · {msg.neocortex.snapshotId}</span>
                      </div>
                    )}
                  </div>
                )}

                {msg.role === 'assistant' &&
                  expandedReceiptsId === msg.id &&
                  msg.verification?.receipts &&
                  msg.verification.receipts.length > 0 && (
                    <div className="mt-2.5 p-3 rounded-xl bg-black/50 border border-white/10 space-y-2 text-[11px]">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-sky-300">
                        Verified Source Receipts
                      </div>
                      {msg.verification.receipts.map((rc) => (
                        <div key={rc.id} className="border-l border-sky-300/40 pl-2.5 space-y-0.5">
                          <div className="font-mono text-[10px] text-white/45">
                            [{rc.date}] {rc.title}
                          </div>
                          <div className="text-white/80 leading-snug">&ldquo;{rc.quote}&rdquo;</div>
                        </div>
                      ))}
                    </div>
                  )}

                {/* Clickable Linked Entity Citations */}
                {msg.role === 'assistant' && msg.entityCitations && msg.entityCitations.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex flex-wrap gap-1.5 items-center">
                    <span className="text-[10px] font-mono text-white/35 uppercase tracking-widest mr-0.5">
                      Linked Profiles:
                    </span>
                    {msg.entityCitations.map((cit, i) => {
                      const lobeColor = cit.lobe ? BRAIN_LOBES[cit.lobe]?.color : undefined;
                      const focusParam = encodeURIComponent(cit.id || cit.name);
                      return (
                        <Link
                          key={cit.id || `${cit.name}-${i}`}
                          href={`/explore?focus=${focusParam}`}
                          style={lobeColor ? { borderColor: `${lobeColor}55` } : undefined}
                          className="text-[11px] font-mono bg-white/[0.05] hover:bg-white/[0.12] text-white/85 hover:text-white px-2.5 py-1 rounded-full border border-white/15 transition-all inline-flex items-center gap-1.5"
                          title={`Open ${cit.name} on the memory map`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
                          <span>{cit.name}</span>
                          <span className="text-sky-300 text-[10px]">&rarr; View on Map</span>
                        </Link>
                      );
                    })}
                  </div>
                )}

                {/* Voice speech button & citations for assistant answers */}
                {msg.role === 'assistant' && (ttsVerified || (msg.citations && msg.citations.length > 0)) && (
                  <div className="mt-3.5 pt-3 border-t border-white/[0.08] flex items-center justify-between gap-3 flex-wrap">
                    {ttsVerified && (
                      <button
                        onClick={() => handleSpeakText(msg.id, msg.content)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono transition-all ${
                          activeSpeechId === msg.id
                            ? 'bg-[#f5f4f0] text-[#040507] font-medium'
                            : 'bg-white/[0.05] hover:bg-white/[0.1] text-white/70 hover:text-white border border-white/10'
                        }`}
                        title={activeSpeechId === msg.id ? 'Stop voice playback' : 'Read answer aloud'}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>{activeSpeechId === msg.id ? 'Speaking...' : 'Read Aloud'}</span>
                      </button>
                    )}

                    {msg.citations && msg.citations.length > 0 && (
                      <div className="flex gap-1.5 flex-wrap items-center">
                        <span className="text-[10px] font-mono text-white/30 uppercase tracking-widest">
                          Grounding:
                        </span>
                        {msg.citations.map((cit, i) => (
                          <a
                            key={i}
                            href={`/timeline?search=${encodeURIComponent(cit)}`}
                            className="text-[11px] font-mono bg-white/[0.05] text-sky-300 hover:text-white px-2 py-0.5 rounded-md border border-white/10 hover:border-white/25 transition-colors inline-block"
                          >
                            [{cit}]
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          ))
        )}

        {isLoading && !isStreaming && (
          <div className="flex items-start">
            <div className="obsidian-glass rounded-2xl rounded-tl-sm p-4 flex items-center gap-3">
              <div className="flex items-center gap-1">
                <span className="w-1 h-3.5 rounded-full bg-sky-300 animate-waveform"></span>
                <span className="w-1 h-5 rounded-full bg-white/80 animate-waveform" style={{ animationDelay: '0.15s' }}></span>
                <span className="w-1 h-3 rounded-full bg-emerald-300 animate-waveform" style={{ animationDelay: '0.3s' }}></span>
              </div>
              <span className="text-xs font-mono text-white/65">
                Searching your notes &amp; checking sources...
              </span>
            </div>
          </div>
        )}
        <div ref={endOfMessagesRef} />
      </div>

      {/* Image Preview Thumbnail Before Sending */}
      {attachedImage && (
        <div className="relative inline-block mb-2 ml-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={attachedImage}
            alt="Preview"
            className="w-16 h-16 rounded-xl object-cover border border-white/25"
          />
          <button
            type="button"
            onClick={handleRemoveImage}
            className="absolute -top-1.5 -right-1.5 bg-[#040507] hover:bg-rose-500 text-white w-5 h-5 rounded-full flex items-center justify-center border border-white/20 transition-colors"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Obsidian Glass Floating Input Dock */}
      <div className="pt-2 shrink-0">
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 p-1.5 rounded-full obsidian-glass specular-top"
        >
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            className="hidden"
            onChange={handleImageSelect}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`p-2.5 rounded-full border transition-all shrink-0 ${
              attachedImage
                ? 'bg-sky-400/20 border-sky-300/50 text-sky-200'
                : 'bg-white/[0.04] border-white/10 text-white/55 hover:text-white hover:bg-white/[0.09]'
            }`}
            title="Attach an image or screenshot"
          >
            <Camera className="w-4 h-4" />
          </button>

          {micVerified && (
            <div className="shrink-0">
              <AudioRecorder
                onTranscription={(transcript) => {
                  setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
                }}
                isProcessing={isLoading}
                onUnavailable={() => setMicVerified(false)}
              />
            </div>
          )}

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              attachedImage
                ? 'Ask a question about this image...'
                : micVerified
                  ? 'Ask about any person, promise, number, or past note — or speak...'
                  : 'Ask about any person, promise, number, or past note...'
            }
            className="flex-1 bg-transparent px-3 py-2 text-[#f5f4f0] placeholder-white/35 focus:outline-none text-sm font-sans"
          />

          <button
            type="submit"
            disabled={(!input.trim() && !attachedImage) || isLoading}
            className="bg-[#f5f4f0] hover:bg-white text-[#040507] p-2.5 rounded-full disabled:opacity-25 disabled:cursor-not-allowed transition-all shrink-0"
            title="Send query"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
