'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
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
    { title: "📸 Person / Dating Evaluation", text: "How's this girl? Would I like her based on her vibe, image, and info?" },
    { title: "🎬 Movie Taste Simulation", text: "Would I like Dune: Part Two based on everything you know about my taste?" },
    { title: "🧠 Honest Gut Check", text: "Be my inner voice: what would I honestly think about this situation?" },
    { title: "🍻 Favorite Spot Recall", text: "Where would I genuinely want to hang out tonight knowing my past favorites?" }
  ];

  return (
    <div className="flex flex-col h-full w-full max-w-3xl mx-auto p-4 pb-safe relative">
      {/* Consciousness Command Deck Header */}
      <div className="flex items-center justify-between py-2.5 px-4 mb-3 rounded-2xl bg-[#0c0d18]/85 backdrop-blur-2xl border border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.5)] text-xs font-mono shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500 shadow-[0_0_8px_#22d3ee]"></span>
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] tracking-[0.2em] uppercase font-bold text-cyan-400">
              EXOCORTEX
            </span>
            <span className="text-white/20">&middot;</span>
            <span className="text-[11px] text-white/80 font-medium">
              {speakAsMe ? 'Virtual Twin (1st Person)' : 'Analyst Persona (3rd Person)'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/neocortex"
            className={`text-[11px] px-2.5 py-1 rounded-full border transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              neocortexLive?.running && neocortexLive?.enabled
                ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/60 hover:text-white'
            }`}
            title={
              neocortexLive?.snapshotId
                ? `Active local MLX weights: ${neocortexLive.snapshotId}`
                : 'Manage local MLX Self-LoRA neural weights'
            }
          >
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                neocortexLive?.running && neocortexLive?.enabled
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-white/30'
              }`}
            />
            <span className="hidden md:inline">
              {neocortexLive?.running && neocortexLive?.enabled
                ? `Local ${neocortexLive.snapshotId?.match(/v\d+/i)?.[0] || 'MLX'}`
                : 'Neocortex'}
            </span>
          </Link>
          <button
            type="button"
            onClick={toggleFingerprintDrawer}
            className={`text-[11px] px-2.5 py-1 rounded-full border transition-all flex items-center gap-1 ${
              showFingerprint
                ? 'bg-violet-500/20 border-violet-400/45 text-violet-200'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/75 hover:text-white'
            }`}
            title="Inspect the Cognitive Fingerprint your Virtual Twin thinks with"
          >
            <span>🧬</span>
            <span className="hidden sm:inline">Mind Fingerprint</span>
          </button>
          {messages.length > 0 && (
            <button
              onClick={handleClearChat}
              className="text-[11px] text-white/40 hover:text-rose-400 px-2.5 py-1 rounded-lg hover:bg-white/5 transition-all"
              title="Reset conversation"
            >
              Clear
            </button>
          )}
          <button 
            onClick={toggleSpeakAsMe}
            className="text-[11px] px-3 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-white/90 hover:text-white transition-all flex items-center gap-1.5 shadow-sm"
          >
            <span>{speakAsMe ? 'Switch to 3rd' : 'Switch to 1st'}</span>
            <span className="text-cyan-400 text-[10px]">⇄</span>
          </button>
        </div>
      </div>

      {/* Collapsible Living Self-Model / Cognitive Fingerprint Panel */}
      {showFingerprint && (
        <div className="mb-3 rounded-2xl bg-[#0b0d18]/92 backdrop-blur-2xl border border-violet-400/25 p-4 text-xs shadow-[0_12px_40px_rgba(0,0,0,0.6)] shrink-0 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300">
              Living Self-Model · Cognitive Fingerprint
            </span>
            <button
              type="button"
              disabled={loadingFingerprint}
              onClick={() => loadFingerprint(true)}
              className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/30 text-violet-200 disabled:opacity-40"
            >
              {loadingFingerprint ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          {!fingerprint ? (
            <p className="text-white/50 font-mono text-[11px]">Synthesizing your self-model…</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
                <div className="text-[10px] font-mono uppercase text-cyan-300/80 mb-1">Core Anchors</div>
                <div className="text-white/85 leading-snug">
                  {fingerprint.coreValues.length > 0 ? fingerprint.coreValues.join(' · ') : 'Learning…'}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
                <div className="text-[10px] font-mono uppercase text-emerald-300/80 mb-1">Energy Givers</div>
                <div className="text-white/85 leading-snug">
                  {fingerprint.energyGivers.length > 0 ? fingerprint.energyGivers.join(' · ') : 'Log more memories'}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
                <div className="text-[10px] font-mono uppercase text-amber-300/80 mb-1">Blind Spots &amp; Tensions</div>
                <div className="text-white/80 leading-snug">
                  {fingerprint.blindSpots.length > 0 ? fingerprint.blindSpots[0] : 'No active blind spots flagged'}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
                <div className="text-[10px] font-mono uppercase text-violet-300/80 mb-1">Voice Cadence</div>
                <div className="text-white/80 leading-snug">
                  {fingerprint.voiceCadence.style} (~{fingerprint.voiceCadence.avgWordsPerSentence} words/sentence)
                </div>
              </div>
              {fingerprint.personalPrinciples.length > 0 && (
                <div className="sm:col-span-2 rounded-xl bg-emerald-500/8 border border-emerald-400/20 p-2.5">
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
        </div>
      )}

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto space-y-5 py-2 hide-scrollbar">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-6">
            <div>
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-cyan-500/20 via-indigo-500/20 to-purple-500/20 border border-cyan-500/30 flex items-center justify-center mx-auto mb-4 text-cyan-400 shadow-[0_0_25px_rgba(6,182,212,0.25)]">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2a8 8 0 0 0-8 8c0 3.31 2.69 6 6 6h4a6 6 0 0 0 6-6 8 8 0 0 0-8-8z"/>
                  <path d="M10 18v3"/>
                  <path d="M14 18v3"/>
                </svg>
              </div>
              <h2 className="text-2xl font-serif text-white font-medium tracking-tight">Cognitive Sparring Deck</h2>
              <p className="text-xs font-mono text-white/50 max-w-md mt-1.5 leading-relaxed">
                Direct neural interface with your episodic memory graph, subconscious life vectors, and mental models.{' '}
                {micVerified && ttsVerified
                  ? 'Speak, upload images, or listen to thoughts out loud.'
                  : micVerified
                    ? 'Speak, type, or upload images to spar.'
                    : ttsVerified
                      ? 'Upload images or listen to thoughts out loud.'
                      : 'Type a prompt or upload images to spar.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-lg">
              {samplePrompts.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setInput(p.text);
                    if (p.title.includes('📸')) {
                      fileInputRef.current?.click();
                    }
                  }}
                  className="p-3.5 text-left rounded-2xl bg-[#0c0d18]/60 hover:bg-[#121424]/80 border border-white/10 hover:border-cyan-500/40 transition-all duration-200 group shadow-lg hover:shadow-[0_0_20px_rgba(6,182,212,0.15)] flex flex-col justify-between"
                >
                  <div className="text-xs font-medium text-cyan-300 group-hover:text-cyan-200 transition-colors flex items-center justify-between">
                    <span>{p.title}</span>
                    <span className="text-white/20 group-hover:text-cyan-400 text-xs transition-colors">↗</span>
                  </div>
                  <div className="text-[11px] text-white/50 mt-1.5 line-clamp-2 leading-relaxed font-sans">{p.text}</div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[88%] sm:max-w-[80%] rounded-2xl p-4 sm:p-5 relative group transition-all ${
                  msg.role === 'user' 
                    ? 'bg-gradient-to-r from-cyan-950/40 via-blue-950/50 to-indigo-950/60 border border-cyan-500/30 border-r-2 border-r-cyan-400 text-white rounded-tr-sm shadow-lg' 
                    : msg.isNotRecorded 
                      ? 'bg-rose-950/40 text-rose-200 border border-rose-900/50 rounded-tl-sm' 
                      : 'bg-[#0c0d18]/90 text-white border border-white/10 border-t-cyan-500/50 rounded-tl-sm shadow-[0_12px_36px_rgba(0,0,0,0.6)] backdrop-blur-2xl'
                }`}
              >
                {/* User attached image rendering */}
                {msg.image && (
                  <div className="mb-3 rounded-xl overflow-hidden border border-white/20 max-w-xs shadow-md">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={msg.image} alt="User upload" className="w-full h-auto max-h-60 object-cover" />
                  </div>
                )}

                <div className={`whitespace-pre-wrap leading-relaxed ${
                  msg.role === 'user' ? 'text-sm font-sans text-white/95' : 'text-sm sm:text-base font-serif text-slate-100'
                }`}>
                  {msg.content}
                  {isStreaming && msg.role === 'assistant' && msg.id === messages[messages.length - 1]?.id && (
                    <span className="inline-block w-1.5 h-4 ml-1 bg-cyan-400/80 animate-pulse align-middle rounded-sm" />
                  )}
                </div>

                {/* Verification Shield & Local Neocortex Badges */}
                {msg.role === 'assistant' && (msg.neocortex?.active || msg.verification) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {msg.verification && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedReceiptsId((cur) => (cur === msg.id ? null : msg.id))
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono border transition-colors ${
                          msg.verification.source === 'abstained'
                            ? 'bg-slate-500/15 border-slate-400/30 text-slate-300'
                            : msg.verification.source === 'repaired_by_shield'
                              ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                              : 'bg-cyan-500/12 border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/20'
                        }`}
                        title="Click to inspect exact verbatim memory receipts"
                      >
                        <span>
                          {msg.verification.source === 'abstained'
                            ? '○ Honest Abstention'
                            : msg.verification.source === 'repaired_by_shield'
                              ? '🛡 Shield Repaired'
                              : msg.verification.source === 'symbolic'
                                ? '✓ Exact Symbolic Recall'
                                : '✓ Fact-Verified'}
                        </span>
                        {msg.verification.receiptCount > 0 && (
                          <span className="text-white/60">
                            · {msg.verification.receiptCount} {msg.verification.receiptCount === 1 ? 'receipt' : 'receipts'}
                          </span>
                        )}
                      </button>
                    )}

                    {msg.neocortex?.active && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-400/30 text-[10px] font-mono text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        <span>Local Neocortex Weights · {msg.neocortex.snapshotId}</span>
                      </div>
                    )}
                  </div>
                )}

                {msg.role === 'assistant' &&
                  expandedReceiptsId === msg.id &&
                  msg.verification?.receipts &&
                  msg.verification.receipts.length > 0 && (
                    <div className="mt-2 p-3 rounded-xl bg-black/45 border border-cyan-500/20 space-y-2 text-[11px]">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                        Verified Source Receipts
                      </div>
                      {msg.verification.receipts.map((rc) => (
                        <div key={rc.id} className="border-l-2 border-cyan-500/40 pl-2.5 space-y-0.5">
                          <div className="font-mono text-[10px] text-white/50">
                            [{rc.date}] {rc.title}
                          </div>
                          <div className="text-white/80 leading-snug">&ldquo;{rc.quote}&rdquo;</div>
                        </div>
                      ))}
                    </div>
                  )}

                {/* Clickable 3D Entity Citations */}
                {msg.role === 'assistant' && msg.entityCitations && msg.entityCitations.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap gap-1.5 items-center">
                    <span className="text-[10px] font-mono text-white/35 uppercase tracking-widest mr-0.5">
                      3D Brain Nodes:
                    </span>
                    {msg.entityCitations.map((cit, i) => {
                      const lobeColor = cit.lobe ? BRAIN_LOBES[cit.lobe]?.color : undefined;
                      const focusParam = encodeURIComponent(cit.id || cit.name);
                      return (
                        <Link
                          key={cit.id || `${cit.name}-${i}`}
                          href={`/?focus=${focusParam}`}
                          style={lobeColor ? { borderColor: `${lobeColor}55` } : undefined}
                          className="text-[11px] font-mono bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-200 hover:text-white px-2.5 py-1 rounded-full border border-indigo-400/30 transition-all inline-flex items-center gap-1.5"
                          title={`Fly 3D camera to ${cit.name}`}
                        >
                          <span>🧠</span>
                          <span>{cit.name}</span>
                          <span className="text-cyan-300 text-[10px]">&rarr; View in 3D</span>
                        </Link>
                      );
                    })}
                  </div>
                )}

                {/* Voice speech button & citations for assistant answers */}
                {msg.role === 'assistant' && (ttsVerified || (msg.citations && msg.citations.length > 0)) && (
                  <div className="mt-3.5 pt-3 border-t border-white/10 flex items-center justify-between gap-3 flex-wrap">
                    {ttsVerified && (
                      <button
                        onClick={() => handleSpeakText(msg.id, msg.content)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono transition-all ${
                          activeSpeechId === msg.id 
                            ? 'bg-cyan-500 text-black font-semibold shadow-[0_0_15px_#22d3ee] animate-pulse' 
                            : 'bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/10'
                        }`}
                        title={activeSpeechId === msg.id ? 'Stop voice playback' : 'Listen to Virtual Me speak'}
                      >
                        {activeSpeechId === msg.id ? (
                          <>
                            <span className="w-2 h-2 rounded-full bg-black animate-ping"></span>
                            <span>Speaking...</span>
                          </>
                        ) : (
                          <>
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                              <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                            </svg>
                            <span>Listen to Twin</span>
                          </>
                        )}
                      </button>
                    )}

                    {msg.citations && msg.citations.length > 0 && (
                      <div className="flex gap-1.5 flex-wrap items-center">
                        <span className="text-[10px] font-mono text-white/30 uppercase tracking-widest">Grounding:</span>
                        {msg.citations.map((cit, i) => (
                          <a 
                            key={i} 
                            href={`/timeline?search=${encodeURIComponent(cit)}`}
                            className="text-[11px] font-mono bg-cyan-950/40 text-cyan-300 hover:text-white px-2 py-0.5 rounded-md border border-cyan-500/30 hover:border-cyan-400 transition-colors inline-block"
                          >
                            [{cit}]
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {isLoading && !isStreaming && (
          <div className="flex items-start">
            <div className="bg-[#0c0d18]/90 border border-cyan-500/30 rounded-2xl rounded-tl-sm p-4 flex items-center gap-3 backdrop-blur-2xl shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
              <div className="flex items-center gap-1">
                <span className="w-1.5 h-4 rounded-full bg-cyan-400 animate-pulse"></span>
                <span className="w-1.5 h-6 rounded-full bg-indigo-400 animate-pulse delay-100"></span>
                <span className="w-1.5 h-3 rounded-full bg-cyan-400 animate-pulse delay-200"></span>
              </div>
              <span className="text-xs font-mono text-cyan-300/80">Simulating neural pathways &amp; episodic memories...</span>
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
            className="w-16 h-16 rounded-xl object-cover border-2 border-cyan-500 shadow-[0_0_15px_rgba(6,182,212,0.4)]"
          />
          <button
            type="button"
            onClick={handleRemoveImage}
            className="absolute -top-1.5 -right-1.5 bg-black/90 hover:bg-rose-500 text-white w-5 h-5 rounded-full text-xs flex items-center justify-center border border-white/20 transition-colors"
          >
            &times;
          </button>
        </div>
      )}

      {/* Futuristic Floating Input Dock */}
      <div className="pt-2 shrink-0">
        <form 
          onSubmit={handleSubmit} 
          className="flex items-center gap-2 p-1.5 rounded-full bg-[#0c0d18]/90 backdrop-blur-2xl border border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.7)]"
        >
          {/* Hidden File Input for Vision */}
          <input 
            type="file" 
            ref={fileInputRef} 
            accept="image/*" 
            className="hidden" 
            onChange={handleImageSelect}
          />

          {/* Camera / Attachment Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`p-2.5 rounded-full border transition-all shrink-0 ${
              attachedImage 
                ? 'bg-cyan-500/20 border-cyan-500 text-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.3)]' 
                : 'bg-white/5 border-white/10 text-white/60 hover:text-white hover:bg-white/10'
            }`}
            title="Attach image or photo for visual evaluation"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
              <circle cx="12" cy="13" r="4"/>
            </svg>
          </button>

          {/* Voice Audio Recorder */}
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

          {/* Text Input */}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              attachedImage
                ? "How's this person / would I like them?"
                : micVerified
                  ? 'Spar with your digital twin or speak...'
                  : 'Spar with your digital twin...'
            }
            className="flex-1 bg-transparent px-3 py-2 text-white placeholder-white/30 focus:outline-none text-sm font-sans"
          />

          {/* Submit Button */}
          <button 
            type="submit" 
            disabled={(!input.trim() && !attachedImage) || isLoading}
            className="bg-gradient-to-r from-cyan-500 to-blue-600 text-white p-2.5 rounded-full hover:brightness-110 disabled:opacity-30 disabled:cursor-not-allowed transition-all shrink-0 shadow-[0_0_15px_rgba(6,182,212,0.4)]"
            title="Send query"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13"></line>
              <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
            </svg>
          </button>
        </form>
      </div>
    </div>
  );
}
