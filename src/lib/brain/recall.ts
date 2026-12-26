import { analyzeEmotionalAffect } from '../cognitive-memory';
import { daysAskedAbout, nameFinder, stems } from './words';

export interface Memory { id: string; text: string; /** The day it happened. */ date: string; /** When it was written down. */ keptAt?: string | null }
/** One time a memory came back to the person. `with` holds the others that came with it. */
export interface Return { id: string; at: string; with?: string[] }
export type Vector = Float32Array | number[];
/** How easily a memory would come back to a person. It never means the words are gone. */
export type Clarity = 'vivid' | 'clear' | 'faded' | 'deep';
export type Because = { kind: 'words' | 'meaning' | 'when' } | { kind: 'name'; name: string } | { kind: 'led'; from: string };
export interface Recalled { memory: Memory; score: number; clarity: Clarity; because: Because }

const DAY = 86_400_000;
const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);

export function closeness(a: Vector, b: Vector): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

/**
 * The usual rate at which people forget, slowed for a day that was felt strongly or was
 * unlike the days before it.
 */
export const fadingRate = (feeling: number, surprise: number) => 0.5 * (1 - 0.4 * Math.max(0, Math.min(1, 0.65 * feeling + 0.35 * surprise)));

/** ACT-R base-level activation: every time a memory comes up it gets stronger, and each of those fades as a power of time. */
export function strength(daysAgo: number[], rate: number): number {
  return Math.log(daysAgo.reduce((sum, d) => sum + Math.max(d, 0.04) ** -rate, 0));
}

export const clarityOf = (s: number): Clarity => (s > -1.2 ? 'vivid' : s > -2.1 ? 'clear' : s > -2.9 ? 'faded' : 'deep');

