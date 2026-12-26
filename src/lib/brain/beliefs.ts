import type { Memory } from './recall';
import { sentencesOf, stems } from './words';

export type BeliefKind = 'like' | 'value' | 'always' | 'fear' | 'want' | 'choice';
/** One thing the person said about themselves, in one memory. */
export interface Said { kind: BeliefKind; about: string; /** 1 for, -1 against. */ way: 1 | -1; quote: string; reason?: string; memoryId: string; date: string }
/** What the person seems to hold now, with everything it rests on. */
export interface Belief { id: string; kind: BeliefKind; about: string; way: 1 | -1; /** From 0 to 1. */ sure: number; said: Said[]; since: string; /** When they last felt the other way about it. */ changedFrom?: Said }

const MILD = '(?:really |truly |just |still |honestly |actually |absolutely |always |secretly |do |quite |also )*';
const RULES: Array<[RegExp, BeliefKind, 1 | -1]> = [
  [new RegExp(`\\bi(?:'m| am)? ${MILD}(?:no longer|don't|do not|didn't|did not|never) ${MILD}(?:like|liked|love|loved|enjoy|enjoyed) (.+)`, 'i'), 'like', -1],
  [new RegExp(`\\bi ${MILD}(?:hate|hated|dislike|disliked|dread|dreaded|can't stand|cannot stand|couldn't stand|can't bear|resent) (.+)`, 'i'), 'like', -1],
  [new RegExp(`\\b(?:i(?:'m| am) (?:so |really )?(?:tired|sick|fed up) (?:of|with)|i(?:'ve| have) (?:gone off|had enough of)) (.+)`, 'i'), 'like', -1],
  [new RegExp(`\\bi ${MILD}(?:love|loved|like|liked|enjoy|enjoyed|adore|adored|prefer|preferred) (.+)`, 'i'), 'like', 1],
  [/^(.{3,60}?) (?:is|are) (?:still )?my favou?rite\b/i, 'like', 1],
  [/\bmy favou?rite [\w ]{2,30} (?:is|are) (.+)/i, 'like', 1],
  [/^(.{3,70}?) (?:matters?|means?) (?:so much |a lot |more |the world |everything |most )?to me\b/i, 'value', 1],
  [/\bi (?:really |truly |still |firmly )?(?:believe|value|care about) (?:that |in )?(.+)/i, 'value', 1],
  [/\bi(?:'ve| have) (?:learned|learnt|realised|realized) (?:that )?(.+)/i, 'value', 1],
  [/\bi (?:never|refuse to|won't ever) (.+)/i, 'always', -1],
  [/\bi (?:always|make a point of|make sure to) (.+)/i, 'always', 1],
  [/\bi(?:'m| am) (?:so |really |still )?(?:afraid of|scared of|terrified of|worried about|anxious about) (.+)/i, 'fear', 1],
  [/\bi (?:really |still )?(?:want to|hope to|dream of|would love to|plan to) (.+)/i, 'want', 1],
  [/\bi(?:'ve| have)? (?:decided|chose|chosen|picked|opted) (?:to |for )?(.+)/i, 'choice', 1],
];
const REASON = /\b(?:because|since|as it|so that)\b\s+(.+)/i;

const cut = (text: string) => text
  .replace(/\s*(?:,|;|:|—|\(|\bbecause\b|\bbut\b|\bsince\b|\bso that\b|\balthough\b|\bthough\b|\beven\b(?= (?:if|when|though))|\bwhen\b|\bexcept\b|\band (?=(?:i|it|he|she|we|they|that)\b)).*$/i, '')
  .replace(/\s+(?:so much|a lot|at all|any ?more|very much|more than ever|again|now|today|these days|lately)\b.*$/i, '')
  .replace(/[.!?"”]+$/, '').trim();

/** What a memory says about the person who wrote it, in their own words. */
export function saidIn(memory: Memory): Said[] {
  const found: Said[] = [];
  for (const raw of sentencesOf(memory.text.replace(/’/g, "'"))) {
    if (raw.length > 320 || raw.endsWith('?')) continue;
    for (const [rule, kind, way] of RULES) {
      const hit = raw.match(rule);
      if (!hit) continue;
      const about = cut(hit[1]);
      if (about.length < 3 || about.length > 90 || stems(about).length === 0) break;
      found.push({ kind, about, way, quote: raw, reason: raw.match(REASON)?.[1].replace(/[.!?]+$/, ''), memoryId: memory.id, date: memory.date.slice(0, 10) });
      break;
    }
  }
  return found;
}

const DAY = 86_400_000;
function alike(a: Set<string>, b: Set<string>): boolean {
  const shared = [...a].filter((w) => b.has(w)).length;
  return shared / Math.min(a.size, b.size) >= 0.99 ? shared / Math.max(a.size, b.size) >= 0.3 : shared / (a.size + b.size - shared) >= 0.5;
}

/**
 * Gathers what was said about the same thing. Newer words weigh more, so a change of heart
 * takes over in time, and the older view is kept as how it used to be.
 * `wrong` holds the ids of beliefs the person has rejected.
 */
export function beliefsFrom(memories: Memory[], now = new Date(), wrong: Set<string> = new Set()): Belief[] {
  const groups: Array<{ kind: BeliefKind; words: Set<string>; said: Said[] }> = [];
  for (const m of [...memories].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const s of saidIn(m)) {
      const words = new Set(stems(s.about));
      const group = groups.find((g) => g.kind === s.kind && alike(g.words, words));
      if (group) group.said.push(s);
      else groups.push({ kind: s.kind, words, said: [s] });
    }
  }
  return groups.flatMap(({ kind, words, said }) => {
    // Half as much weight for every year that has passed, and the latest word counts double.
    const weigh = (s: Said, i: number) => 0.5 ** Math.max(0, (now.getTime() - Date.parse(s.date)) / DAY / 365) * (i === said.length - 1 ? 2 : 1);
    const total = said.reduce((sum, s, i) => sum + s.way * weigh(s, i), 0);
    const way = total >= 0 ? 1 : -1;
    const id = `${kind}:${[...words].sort().join('-')}`;
    if (wrong.has(id)) return [];
    const same = said.filter((s) => s.way === way);
    const other = said.filter((s) => s.way !== way);
    const changed = other.at(-1);
    const latest = same.at(-1)!;
    return [{
      id, kind, about: latest.about, way, said,
      sure: 1 - Math.exp(-0.9 * Math.abs(total)),
      since: (changed ? same.find((s) => s.date >= changed.date) ?? latest : same[0]).date,
      ...(changed && { changedFrom: changed }),
    } satisfies Belief];
  }).sort((a, b) => b.sure - a.sure || b.said.length - a.said.length);
}

/** A belief as a plain sentence to the person. */
export function sayBelief(b: Belief): string {
  const you = b.about.replace(/\bmyself\b/gi, 'yourself').replace(/\bmy\b/gi, 'your').replace(/\bme\b/gi, 'you').replace(/\bI'm\b/g, "you're").replace(/\bI am\b/g, 'you are').replace(/\bI\b/g, 'you');
  switch (b.kind) {
    case 'like': return b.way > 0 ? `You like ${you}` : `You don’t like ${you}`;
    case 'value': return b.way > 0 ? `You hold that ${you}`.replace(/^You hold that (?=[\p{L}-]+(?: [\p{L}-]+)?$)/u, 'You care about ') : `You no longer hold that ${you}`;
    case 'always': return b.way > 0 ? `You always ${you}` : `You never ${you}`;
    case 'fear': return `You worry about ${you}`;
    case 'want': return `You want to ${you}`;
    case 'choice': return `You chose ${/^\w+ing\b|^(?:the|a|an|not|your)\b/i.test(you) ? '' : 'to '}${you}`;
  }
}
