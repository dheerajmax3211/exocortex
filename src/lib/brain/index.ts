import { getBrowserBrainStore, getStorageMode, isLocalFirstMode } from '../local-runtime/local-brain-client';
import { beliefsFrom, sayBelief, type Belief } from './beliefs';
import { bestOf, choiceIn, guess, nextQuestion, pointingTo, scoreOf, trustIn, type Answered, type Guess, type Question, type Score } from './guess';
import { meaningOf } from './meaning';
import { closeness, Recall, surpriseOf, type Memory, type Recalled, type Return, type Vector } from './recall';
import { SelfStore, type KeptVector, type Voice } from './self-store';
import { sleep, type Night } from './sleep';
import { tiedToADay } from './words';

export interface Brain {
  store: SelfStore;
  memories: Memory[];
  vectors: Map<string, Vector>;
  recall: Recall;
  answers: Answered[];
  wrong: Set<string>;
}

/** A short mark of a text. The words themselves are kept only with the memories. */
export function markOf(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

/** Gives up waiting, not working: what was started carries on. */
const within = <T,>(ms: number, work: Promise<T>): Promise<T | null> => Promise.race([work, new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);
const wait = () => new Promise<void>((go) => setTimeout(go));

/** Whose brain this is: this device's own, or the signed-in person's, who stays the same person without a connection. */
export async function whose(): Promise<string> {
  if (getStorageMode() === 'local') return 'device';
  const { createClient } = await import('../supabase/client');
  const { data } = await createClient().auth.getSession();
  if (!data.session) throw new Error('Unauthorized');
  return data.session.user.id;
}

async function readMemories(): Promise<Memory[]> {
  if (isLocalFirstMode()) {
    return (await (await getBrowserBrainStore()).listEntries())
      .filter((e) => e.status !== 'archived' && e.raw_text?.trim() && (e.event_date || e.entered_at))
      .map((e) => ({ id: e.id, text: e.raw_text, date: (e.event_date || e.entered_at)!.slice(0, 10), keptAt: e.entered_at }));
  }
  const all: Memory[] = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`/api/timeline?limit=500&page=${page}`);
    if (!res.ok) throw new Error(res.status === 401 ? 'Unauthorized' : 'Your memories could not be opened just now.');
    const days = Object.values((await res.json()).entriesByDate ?? {}).flat() as Array<{ id: string; raw_text: string; event_date?: string; entered_at?: string }>;
    all.push(...days.filter((e) => e.raw_text?.trim() && (e.event_date || e.entered_at)).map((e) => ({ id: e.id, text: e.raw_text, date: (e.event_date || e.entered_at)!.slice(0, 10), keptAt: e.entered_at })));
    if (days.length < 500) return all;
  }
}

let store: { who: string; store: SelfStore } | null = null;
export async function selfStore(): Promise<SelfStore> {
  const who = await whose();
  if (store?.who !== who || store.store.closed) {
    store?.store.close();
    store = { who, store: await SelfStore.open(who) };
  }
  return store.store;
}

/** Erases everything learned, for everyone who used this browser. */
export async function forgetSelves(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const last = store?.who;
  store?.store.close();
  store = null;
  reading = null;
  await SelfStore.eraseAll(['device', ...(last ? [last] : [])]);
}

/** Forgets what was made from one memory: its meaning, its recording and the last look back. */
export async function forgetTraces(id: string, keepVoice = false): Promise<void> {
  const self = await selfStore();
  await self.remove('vectors', [id]);
  if (!keepVoice) await self.remove('voices', [id]);
  await self.setNote('night', null);
}

/** On signing out, takes away what holds the person's own words or can be worked out again. */
export async function tidyUp(): Promise<void> {
  const self = await selfStore();
  await self.empty('vectors');
  await self.setNote('night', null);
}

/** Works out the meaning of memories that are new or were edited, a few at a time. */
const PATIENCE = 4000;
let reading: { mark: string; work: Promise<Map<string, KeptVector>> } | null = null;
/** One reading at a time, so two screens never do the same work. */
function readOnce(self: SelfStore, who: string, memories: Memory[], onProgress?: (done: number, of: number) => void) {
  const mark = `${who} ${markOf(memories.map((m) => m.id + markOf(m.text)).join())}`;
  if (reading?.mark === mark) return reading.work;
  const work = (reading?.work.catch(() => null) ?? Promise.resolve(null)).then(() => readNew(self, memories, onProgress));
  reading = { mark, work };
  work.then(() => { if (reading?.work === work) reading = null; }, () => { if (reading?.work === work) reading = null; });
  return work;
}

