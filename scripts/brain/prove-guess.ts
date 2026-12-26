/**
 * Invented people answer the questions and the brain tries to guess first.
 * Each person has leanings, their own oddities on every question, and a little daily mood.
 */
import { bestOf, guess, nextQuestion, scoreOf, type Answered } from '../../src/lib/brain/guess';
import { QUESTIONS, SIDES } from '../../src/lib/brain/questions';
import { closeness } from '../../src/lib/brain/recall';
import { dice } from './life';
import { vectorsFor } from './meaning-node';

async function main() {
  const flat = QUESTIONS.flatMap((q) => q.options.map((o) => `${q.ask} ${o}`));
  const v = await vectorsFor(flat);
  const at = new Map(QUESTIONS.map((q, i) => [q.id, [v[i * 2], v[i * 2 + 1]]]));
  const vectorsOf = (q: { id: string }) => at.get(q.id) ?? null;
  void closeness;
  for (const [name, leaning, oddity] of [['clear characters', 1.6, 0.8], ['ordinary people', 1, 1], ['hard to read', 0.5, 1.4], ['no character at all', 0, 1.5]] as const) {
    const early: number[] = []; const late: number[] = []; const steady: number[] = []; const best: number[] = [];
    for (let person = 0; person < 40; person++) {
      const d = dice(1000 + person);
      const lean = SIDES.map(() => d.normal() * leaning);
      const odd = new Map(QUESTIONS.map((q) => [q.id, d.normal() * oddity]));
      const answers: Answered[] = [];
      for (let n = 0; n < 110; n++) {
        const now = new Date(Date.UTC(2026, 0, 1 + n));
        const q = nextQuestion(answers, now);
        const g = guess(q, answers, vectorsOf);
        const pull = lean[q.side!] + odd.get(q.id)!;
        const choice = d.next() < 1 / (1 + Math.exp(-2 * pull)) ? 0 : 1;
        answers.push({ question: q, choice, at: now.toISOString(), guess: g });
        best.push(Math.max(1 / (1 + Math.exp(-2 * pull)), 1 - 1 / (1 + Math.exp(-2 * pull))));
      }
      const fresh = answers.filter((a, i) => !answers.slice(0, i).some((b) => b.question.id === a.question.id));
      const share = (l: Answered[]) => l.filter((a) => bestOf(a.guess) === a.choice).length / l.length;
      early.push(share(fresh.slice(0, 15))); late.push(share(fresh.slice(-45)));
      const s = scoreOf(answers); if (s.steady !== null) steady.push(s.steady);
    }
    const mean = (l: number[]) => `${Math.round((l.reduce((a, b) => a + b, 0) / l.length) * 100)}%`;
    console.log(`${name.padEnd(22)} first 15 guesses ${mean(early)}  last 45 ${mean(late)}  people agree with themselves ${mean(steady)}`);
  }
}
void main();
