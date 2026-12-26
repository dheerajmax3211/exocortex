import { beliefsFrom, sayBelief } from '../../src/lib/brain/beliefs';
import { sleep } from '../../src/lib/brain/sleep';
import { makeLife, NOW } from './life';
import { vectorsFor } from './meaning-node';

async function main() {
  for (const seed of [1, 2]) {
    const { memories } = makeLife(seed);
    const vs = await vectorsFor(memories.map((m) => m.text));
    const t = performance.now();
    const night = sleep(memories, new Map(memories.map((m, i) => [m.id, vs[i]])), '2026-11-20', NOW);
    console.log(`\nLife ${seed}: ${memories.length} memories, one night took ${((performance.now() - t) / 1000).toFixed(1)} s`);
    console.log('Chapters:'); night.chapters.forEach((c) => console.log(`  ${c.from} to ${c.to}  ${c.names.join(', ')} | ${c.words.join(', ')} (${c.count})`));
    console.log('Routines:'); night.routines.slice(0, 12).forEach((r) => console.log(`  ${r.ids.length}x every ${r.everyDays} days, weekday ${r.weekday}, ${r.first} to ${r.last}${r.stopped ? ' STOPPED' : ''}: ${r.words.join(', ')} | ${r.example.text.slice(0, 60)}`));
    console.log('Links:'); night.links.forEach((l) => console.log(`  ${l.a.date} ${l.a.text}\n    ${l.b.date} ${l.b.text}`));
    if (seed === 1) { console.log('Beliefs:'); beliefsFrom(memories, NOW).forEach((b) => console.log(`  ${sayBelief(b)} (${b.sure.toFixed(2)}, ${b.said.length}, since ${b.since}${b.changedFrom ? `; before: "${b.changedFrom.quote}"` : ''})`)); }
  }
}
void main();
