import { closeness, type Memory, type Vector } from './recall';
import { nameFinder, stems } from './words';

/** Something done again and again, remembered as one thing rather than as each time. */
export interface Routine { id: string; example: Memory; ids: string[]; words: string[]; weekday: number | null; everyDays: number; first: string; last: string; /** Not seen for much longer than usual. */ stopped: boolean }
/** A stretch of life with its own people, places and concerns. */
export interface Chapter { from: string; to: string; names: string[]; words: string[]; count: number; opening: Memory }
/** Two memories far apart in time that turn out to be about the same thing. */
export interface Link { a: Memory; b: Memory; strength: number }
export interface Night { routines: Routine[]; chapters: Chapter[]; links: Link[] }

const DAY = 86_400_000;
const at = (iso: string) => Date.parse(`${iso.slice(0, 10)}T12:00:00Z`);
const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

function average(vectors: Vector[]): Float32Array {
  const out = new Float32Array(vectors[0].length);
  for (const v of vectors) for (let i = 0; i < out.length; i++) out[i] += v[i];
  const size = Math.hypot(...out) || 1;
  return out.map((x) => x / size);
}

/** The words that set some memories apart from all the others. */
function tellingWords(some: Memory[], share: Map<string, number>, total: number, limit: number): string[] {
  const here = new Map<string, { n: number; as: Map<string, number> }>();
  for (const m of some) {
    const seen = new Set<string>();
    for (const word of m.text.toLowerCase().match(/\p{L}{4,}/gu) ?? []) {
      const s = stems(word)[0];
      if (!s || seen.has(s)) continue;
      seen.add(s);
      const h = here.get(s) ?? { n: 0, as: new Map() };
      h.n++;
      h.as.set(word, (h.as.get(word) ?? 0) + 1);
      here.set(s, h);
    }
  }
  return [...here]
    .filter(([, h]) => h.n >= Math.max(2, some.length * 0.04))
    .map(([s, h]) => ({ word: [...h.as].sort((a, b) => b[1] - a[1])[0][0], score: (h.n / some.length) * Math.log((h.n / some.length) / ((share.get(s) ?? h.n) / total)) }))
    .filter((w) => w.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((w) => w.word);
}

export function findRoutines(memories: Memory[], vectors: Map<string, Vector>, now = new Date()): Routine[] {
  const share = new Map<string, number>();
  for (const m of memories) for (const s of new Set(stems(m.text))) share.set(s, (share.get(s) ?? 0) + 1);
  const groups: Array<{ centre: Float32Array; members: Memory[]; vectors: Vector[] }> = [];
  for (const m of memories) {
    const v = vectors.get(m.id);
    if (!v) continue;
    let best: (typeof groups)[number] | null = null;
    let near = 0.58;
    for (const g of groups) { const c = closeness(g.centre, v); if (c > near) { near = c; best = g; } }
    if (!best) { groups.push({ centre: Float32Array.from(v), members: [m], vectors: [v] }); continue; }
    best.members.push(m);
    best.vectors.push(v);
    // The first times shape what the routine is; after that it barely moves.
    if (best.vectors.length <= 12) best.centre = average(best.vectors);
  }
  return groups.filter((g) => new Set(g.members.map((m) => m.date)).size >= 5).map((g) => {
    const days = [...new Set(g.members.map((m) => m.date.slice(0, 10)))].sort();
    const gaps = days.slice(1).map((d, i) => (at(d) - at(days[i])) / DAY);
    const week = new Array<number>(7).fill(0);
    for (const d of days) week[new Date(at(d)).getUTCDay()]++;
    const top = Math.max(...week);
    // A weekday is named only when chance would almost never pile that many on it.
    const lucky = days.length / 7;
    const weekday = top >= days.length * 0.5 && top > lucky + 3 * Math.sqrt(lucky * (6 / 7)) ? week.indexOf(top) : null;
    const every = median(gaps);
    const example = g.members.map((m, i) => [closeness(g.centre, g.vectors[i]), m] as const).sort((a, b) => b[0] - a[0])[0][1];
    return {
      id: `routine:${g.members[0].id}`, example, ids: g.members.map((m) => m.id), words: tellingWords(g.members, share, memories.length, 3), weekday,
      everyDays: every, first: days[0], last: days.at(-1)!, stopped: (now.getTime() - at(days.at(-1)!)) / DAY > Math.max(30, every * 5),
    };
  }).sort((a, b) => b.ids.length - a.ids.length);
}

/**
 * Splits a life where its people, places and concerns change, by the cuts that leave each
 * stretch most like itself. A new chapter has to earn its place.
 */
export function findChapters(memories: Memory[], vectors: Map<string, Vector>): Chapter[] {
  const months = new Map<string, Memory[]>();
  for (const m of memories) months.set(m.date.slice(0, 7), [...(months.get(m.date.slice(0, 7)) ?? []), m]);
  const keys = [...months.keys()].sort();
  if (keys.length < 2) return [];

  const namesIn = nameFinder(memories.map((m) => m.text));
  const nameShare = new Map<string, number>();
  const wordShare = new Map<string, number>();
  for (const m of memories) {
    for (const n of new Set(namesIn(m.text))) nameShare.set(n, (nameShare.get(n) ?? 0) + 1);
    for (const s of new Set(stems(m.text))) wordShare.set(s, (wordShare.get(s) ?? 0) + 1);
  }
  const names = [...nameShare].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([n]) => n);

  const profile = keys.map((key) => {
    const list = months.get(key)!;
    const counts = names.map((n) => list.filter((m) => m.text.includes(n)).length / list.length);
    const size = Math.hypot(...counts) || 1;
    const vs = list.map((m) => vectors.get(m.id)).filter((v): v is Vector => Boolean(v));
    return [...counts.map((c) => c / size), ...(vs.length ? Array.from(average(vs), (x) => x * 0.8) : [])];
  });
  const wide = Math.max(...profile.map((p) => p.length));
  for (const p of profile) while (p.length < wide) p.push(0);

  const n = keys.length;
  const sums = [new Float64Array(wide)];
  const squares = [0];
  profile.forEach((p, i) => {
    const s = Float64Array.from(sums[i]);
    let q = squares[i];
    p.forEach((x, d) => { s[d] += x; q += x * x; });
    sums.push(s);
    squares.push(q);
  });
  const spread = (i: number, j: number) => {
    let mean = 0;
    for (let d = 0; d < wide; d++) mean += (sums[j][d] - sums[i][d]) ** 2;
    return squares[j] - squares[i] - mean / (j - i);
  };
  const price = Math.max(0.45, (spread(0, n) / n) * 1.6);
  const cost = [0];
  const cutAt = [0];
  for (let j = 1; j <= n; j++) {
    let best = Infinity;
    for (let i = 0; i < j; i++) {
      if (j - i < 2 && !(i === 0 && j === 1) && j !== n) continue;
      const c = cost[i] + spread(i, j) + price;
      if (c < best) { best = c; cutAt[j] = i; }
    }
    cost[j] = best;
  }
  const cuts: Array<[number, number]> = [];
  for (let j = n; j > 0; j = cutAt[j]) cuts.unshift([cutAt[j], j]);

  return cuts.map(([i, j]) => {
    const inside = keys.slice(i, j).flatMap((k) => months.get(k)!).sort((a, b) => a.date.localeCompare(b.date));
    const telling = names
      .map((name) => { const here = inside.filter((m) => m.text.includes(name)).length; return { name, here, score: (here / inside.length) * Math.log(((here || 0.01) / inside.length) / (nameShare.get(name)! / memories.length)) }; })
      .filter((x) => x.here >= 2 && (cuts.length === 1 || x.score > 0))
      .sort((a, b) => b.score - a.score || b.here - a.here).slice(0, 3).map((x) => x.name);
    const known = new Set(names.flatMap((x) => x.toLowerCase().split(' ')));
    return { from: inside[0].date.slice(0, 10), to: inside.at(-1)!.date.slice(0, 10), names: telling, words: tellingWords(inside, wordShare, memories.length, 8).filter((w) => !known.has(w)).slice(0, 3), count: inside.length, opening: inside[0] };
  });
}

