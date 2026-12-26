/** How long the brain takes when a life grows, at three, ten and thirty years. */
import { Recall, type Memory, type Vector } from '../../src/lib/brain/recall';
import { sleep } from '../../src/lib/brain/sleep';
import { dice, makeLife, NOW } from './life';
import { vectorsFor } from './meaning-node';

async function main() {
  const { memories, questions } = makeLife(1);
  const vs = await vectorsFor(memories.map((m) => m.text));
  const qv = await vectorsFor(questions.slice(0, 20).map((q) => q.ask));
  const d = dice(7);
  for (const years of [3, 10, 30]) {
    const many: Memory[] = [];
    const vectors = new Map<string, Vector>();
    for (let i = 0; i < years / 3; i++) memories.forEach((m, j) => {
      const id = `${m.id}-${i}`;
      many.push({ ...m, id, date: `${Number(m.date.slice(0, 4)) - i * 3}${m.date.slice(4)}`.replace('02-29', '02-28') });
      const v = Float32Array.from(vs[j], (x) => x + d.normal() * 0.02);
      const size = Math.hypot(...v);
      vectors.set(id, v.map((x) => x / size));
    });
    const time = (work: () => void) => { const t = performance.now(); work(); return `${Math.round(performance.now() - t)} ms`; };
    let recall!: Recall;
    const open = time(() => { recall = new Recall(many, vectors); });
    const ask = time(() => questions.slice(0, 20).forEach((q, i) => recall.recall(q.ask, { vector: qv[i], now: NOW })));
    console.log(`${years} years, ${many.length} memories: open ${open}, 20 questions ${ask}, a night ${time(() => sleep(many, vectors, '2026-12-01', NOW))}`);
  }
}
void main();