const NOW_WORDS = /\b(now|nowadays|currently|these days|at the moment|lately|still|latest|current)\b|^(where do i|what do i|who do i|am i|do i|what is my|what's my|which)\b/i;
const THEN_WORDS = /\b(used to|first|originally|back then|before|when i was|did i|was i|were)\b/i;

interface Known { memory: Memory; words: Map<string, number>; length: number; names: string[]; day: number; feeling: number }

const SAMPLE = 700;

/** Finds memories the way a person's do: by meaning, by who and when, and by one leading to another. */
export class Recall {
  private readonly known: Known[];
  private readonly at = new Map<string, number>();
  private readonly byWord = new Map<string, number[]>();
  private readonly byName = new Map<string, number[]>();
  private readonly byDay = new Map<number, number[]>();
  private readonly returns = new Map<string, Return[]>();
  private readonly crowds = new Map<number, number>();
  private readonly averageLength: number;

  constructor(memories: Memory[], private readonly vectors: Map<string, Vector> = new Map(), returns: Return[] = [], private readonly surprise: Map<string, number> = new Map()) {
    const namesIn = nameFinder(memories.map((m) => m.text));
    this.known = memories.map((memory) => {
      const list = stems(memory.text);
      const words = new Map<string, number>();
      for (const w of list) words.set(w, (words.get(w) ?? 0) + 1);
      return { memory, words, length: list.length, names: namesIn(memory.text), day: dayNumber(memory.date), feeling: analyzeEmotionalAffect(memory.text).arousal };
    });
    const add = <K,>(map: Map<K, number[]>, key: K, i: number) => { const l = map.get(key); if (l) l.push(i); else map.set(key, [i]); };
    this.known.forEach((k, i) => {
      this.at.set(k.memory.id, i);
      for (const w of k.words.keys()) add(this.byWord, w, i);
      for (const n of k.names) add(this.byName, n.toLowerCase(), i);
      add(this.byDay, k.day, i);
    });
    for (const r of returns) this.returns.set(r.id, [...(this.returns.get(r.id) ?? []), r]);
    this.averageLength = this.known.reduce((s, k) => s + k.length, 0) / (this.known.length || 1);
  }

  strengthOf(id: string, now = new Date()): number {
    const k = this.known[this.at.get(id)!];
    const today = now.getTime() / DAY;
    const times = [today - k.day - 0.5, ...(this.returns.get(id) ?? []).map((r) => today - Date.parse(r.at) / DAY)];
    // Writing about a day long gone is itself a time it came back.
    if (k.memory.keptAt) {
      const kept = Date.parse(k.memory.keptAt) / DAY;
      if (kept - k.day > 2) times.push(today - kept);
    }
    return strength(times, fadingRate(k.feeling, this.surprise.get(id) ?? 0.5));
  }

  clarity(id: string, now = new Date()): Clarity { return clarityOf(this.strengthOf(id, now)); }

  private rarity(list?: number[]): number {
    const n = list?.length ?? 0;
    return Math.log(1 + (this.known.length - n + 0.5) / (n + 0.5));
  }

  /** What one memory brings up, each with how strongly. A name shared by hundreds of memories brings up none of them strongly. */
  private leadsTo(i: number): Map<number, number> {
    const k = this.known[i];
    const out = new Map<number, number>();
    const pass = (j: number, w: number) => { if (j !== i) out.set(j, Math.max(out.get(j) ?? 0, w)); };
    for (const n of k.names) {
      const list = this.byName.get(n.toLowerCase())!;
      if (list.length <= 400) for (const j of list) pass(j, 0.8 / Math.sqrt(list.length));
    }
    for (const [gap, w] of [[0, 0.5], [1, 0.3], [-1, 0.2]] as const) for (const j of this.byDay.get(k.day + gap) ?? []) pass(j, w);
    for (const r of this.returns.get(k.memory.id) ?? []) for (const id of r.with ?? []) { const j = this.at.get(id); if (j !== undefined) pass(j, 0.6); }
    const v = this.vectors.get(k.memory.id);
    if (v) this.known.forEach((o, j) => { const u = this.vectors.get(o.memory.id); if (u) { const c = closeness(v, u); if (c > 0.45) pass(j, c); } });
    return out;
  }

  /** How many others are almost the same. One day among many alike is hard to call up on its own, as it is for people. */
  private crowd(i: number): number {
    const kept = this.crowds.get(i);
    if (kept !== undefined) return kept;
    const v = this.vectors.get(this.known[i].memory.id);
    let n = 0;
    // An even sample is enough to tell a crowd from a one-off, and keeps a long life as quick as a short one.
    const step = Math.max(1, Math.floor(this.known.length / SAMPLE));
    if (v) for (let j = i % step; j < this.known.length; j += step) {
      const u = j !== i && this.vectors.get(this.known[j].memory.id);
      if (u && closeness(u, v) > 0.75) n += step;
    }
    this.crowds.set(i, n);
    return n;
  }

  private alike(i: number, j: number): boolean {
    const [a, b] = [this.known[i].memory, this.known[j].memory];
    const [v, u] = [this.vectors.get(a.id), this.vectors.get(b.id)];
    return v && u ? closeness(v, u) > 0.8 : a.text === b.text;
  }

  /**
   * What comes back for a cue, strongest first. `day` goes back to one day first and then
   * looks around it, for "what did I buy the day my sister had the baby".
   */
  recall(cue: string, options: { vector?: Vector | null; day?: { cue: string; vector?: Vector | null } | null; limit?: number; now?: Date; leaveOut?: string[]; spread?: boolean } = {}): Recalled[] {
    const { vector = null, limit = 8, now = new Date(), spread = true } = options;
    if (this.known.length === 0) return [];
    const names = [...this.byName.keys()].filter((n) => new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(cue));
    const when = daysAskedAbout(cue, now);
    const [from, to] = when ? [dayNumber(when.from), dayNumber(when.to)] : [0, 0];

    const words = new Float64Array(this.known.length);
    let most = 0;
    for (const w of new Set(stems(cue))) {
      const list = this.byWord.get(w);
      const rare = this.rarity(list);
      most += rare;
      for (const i of list ?? []) {
        const k = this.known[i];
        const n = k.words.get(w)!;
        words[i] += rare * (n * 2.2) / (n + 1.2 * (0.25 + 0.75 * k.length / this.averageLength));
      }
    }

    const newest = this.known.reduce((m, k) => Math.max(m, k.day), -Infinity);
    const oldest = this.known.reduce((m, k) => Math.min(m, k.day), Infinity);
    const wantsNow = NOW_WORDS.test(cue) && !THEN_WORDS.test(cue) && !when;
    const seeds = this.known.map((k, i): { i: number; score: number; because: Because } => {
      const said = most ? Math.min(1, words[i] / most) : 0;
      const u = vector && this.vectors.get(k.memory.id);
      const name = names.find((n) => k.names.some((m) => m.toLowerCase() === n));
      const inside = when && k.day >= from && k.day <= to;
      let score = u ? Math.max(0, closeness(vector!, u)) + 0.2 * said : 0.8 * said;
      if (name) score += 0.05;
      if (when) score = inside ? score + 0.35 : score * 0.55;
      if (wantsNow && newest > oldest) score *= 1 + 0.25 * ((k.day - oldest) / (newest - oldest));
      const because: Because = name ? { kind: 'name', name: k.names.find((m) => m.toLowerCase() === name)! }
        : inside && said < 0.3 ? { kind: 'when' }
          : { kind: said >= 0.3 || !u ? 'words' : 'meaning' };
      return { i, score, because };
    });

    const day = options.day && this.recall(options.day.cue, { vector: options.day.vector, limit: 1, now, spread: false })[0];
    if (day) {
      const there = this.known[this.at.get(day.memory.id)!].day;
      for (const s of seeds) {
        const gap = Math.abs(this.known[s.i].day - there);
        if (gap <= 1) { s.score += gap ? 0.3 : 0.6; if (this.known[s.i].memory.id !== day.memory.id) s.because = { kind: 'led', from: day.memory.id }; }
      }
    }

    // A quick sense of what is familiar first, then a closer look at only those.
    const order = seeds.filter((s) => s.score > 0.12).sort((a, b) => b.score - a.score).slice(0, 240);
    for (const s of order) s.score += 0.012 * Math.max(-4, this.strengthOf(this.known[s.i].memory.id, now)) - 0.05 * Math.log1p(this.crowd(s.i));
    order.sort((a, b) => b.score - a.score);

    if (spread && order.length) {
      const first = order[0];
      const found = new Map(order.map((s) => [s.i, s]));
      for (const [j, w] of this.leadsTo(first.i)) {
        // What a memory leads to follows behind what was really asked for.
        const score = Math.min(first.score * 0.9, 0.55 * first.score * w + 0.6 * (found.get(j)?.score ?? 0));
        const s = found.get(j);
        if (s && s.score >= score) continue;
        const led = { i: j, score, because: { kind: 'led', from: this.known[first.i].memory.id } as Because };
        found.set(j, led);
      }
      order.splice(0, order.length, ...[...found.values()].sort((a, b) => b.score - a.score));
    }

    const skip = new Set(options.leaveOut);
    const out: typeof order = [];
    for (const s of order) {
      if (out.length >= limit) break;
      // The same ordinary day many times over takes one place, not all of them.
      if (skip.has(this.known[s.i].memory.id) || out.some((o) => this.alike(o.i, s.i))) continue;
      out.push(s);
    }
    return out.map((s) => ({ memory: this.known[s.i].memory, score: s.score, clarity: this.clarity(this.known[s.i].memory.id, now), because: s.because }));
  }
}

/** How unlike everything before it a memory was: 1 for a first, near 0 for one more of the same. */
export function surpriseOf(vector: Vector, earlier: Iterable<Vector>): number {
  let nearest = 0;
  for (const v of earlier) nearest = Math.max(nearest, closeness(vector, v));
  return Math.max(0, Math.min(1, 1 - nearest));
}
