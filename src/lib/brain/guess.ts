import { QUESTIONS, SIDES, type Question } from './questions';
import { closeness, type Vector } from './recall';

export type { Question } from './questions';

/** What the brain thought before it was told, kept as it was at that moment. */
export interface Guess { chances: number[]; /** What each way of guessing said on its own. */ by: Record<Way, number[]>; trust: Record<Way, number> }
export interface Answered { question: Question; choice: number; at: string; guess: Guess }
/** The ways it can guess: what kind of person you are, how you chose in similar moments, what you write about, and an AI that reads all of that when there is one. */
export const WAYS = ['kind', 'cases', 'diary', 'reader'] as const;
export type Way = (typeof WAYS)[number];
/** Vectors for a question's answers, each read together with its question. */
export type OptionVectors = (q: Question) => Vector[] | null;

const softmax = (xs: number[]) => {
  const top = Math.max(...xs);
  const e = xs.map((x) => Math.exp(x - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / sum);
};
const even = (n: number) => new Array<number>(n).fill(1 / n);

export interface Kind { lean: number[]; /** How unsure it still is about each side, 1 at first. */ unsure: number[] }

/** Works out which way a person leans on each side, starting from "nobody knows" and moving only as far as the answers justify. */
export function kindOf(answers: Answered[]): Kind {
  const lean = SIDES.map(() => 0);
  const unsure = SIDES.map(() => 1);
  SIDES.forEach((_, side) => {
    const seen = answers.filter((a) => a.question.side === side && a.question.lean);
    for (let step = 0; step < 25; step++) {
      let slope = -lean[side];
      let bend = 1;
      for (const { question, choice } of seen) {
        const l = question.lean!;
        const p = softmax(l.map((x) => x * lean[side]));
        const mean = l.reduce((s, x, i) => s + x * p[i], 0);
        slope += l[choice] - mean;
        bend += l.reduce((s, x, i) => s + p[i] * (x - mean) ** 2, 0);
      }
      lean[side] += slope / bend;
      unsure[side] = 1 / Math.sqrt(bend);
    }
  });
  return { lean, unsure };
}

function byKind(q: Question, kind: Kind): number[] {
  if (q.side === undefined || !q.lean) return even(q.options.length);
  // Being unsure pulls the guess towards even.
  const pull = 1 / Math.sqrt(1 + (Math.PI / 8) * (2 * kind.unsure[q.side]) ** 2);
  return softmax(q.lean.map((l) => l * kind.lean[q.side!] * pull));
}

/** What the person chose in moments like this one, by meaning alone. It needs no side, so it works for any choice in their own words. */
function byCases(q: Question, answers: Answered[], vectorsOf: OptionVectors): number[] {
  const own = vectorsOf(q);
  if (!own) return even(q.options.length);
  const pull = own.map(() => 0);
  for (const a of answers) {
    pullOf(own, a, vectorsOf).forEach((x, i) => { pull[i] += x; });
  }
  return softmax(pull.map((x) => x * 6));
}

/** Which answer sounds most like what the person writes about their own days. */
function byDiary(q: Question, vectorsOf: OptionVectors, diary: Vector[]): number[] {
  const own = vectorsOf(q);
  if (!own || diary.length < 10) return even(q.options.length);
  const near = own.map((v) => {
    const best = diary.map((d) => closeness(v, d)).sort((a, b) => b - a).slice(0, 5);
    return best.reduce((a, b) => a + b, 0) / best.length;
  });
  return softmax(near.map((x) => x * 14));
}

/** Where trust begins, before any answer has shown which way works for this person. */
const START: Record<Way, number> = { kind: 0, cases: -1, diary: -1.5, reader: -0.7 };

/** How far each way of guessing has earned trust, from how it did on past answers. Older days count less, so trust can move. */
export function trustIn(answers: Answered[]): Record<Way, number> {
  let log: Record<Way, number> = { ...START };
  for (const a of answers) {
    if (isOwn(a.question)) continue;
    const next = { ...log };
    for (const w of WAYS) next[w] = 0.98 * log[w] + Math.log(Math.max(0.05, a.guess.by[w]?.[a.choice] ?? 1 / a.question.options.length));
    log = next;
  }
  const s = softmax(WAYS.map((w) => log[w]));
  return Object.fromEntries(WAYS.map((w, i) => [w, s[i]])) as Record<Way, number>;
}

/** The guess made before the person answers. */
export function guess(q: Question, answers: Answered[], vectorsOf: OptionVectors = () => null, diary: Vector[] = [], reader: number[] | null = null): Guess {
  // Asked before: people mostly, but not always, say the same again.
  const before = answers.filter((a) => a.question.id === q.id).at(-1);
  const others = answers.filter((a) => a.question.id !== q.id);
  const by: Record<Way, number[]> = { kind: byKind(q, kindOf(others)), cases: byCases(q, others, vectorsOf), diary: byDiary(q, vectorsOf, diary), reader: reader ?? even(q.options.length) };
  const trust = trustIn(answers);
  let chances = q.options.map((_, i) => WAYS.reduce((s, w) => s + trust[w] * by[w][i], 0));
  if (before) chances = chances.map((c, i) => 0.25 * c + (i === before.choice ? 0.75 : 0));
  return { chances, by, trust };
}

export const bestOf = (g: Guess) => g.chances.indexOf(Math.max(...g.chances));

const DAY = 86_400_000;
/** A choice in the person's own words. They saw the guess before they chose, so it can teach but never prove anything. */
export const isOwn = (q: Question) => q.id.startsWith('own:');
const isRepeat = (answers: Answered[], i: number) => answers.slice(0, i).some((a) => a.question.id === answers[i].question.id);

/** The next thing worth asking: where it knows least, and now and then an old question again, to see how steady the person is. */
export function nextQuestion(all: Answered[], now = new Date(), bank: Question[] = QUESTIONS): Question {
  const answers = all.filter((a) => !isOwn(a.question));
  const latest = new Map(answers.map((a) => [a.question.id, a]));
  const old = [...latest.values()].filter((a) => now.getTime() - Date.parse(a.at) > 14 * DAY).sort((a, b) => a.at.localeCompare(b.at));
  const fresh = bank.filter((q) => !latest.has(q.id));
  if (old.length && (fresh.length === 0 || answers.length % 8 === 7)) return old[0].question;
  if (!fresh.length) return [...latest.values()].sort((a, b) => a.at.localeCompare(b.at))[0].question;
  const { unsure } = kindOf(answers);
  const last = answers.at(-1)?.question.side;
  const worth = (q: Question) => (q.side === undefined ? 0.8 : unsure[q.side]) - (q.side === last ? 0.5 : 0);
  // Equally useful questions are taken from different places in the bank.
  const order = (q: Question) => (bank.indexOf(q) * 37 + answers.length * 11) % bank.length;
  return [...fresh].sort((a, b) => worth(b) - worth(a) || order(a) - order(b))[0];
}

export interface Score { /** Guesses about questions it had not seen answered before. */ asked: number; right: number; /** Share right by blind luck. */ luck: number; /** Share of repeated questions the person answered the same way. */ steady: number | null; repeats: number; /** Whether the result is beyond what luck would explain. */ real: boolean }

/** The honest score: only sealed guesses, only new questions, over the last `span`. */
export function scoreOf(all: Answered[], span = 60): Score {
  const answers = all.filter((a) => !isOwn(a.question));
  const fresh = answers.filter((_, i) => !isRepeat(answers, i)).slice(-span);
  const right = fresh.filter((a) => bestOf(a.guess) === a.choice).length;
  const luck = fresh.length ? fresh.reduce((s, a) => s + 1 / a.question.options.length, 0) / fresh.length : 0;
  const again = answers.filter((_, i) => isRepeat(answers, i));
  const same = again.filter((a) => answers.filter((b) => b.question.id === a.question.id && b.at < a.at).at(-1)!.choice === a.choice).length;
  const sd = Math.sqrt((luck * (1 - luck)) / (fresh.length || 1));
  return { asked: fresh.length, right, luck, steady: again.length ? same / again.length : null, repeats: again.length, real: fresh.length >= 20 && right / fresh.length > luck + 1.65 * sd };
}

/** The past answers that say most about this question, for showing why. */
export function because(q: Question, answers: Answered[], vectorsOf: OptionVectors = () => null, limit = 2): Answered[] {
  const own = vectorsOf(q);
  return answers.filter((a) => a.question.id !== q.id).map((a) => {
    const theirs = own && vectorsOf(a.question);
    const near = theirs ? Math.max(...own!.flatMap((v) => theirs.map((u) => closeness(v, u)))) : 0;
    return { a, near: near + (a.question.side !== undefined && a.question.side === q.side ? 0.35 : 0) };
  }).filter((x) => x.near > 0.3).sort((x, y) => y.near - x.near).slice(0, limit).map((x) => x.a);
}

/** How strongly one past answer points to each option. */
function pullOf(own: Vector[], a: Answered, vectorsOf: OptionVectors): number[] {
  const theirs = vectorsOf(a.question);
  if (!theirs || theirs.length < 2) return own.map(() => 0);
  const others = theirs.filter((_, i) => i !== a.choice);
  return own.map((v) => {
    const toward = closeness(v, theirs[a.choice]);
    const away = others.reduce((s, o) => s + closeness(v, o), 0) / others.length;
    return Math.max(0, toward + away - 0.3) * (toward - away);
  });
}

/** The past answers that really point to one option over the others, strongest first. */
export function pointingTo(q: Question, option: number, answers: Answered[], vectorsOf: OptionVectors, limit = 2): Answered[] {
  const own = vectorsOf(q);
  if (!own) return [];
  return answers.filter((a) => a.question.id !== q.id)
    .map((a) => { const pull = pullOf(own, a, vectorsOf); return { a, for: pull[option] - Math.max(...pull.filter((_, i) => i !== option)) }; })
    .filter((x) => x.for > 0.02).sort((x, y) => y.for - x.for).slice(0, limit).map((x) => x.a);
}

/** Turns "Should I take the job in Berlin or stay in Leeds?" into a question with answers. Null when there is no choice in it. */
export function choiceIn(text: string): Question | null {
  const clean = text.trim().replace(/\?+$/, '').replace(/^(?:hey|so|well|ok(?:ay)?)[, ]+/i, '');
  const asked = clean.match(/^(?:.*?[.,:;]\s*)?(?:should|would|do|will|shall|could) i (?:rather |prefer (?:to )?|choose (?:to )?|want (?:to )?)?(.+)$/i);
  if (!asked) return null;
  const parts = asked[1].split(/,? or (?:should i |would i |do i |to )?/i).map((p) => p.trim()).filter((p) => p.length > 1);
  const options = parts.length >= 2 ? parts.slice(0, 4) : [parts[0], `not ${parts[0]}`];
  return { id: `own:${clean.toLowerCase()}`, ask: text.trim(), options: options.map((o) => o.replace(/^(?:either|rather) /i, '').replace(/\bmy\b/g, 'my')) };
}
