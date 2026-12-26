import { Recall, closeness } from '../../src/lib/brain/recall';
import { makeLife, NOW, type Asked } from './life';
import { tiedToADay } from '../../src/lib/brain/words';
import { vectorsFor } from './meaning-node';

/** How the app ranked memories before: shared five-letter word starts, then the newest. */
const COMMON = new Set('a an and are about as at be been but by can could did do does for from had has have how i in is it know me mine my of on or our remember she so tell than that the their them then there they this to us was we were what when where which who whom whose why will with would you your'.split(' '));
const starts = (text: string) => new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !COMMON.has(w)).map((w) => w.slice(0, 5)));

async function main() {
  const half = process.argv[2] ?? 'tune';
  const { memories, questions } = makeLife(half === 'hidden' ? 2 : 1);
  const vs = await vectorsFor(memories.map((m) => m.text));
  const vectors = new Map(memories.map((m, i) => [m.id, vs[i]]));
  const mine = questions.filter((_, i) => (i % 2 === 0) === (half === 'tune'));
  const qv = await vectorsFor(mine.map((q) => q.ask));
  const recall = new Recall(memories, vectors);
  const tied = mine.map((q) => tiedToADay(q.ask));
  const tv = await vectorsFor(tied.flatMap((t) => (t ? [t.asked, t.day] : ['-', '-'])));
  const ask = (q: Asked, i: number, spread = true) => {
    const t = tied[i];
    return recall.recall(t?.asked ?? q.ask, { vector: t ? tv[i * 2] : qv[i], day: t && { cue: t.day, vector: tv[i * 2 + 1] }, limit: 40, now: NOW, spread });
  };

  const ways: Record<string, (q: Asked, i: number) => string[]> = {
    'letters only (the app before)': (q) => {
      const asked = starts(q.ask);
      return memories.map((m) => ({ m, s: [...starts(m.text)].filter((w) => asked.has(w)).length })).sort((a, b) => b.s - a.s || b.m.date.localeCompare(a.m.date)).slice(0, 40).map((x) => x.m.id);
    },
    'meaning only': (_, i) => memories.map((m) => ({ id: m.id, s: closeness(qv[i], vectors.get(m.id)!) })).sort((a, b) => b.s - a.s).slice(0, 40).map((x) => x.id),
    'without one leading to another': (q, i) => ask(q, i, false).map((r) => r.memory.id),
    'the brain': (q, i) => ask(q, i).map((r) => r.memory.id),
  };
  console.log(`${memories.length} memories, ${mine.length} questions (${half})`);
  const kinds = ['once', 'same day', 'now', 'then'] as const;
  for (const [name, way] of Object.entries(ways)) {
    const t = performance.now();
    const got = mine.map((q, i) => way(q, i).indexOf(q.answer));
    const ms = (performance.now() - t) / mine.length;
    const share = (f: (r: number) => boolean, k?: string) => { const l = got.filter((_, i) => !k || mine[i].kind === k); return `${l.filter(f).length}/${l.length}`; };
    const first = (r: number) => r === 0;
    const five = (r: number) => r >= 0 && r < 5;
    console.log(`${name.padEnd(32)} first ${share(first)}  in five ${share(five)}  in forty ${share((r) => r >= 0)}  | ${kinds.map((k) => `${k} ${share(five, k)}`).join('  ')}  ${ms.toFixed(0)} ms`);
    if (process.argv[3] === 'misses' && name === 'the brain') mine.forEach((q, i) => { if (!five(got[i])) console.log(`   missed (${q.kind}): ${q.ask}\n      ${ask(q, i).slice(0, 3).map((r) => r.memory.text.slice(0, 60)).join(' | ')}`); });
  }
}

void main();