async function readNew(self: SelfStore, memories: Memory[], onProgress?: (done: number, of: number) => void): Promise<Map<string, KeptVector>> {
  const kept = new Map((await self.all<KeptVector>('vectors')).map((v) => [v.id, v]));
  const here = new Set(memories.map((m) => m.id));
  const gone = [...kept.keys()].filter((id) => !here.has(id));
  // Without a connection only part of an account is here, so nothing is taken for removed.
  const whole = getStorageMode() === 'local' || !isLocalFirstMode();
  if (whole && gone.length) { await self.remove('vectors', gone); gone.forEach((id) => kept.delete(id)); }
  const fresh = memories.filter((m) => kept.get(m.id)?.of !== markOf(m.text)).sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 0; i < fresh.length; i += 16) {
    const part = fresh.slice(i, i + 16);
    const read = await meaningOf(part.map((m) => m.text));
    if (!read) break;
    const made = part.map((m, j): KeptVector => {
      const earlier = memories.flatMap((o) => { const v = kept.get(o.id); return v && o.id !== m.id && o.date <= m.date ? [v.v] : []; });
      const k = { id: m.id, of: markOf(m.text), v: read[j], surprise: surpriseOf(read[j], earlier) };
      kept.set(m.id, k);
      return k;
    });
    await self.put('vectors', made);
    onProgress?.(Math.min(i + 16, fresh.length), fresh.length);
  }
  return kept;
}

/** Opens the brain. It waits a few seconds for new memories to be read, and the rest are read while the person carries on. */
export async function openBrain(options: { onProgress?: (done: number, of: number) => void; patience?: number } = {}): Promise<Brain> {
  const [self, who, memories] = await Promise.all([selfStore(), whose(), readMemories()]);
  const work = readOnce(self, who, memories, options.onProgress);
  const kept = await within(options.patience ?? PATIENCE, work) ?? new Map((await self.all<KeptVector>('vectors')).map((k) => [k.id, k]));
  const [answers, returns, wrong] = await Promise.all([self.all<Answered>('answers'), self.all<Return>('returns'), self.note<string[]>('wrong')]);
  const vectors = new Map([...kept].map(([id, k]) => [id, k.v as Vector]));
  return { store: self, memories, vectors, answers, wrong: new Set(wrong ?? []), recall: new Recall(memories, vectors, returns, new Map([...kept].map(([id, k]) => [id, k.surprise]))) };
}

/** What comes to mind for some words. */
export async function bringBack(brain: Brain, cue: string, options: { limit?: number; leaveOut?: string[] } = {}): Promise<Recalled[]> {
  const tied = tiedToADay(cue);
  // On a slow connection the words alone answer the first question.
  const v = await within(PATIENCE, meaningOf(tied ? [tied.asked, tied.day] : [cue]));
  return brain.recall.recall(tied?.asked ?? cue, { ...options, vector: v?.[0], day: tied && { cue: tied.day, vector: v?.[1] } });
}

/** Remembers that these came back together, which makes them stronger and ties them to each other. */
export async function theseCameBack(brain: Pick<Brain, 'store'>, ids: string[]): Promise<void> {
  const at = new Date().toISOString();
  await brain.store.put('returns', ids.map((id) => ({ id, at, with: ids.filter((o) => o !== id) } satisfies Return)));
}

/** What a memory that was just kept reminds the brain of, if anything truly does. */
export async function remindedOf(text: string, id?: string): Promise<Recalled | null> {
  const brain = await openBrain();
  // The same words again are not a reminder of anything.
  const same = brain.memories.filter((m) => m.text === text).map((m) => m.id);
  const own = id ?? same.at(-1);
  const [first] = await bringBack(brain, text, { limit: 1, leaveOut: own ? [own, ...same] : same });
  if (!first || first.score < 0.45) return null;
  await theseCameBack(brain, own ? [first.memory.id, own] : [first.memory.id]);
  return first;
}

// ---- Recordings ----

export async function keepVoice(id: string, sound: Blob, seconds: number): Promise<void> {
  await (await selfStore()).put('voices', [{ id, type: sound.type, seconds, data: await sound.arrayBuffer() } satisfies Voice]);
}
export const voiceOf = async (id: string) => (await selfStore()).one<Voice>('voices', id);
export const voicesKept = async () => new Set(await (await selfStore()).keys('voices'));

// ---- The guesses ----