/** Replays recent days against the whole past and keeps the few surprising matches. */
export function findLinks(memories: Memory[], vectors: Map<string, Vector>, recent: Memory[], known: Set<string>, limit = 3): Link[] {
  const namesIn = nameFinder(memories.map((m) => m.text));
  const found: Link[] = [];
  for (const b of recent) {
    const v = vectors.get(b.id);
    if (!v) continue;
    for (const a of memories) {
      const u = vectors.get(a.id);
      if (!u || at(b.date) - at(a.date) < 60 * DAY || known.has(a.id)) continue;
      const strength = closeness(u, v);
      // Nearly the same words is a repeat, and the same person is no surprise.
      if (strength > 0.55 && strength < 0.86 && !namesIn(a.text).some((n) => b.text.includes(n))) found.push({ a, b, strength });
    }
  }
  const used = new Set<string>();
  return found.sort((x, y) => y.strength - x.strength).filter((l) => {
    if (used.has(l.a.id) || used.has(l.b.id)) return false;
    used.add(l.a.id).add(l.b.id);
    return true;
  }).slice(0, limit);
}

/** One night's work over everything kept so far. */
export function sleep(memories: Memory[], vectors: Map<string, Vector>, lastSlept: string | null, now = new Date()): Night {
  const sorted = [...memories].sort((a, b) => a.date.localeCompare(b.date));
  const routines = findRoutines(sorted, vectors, now);
  const fresh = sorted.filter((m) => !lastSlept || (m.keptAt ?? m.date) > lastSlept).slice(-60);
  return { routines, chapters: findChapters(sorted, vectors), links: findLinks(sorted, vectors, fresh, new Set(routines.flatMap((r) => r.ids))) };
}
