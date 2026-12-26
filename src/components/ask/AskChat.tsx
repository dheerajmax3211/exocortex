'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AudioRecorder } from '@/components/add/AudioRecorder';
import calm from '@/components/calm/calm.module.css';
import {
  askLocalBrain, getLocalEntitiesPayload, isLocalFirstMode,
} from '@/lib/local-runtime/local-brain-client';
import { bringBack, openBrain } from '@/lib/brain';
import { IN_PHONE_APP } from '@/lib/in-phone';
import { cloudAiIsOn } from '@/lib/local-runtime/cloud-ai';
import { getLocalModel } from '@/lib/local-runtime/local-model';
import { markTtsUnreliable, subscribeMicVerified, subscribeTtsVerified } from '@/lib/voice-support';
import AboutPanel from './AboutPanel';
import AiPanel from './AiPanel';
import Answer, { type Reply } from './Answer';
import css from './ask.module.css';

interface Message extends Reply {
  id: string;
  role: 'user' | 'assistant';
  image?: string;
}

const HISTORY_KEY = 'virtual_twin_messages';
const ALWAYS_ASKED = ['Who am I?', 'What is coming up?'];

/** Questions about people and places the person has really written about. */
async function suggestQuestions(local: boolean): Promise<string[]> {
  const list: Array<{ name: string; type: string; props?: Record<string, unknown> | null }> = local
    ? await getLocalEntitiesPayload()
    : await fetch('/api/entities?limit=40').then((r) => (r.ok ? r.json() : { data: [] })).then((b) => b.data ?? []);
  return list
    .filter((e) => ['person', 'place', 'restaurant', 'event'].includes(e.type) && !e.props?.is_user && !e.props?.is_domain_hub && /^\p{Lu}[\p{L}' -]{2,24}$/u.test(e.name))
    .slice(0, 3)
    .map((e) => `What do I remember about ${e.name}?`);
}

async function readReply(res: Response, onText: (text: string) => void): Promise<Reply> {
  const body = (p: any): Reply => ({
    content: p.content || p.answer || '',
    entityCitations: p.entityCitations ?? [],
    isNotRecorded: Boolean(p.isNotRecorded),
    neocortex: p.neocortex ?? null,
    verification: p.verification ?? null,
    model: p.model,
  });
  if (!(res.headers.get('content-type') || '').includes('text/event-stream') || !res.body) {
    return body(await res.json());
  }

  let text = '';
  let done: Reply | null = null;
  let error: string | null = null;
  const take = (raw: string) => {
    const line = raw.trim();
    if (!line.startsWith('data:')) return;
    let p: any;
    try {
      p = JSON.parse(line.slice(5));
    } catch {
      return; // "[DONE]" and keep-alive lines are not JSON.
    }
    if (p.type === 'delta' && typeof p.text === 'string') onText(text += p.text);
    else if (p.type === 'done') done = body(p);
    else if (p.type === 'error') error = p.error || 'Stream error';
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done: ended } = await reader.read();
    if (ended) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    lines.forEach(take);
  }
  take(buffer);
  if (error && !text) throw new Error(error);
  return done ?? { content: text };
}

export default function AskChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [pictureError, setPictureError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [speakAsMe, setSpeakAsMe] = useState(false);
  const [activeSpeechId, setActiveSpeechId] = useState<string | null>(null);
  const [ttsVerified, setTtsVerified] = useState(false);
  const [micVerified, setMicVerified] = useState(false);
  const [local, setLocal] = useState<boolean | null>(null);
  const [hasAi, setHasAi] = useState(false);
  const [ideas, setIdeas] = useState<string[]>([]);
  const [panel, setPanel] = useState<'ai' | 'about' | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const findAi = () => setHasAi(IN_PHONE_APP || cloudAiIsOn() || getLocalModel() !== null);

  useEffect(() => {
    const onDevice = isLocalFirstMode();
    setLocal(onDevice);
    findAi();
    setSpeakAsMe(localStorage.getItem('speakAsMe') === 'true');
    try {
      const saved = sessionStorage.getItem(HISTORY_KEY);
      if (saved) setMessages(JSON.parse(saved));
    } catch {
      sessionStorage.removeItem(HISTORY_KEY);
    }
    suggestQuestions(onDevice).then(setIdeas).catch(() => setIdeas([]));

    const unsubTts = subscribeTtsVerified((verified) => {
      setTtsVerified(verified);
      if (!verified && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        setActiveSpeechId(null);
      }
    });
    const unsubMic = subscribeMicVerified(setMicVerified);
    return () => {
      unsubTts();
      unsubMic();
    };
  }, []);

  useEffect(() => {
    try {
      if (messages.length > 0) sessionStorage.setItem(HISTORY_KEY, JSON.stringify(messages));
      else sessionStorage.removeItem(HISTORY_KEY);
    } catch {
      // The browser's storage is full or blocked. The conversation still works; it is lost on reload.
    }
    if (messages.length > 0) endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, isLoading]);

  const clear = () => {
    if (activeSpeechId) window.speechSynthesis.cancel();
    setActiveSpeechId(null);
    setMessages([]);
  };

  const switchVoice = () => {
    localStorage.setItem('speakAsMe', String(!speakAsMe));
    setSpeakAsMe(!speakAsMe);
  };

  const connect = useCallback(() => {
    setPanel('ai');
    topRef.current?.scrollIntoView({ block: 'start' });
  }, []);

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
      v.lang === navigator.language || v.name.includes('Natural') || v.lang.startsWith('en')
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
      setPictureError('That file is not a picture. Choose a photo or a screenshot.');
      return;
    }

    setPictureError(null);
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

  const ask = async (question: string, image: string | null = null) => {
    const text = question.trim();
    if ((!text && !image) || isLoading) return;

    const asked: Message = { id: crypto.randomUUID(), role: 'user', content: text, image: image || undefined };
    const answerId = crypto.randomUUID();
    const history = [...messages, asked];
    const show = (reply: Reply) => setMessages((prev) => [...prev.filter((m) => m.id !== answerId), { ...reply, id: answerId, role: 'assistant' }]);

    setMessages(history);
    setPanel(null);
    setIsLoading(true);
    try {
      if (isLocalFirstMode()) {
        const past = messages.filter((m) => m.content).map(({ role, content }) => ({ role, content }));
        const res = await askLocalBrain(text, speakAsMe, past);
        show({ content: res.answer, model: res.model, entityCitations: res.entityCitations, isNotRecorded: res.verification.source === 'abstained', verification: res.verification });
        return;
      }
      // What comes to mind here is what the server reads first.
      const brain = text ? await openBrain().catch((e) => { console.error('The brain could not be opened:', e); return null; }) : null;
      const cameToMind = brain ? (await bringBack(brain, text, { limit: 40 })).map((r) => r.memory.id) : [];
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history.map(({ role, content, image: picture }) => ({ role, content, image: picture })), speak_as_me: speakAsMe, image, stream: true, came_to_mind: cameToMind }),
      });
      if (!res.ok) throw new Error(`Ask answered ${res.status}`);
      const reply = await readReply(res, (soFar) => { setStreamingId(answerId); show({ content: soFar }); });
      if (!reply.content) throw new Error('Ask sent an empty answer');
      show(reply);
    } catch (err) {
      console.error(err);
      show({ content: 'That question didn’t go through.', failed: true });
    } finally {
      setIsLoading(false);
      setStreamingId(null);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    // On a phone the keyboard would cover the answer.
    if (window.matchMedia('(pointer: coarse)').matches) (document.activeElement as HTMLElement | null)?.blur();
    ask(input, attachedImage);
    setInput('');
    handleRemoveImage();
  };

  /** Asks the question above an answer again. */
  const askAgain = (index: number) => {
    const question = messages.slice(0, index).reverse().find((m) => m.role === 'user');
    if (question) ask(question.content, question.image ?? null);
  };

  const empty = messages.length === 0;
  return (
    <main ref={topRef} className={calm.clear}>
      {empty && (
        <section className={`${calm.scene} ${css.scene}`}>
          <div className={calm.sceneText}><h1>What would you like to remember?</h1></div>
        </section>
      )}

      <div className={calm.column}>
        <div className={empty ? css.bar : `${css.bar} ${css.barTop}`}>
          {local && <button type="button" className={calm.link} aria-expanded={panel === 'ai'} onClick={() => setPanel(panel === 'ai' ? null : 'ai')}>{hasAi ? 'AI' : 'Connect an AI'}</button>}
          {local === false && <button type="button" className={calm.link} aria-expanded={panel === 'about'} onClick={() => setPanel(panel === 'about' ? null : 'about')}>About you</button>}
          <button type="button" className={calm.link} onClick={switchVoice}>{speakAsMe ? 'Answer me as “you”' : 'Answer me as “I”'}</button>
          {!empty && <button type="button" className={calm.link} onClick={clear}>Start over</button>}
        </div>

        {panel === 'ai' && <AiPanel onChange={findAi} />}
        {panel === 'about' && <AboutPanel />}

        {empty ? (
          <div className={css.ideas}>
            {[...ideas, ...ALWAYS_ASKED].map((q) => <button key={q} type="button" className={calm.link} onClick={() => ask(q)}>{q}</button>)}
          </div>
        ) : (
          <div className={css.talk}>
            {messages.map((m, i) => m.role === 'user' ? (
              <section key={m.id} className={css.turn}>
                <h2 className={calm.heading}>{m.content || 'About this picture'}</h2>
                {/* eslint-disable-next-line @next/next/no-img-element -- a picture held in memory */}
                {m.image && <img src={m.image} alt="The picture you asked about" />}
                {messages[i + 1]?.role === 'assistant'
                  ? (
                    <Answer
                      reply={messages[i + 1]}
                      local={Boolean(local)}
                      streaming={streamingId === messages[i + 1].id}
                      speaking={activeSpeechId === messages[i + 1].id}
                      onSpeak={ttsVerified ? () => handleSpeakText(messages[i + 1].id, messages[i + 1].content) : undefined}
                      onAskAgain={() => askAgain(i + 1)}
                      onConnect={connect}
                    />
                  )
                  : isLoading && i === messages.length - 1 && <p role="status" className={css.waiting}>{local && hasAi ? 'Reading your memories.' : 'Looking through your memories.'}</p>}
              </section>
            ) : null)}
          </div>
        )}
        <div ref={endRef} className={css.end} />

        <div className={css.dock}>
          {attachedImage && (
            <div className={css.attached}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a picture held in memory */}
              <img src={attachedImage} alt="The picture you are asking about" />
              <button type="button" className={calm.link} onClick={handleRemoveImage}>Remove</button>
            </div>
          )}
          {pictureError && <p role="alert" className={calm.error}>{pictureError}</p>}
          <form onSubmit={submit}>
            {local === false && (
              <>
                <input type="file" ref={fileInputRef} accept="image/*" className={css.hidden} tabIndex={-1} aria-hidden="true" onChange={handleImageSelect} />
                <button type="button" className={calm.secondary} onClick={() => fileInputRef.current?.click()}>Photo</button>
              </>
            )}
            {micVerified && (
              <AudioRecorder
                onTranscription={(heard) => setInput((prev) => (prev ? `${prev} ${heard}` : heard))}
                isProcessing={isLoading}
                onUnavailable={() => setMicVerified(false)}
              />
            )}
            <input
              type="text"
              className={`${calm.field} ${css.box}`}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Your question"
              placeholder="Ask about any day"
              autoComplete="off"
            />
            <button type="submit" className={calm.primary} disabled={(!input.trim() && !attachedImage) || isLoading}>Ask</button>
          </form>
        </div>
      </div>
    </main>
  );
}