const optionKey = (q: Question, i: number) => `${q.ask} ${q.options[i]}`;
const known = new Map<string, Float32Array>();
/** Reads the questions once and keeps their meaning for the next visit. */
async function readQuestions(self: SelfStore, questions: Question[]): Promise<void> {
  if (known.size === 0) for (const [k, v] of (await self.note<Array<[string, Float32Array]>>('questions')) ?? []) known.set(k, v);
  const missing = [...new Set(questions.flatMap((q) => q.options.map((_, i) => optionKey(q, i))))].filter((k) => !known.has(k));
  if (!missing.length) return;
  const read = await meaningOf(missing);
  if (!read) return;
  missing.forEach((k, i) => known.set(k, read[i]));
  await self.setNote('questions', [...known]);
}
const vectorsOf = (q: Question) => {
  const list = q.options.map((_, i) => known.get(optionKey(q, i)));
  return list.every(Boolean) ? (list as Float32Array[]) : null;
};

/** What the person writes in words of their own, for guessing from it. */
const diaryOf = (brain: Brain) => brain.memories.slice(-3000).map((m) => brain.vectors.get(m.id)).filter((v): v is Vector => Boolean(v));

export interface Sealed { question: Question; guess: Guess }
/** Picks the next question and guesses the answer before the person sees it. */
export async function sealNext(brain: Brain, now = new Date()): Promise<Sealed> {
  const question = nextQuestion(brain.answers, now);
  await readQuestions(brain.store, [question, ...brain.answers.map((a) => a.question)]);
  return { question, guess: guess(question, brain.answers, vectorsOf, diaryOf(brain)) };
}

export async function answer(brain: Brain, sealed: Sealed, choice: number): Promise<Answered> {
  const a: Answered = { ...sealed, choice, at: new Date().toISOString() };
  await brain.store.put('answers', [a]);
  brain.answers.push(a);
  return a;
}

export interface Would extends Sealed { best: number; /** Whether it knows the person well enough to say. */ sure: boolean; why: Answered[]; memories: Recalled[] }
/** What the person would most likely choose, in a choice of their own. Null when the words hold no choice. */
export async function whatWouldIDo(brain: Brain, text: string): Promise<Would | null> {
  const question = choiceIn(text);
  if (!question) return null;
  await readQuestions(brain.store, [question, ...brain.answers.map((a) => a.question)]);
  const g = guess(question, brain.answers, vectorsOf, diaryOf(brain));
  // Only their own past answers decide here. How close it feels to the diary is not a reason.
  const best = g.by.cases.indexOf(Math.max(...g.by.cases));
  const why = pointingTo(question, best, brain.answers, vectorsOf);
  const { real } = scoreOf(brain.answers);
  return { question, guess: g, best, sure: real && why.length > 0 && g.by.cases[best] >= 1 / question.options.length + 0.08, why, memories: (await bringBack(brain, text, { limit: 3 })).filter((r) => r.score > 0.35) };
}

// ---- The night, and what it knows about the person ----

const NIGHT = 18 * 3_600_000;
interface KeptNight { at: string; of: number; night: Night }
/** Sleeps when there is something new and it has been a while. Otherwise gives back the last night. */
export async function lastNight(brain: Brain, now = new Date()): Promise<Night> {
  const last = await brain.store.note<KeptNight>('night');
  if (last && last.of === brain.memories.length && now.getTime() - Date.parse(last.at) < 7 * NIGHT) return last.night;
  if (last && now.getTime() - Date.parse(last.at) < NIGHT && brain.memories.length < last.of * 1.05) return last.night;
  await wait();
  const night = sleep(brain.memories, brain.vectors, last?.at ?? null, now);
  await brain.store.setNote('night', { at: now.toISOString(), of: brain.memories.length, night } satisfies KeptNight);
  return night;
}

export const beliefsOf = (brain: Brain, now = new Date()): Belief[] => beliefsFrom(brain.memories, now, brain.wrong);

export async function thatIsWrong(brain: Brain, id: string): Promise<void> {
  brain.wrong.add(id);
  await brain.store.setNote('wrong', [...brain.wrong]);
}

/** A short picture of the person for an AI that answers in their place, closest to the question first. */
export async function portraitFor(brain: Brain, about: string): Promise<string> {
  const all = beliefsOf(brain).slice(0, 80);
  if (!all.length) return '';
  const v = await meaningOf([about, ...all.map(sayBelief)]);
  const order = all.map((b, i) => ({ b, near: v ? closeness(v[0], v[i + 1]) : b.sure })).sort((x, y) => y.near - x.near).slice(0, 8);
  return order.map(({ b }) => `${sayBelief(b)}${b.changedFrom ? ' (they used to feel the other way)' : ''}. Their words: "${b.said.at(-1)!.quote.slice(0, 160)}"`).join('\n');
}

export { bestOf, sayBelief, scoreOf, trustIn };
export type { Answered, Belief, Guess, Memory, Night, Question, Recalled, Score };
