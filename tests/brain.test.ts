import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beliefsFrom, sayBelief, saidIn } from '../src/lib/brain/beliefs';
import { choiceIn, guess, kindOf, nextQuestion, pointingTo, scoreOf, type Answered } from '../src/lib/brain/guess';
import { QUESTIONS } from '../src/lib/brain/questions';
import { clarityOf, fadingRate, Recall, strength, surpriseOf, type Memory } from '../src/lib/brain/recall';
import { findChapters, findRoutines } from '../src/lib/brain/sleep';
import { daysAskedAbout, nameFinder, tiedToADay } from '../src/lib/brain/words';

const now = new Date(2026, 11, 26, 12);
const m = (id: string, date: string, text: string): Memory => ({ id, date, text, keptAt: `${date}T20:00:00Z` });

test('memories fade as people’s do: fast at first, then slowly', () => {
  const s = (d: number) => strength([d], 0.5);
  assert.ok(s(1) - s(10) > s(100) - s(109));
  assert.ok(s(1) > s(10) && s(10) > s(100));
});

test('coming back makes a memory stronger, and spread-out returns last longer than crammed ones', () => {
  assert.ok(strength([100, 5], 0.5) > strength([100], 0.5));
  assert.ok(strength([90, 60, 30], 0.5) > strength([90, 89, 88], 0.5));
});

test('a day that was felt strongly fades more slowly than an ordinary one', () => {
  assert.ok(fadingRate(0.9, 0.9) < fadingRate(0.1, 0.1));
  assert.equal(clarityOf(strength([400], fadingRate(0.1, 0.2))), 'faded');
  assert.equal(clarityOf(strength([400], fadingRate(1, 1))), 'clear');
});

test('a faded memory still answers when it is asked for', () => {
  const recall = new Recall([m('old', '1996-05-01', 'Grandfather let me steer the blue scooter.'), m('new', '2026-12-25', 'We had soup.')]);
  const [first] = recall.recall('scooter', { now });
  assert.equal(first.memory.id, 'old');
  assert.notEqual(first.clarity, 'vivid');
});

test('one memory leads to another from the same day', () => {
  const recall = new Recall([m('a', '2025-03-03', 'Iris was born, four kilos and furious.'), m('b', '2025-03-03', 'I repotted the basil.'), m('c', '2025-09-09', 'Long meeting about signs.')]);
  const back = recall.recall('Iris born', { now });
  assert.deepEqual(back.map((r) => r.memory.id), ['a', 'b']);
  assert.deepEqual(back[1].because, { kind: 'led', from: 'a' });
});

test('a question can go by way of another day', () => {
  assert.deepEqual(tiedToADay('What was I repotting on the day my sister had the baby?'), { asked: 'What was I repotting', day: 'my sister had the baby' });
  assert.equal(tiedToADay('What did I do in Lisbon?'), null);
});

test('the same ordinary day many times takes one place', () => {
  const recall = new Recall([...Array.from({ length: 9 }, (_, i) => m(`r${i}`, `2026-0${i + 1}-01`, 'Coffee with Bea.')), m('x', '2026-02-02', 'Coffee went all over the wedding dress.')]);
  assert.equal(recall.recall('coffee', { now, limit: 2 }).length, 2);
  assert.ok(recall.recall('coffee', { now, limit: 2 }).some((r) => r.memory.id === 'x'));
});

test('times in a question are understood', () => {
  assert.deepEqual(daysAskedAbout('What did I do in March 2025?', now), { from: '2025-03-01', to: '2025-03-31' });
  assert.deepEqual(daysAskedAbout('where was I last summer', now), { from: '2026-06-01', to: '2026-08-31' });
  assert.equal(daysAskedAbout('I may go home', now), null);
});

test('names are told from words that only start a sentence', () => {
  const namesIn = nameFinder(['Called Mum. Laundry on the line.', 'I saw Mum and Hanne.', 'Hanne burned the leeks.']);
  assert.deepEqual(namesIn('Called Mum.'), ['Mum']);
  assert.deepEqual(namesIn('Hanne burned the leeks.'), ['Hanne']);
  assert.deepEqual(namesIn('Laundry on the line.'), []);
});

test('surprise is high for a first and low for a repeat', () => {
  assert.equal(surpriseOf([1, 0], []), 1);
  assert.equal(surpriseOf([1, 0], [[1, 0]]), 0);
});

test('it reads what a person says about themselves, and only that', () => {
  assert.equal(saidIn(m('a', '2026-01-01', 'I never lend books, because they do not come home.'))[0].reason, 'they do not come home');
  assert.deepEqual(saidIn(m('b', '2026-01-01', 'Hanne loves running. Do I like running?')), []);
  assert.equal(saidIn(m('c', '2026-01-01', "I don't like running."))[0].way, -1);
});

test('a change of heart takes over and the older view is kept', () => {
  const life = [m('a', '2024-02-01', 'I love running.'), m('b', '2024-05-01', 'I really enjoy running in the cold.'), m('c', '2026-06-01', 'I hate running now.'), m('d', '2026-11-01', 'I can’t stand running any more.')];
  const [b] = beliefsFrom(life, now);
  assert.equal(sayBelief(b), 'You don’t like running');
  assert.equal(b.changedFrom?.memoryId, 'b');
  assert.equal(b.said.length, 4);
  assert.deepEqual(beliefsFrom(life, now, new Set([b.id])), []);
});

const pick = (choose: (side: number, i: number) => number, n: number): Answered[] => {
  const answers: Answered[] = [];
  for (let i = 0; i < n; i++) {
    const at = new Date(Date.UTC(2026, 0, 1 + i));
    const question = nextQuestion(answers, at);
    answers.push({ question, choice: choose(question.side!, i), at: at.toISOString(), guess: guess(question, answers) });
  }
  return answers;
};

test('it knows nothing at first and says so', () => {
  const g = guess(QUESTIONS[0], []);
  g.chances.forEach((c) => assert.ok(Math.abs(c - 0.5) < 1e-9));
  assert.equal(scoreOf([]).real, false);
});

test('it learns a steady person and the guess is made before the answer', () => {
  const answers = pick((side) => side % 2, 80);
  const s = scoreOf(answers);
  assert.ok(s.right / s.asked > 0.85, `${s.right} of ${s.asked}`);
  assert.equal(s.real, true);
  assert.ok(kindOf(answers).lean[0] > 1 && kindOf(answers).lean[1] < -1);
  answers[0].guess.chances.forEach((c) => assert.ok(Math.abs(c - 0.5) < 1e-9));
});

test('it does not claim to know someone who answers at random', () => {
  let claimed = 0;
  for (let p = 0; p < 40; p++) if (scoreOf(pick((_, i) => ((i * 7919 + p * 104729) ^ (i * 31 * (p + 3))) >> 3 & 1, 70)).real) claimed++;
  assert.ok(claimed <= 6, `claimed ${claimed} of 40`);
});

test('a question asked again counts for steadiness and never for the score', () => {
  const answers = pick(() => 0, 30);
  const s = scoreOf(answers);
  assert.ok(s.repeats > 0);
  assert.equal(s.steady, 1);
  assert.equal(s.asked + s.repeats, 30);
});

test('a choice of their own is explained only by past answers that point the same way', () => {
  const vec: Record<string, number[]> = { go: [1, 0, 0.6], stay: [0, 1, 0.6] };
  const vectorsOf = (q: { options: string[] }) => q.options.map((o) => vec[o]);
  const g = guess(QUESTIONS[0], []);
  const past: Answered[] = ['a', 'b', 'c'].map((id, i) => ({ question: { id, ask: id, options: ['go', 'stay'] }, choice: i === 0 ? 1 : 0, at: `2026-01-0${i + 1}`, guess: g }));
  const own = { id: 'own:x', ask: 'x', options: ['go', 'stay'] };
  assert.deepEqual(pointingTo(own, 0, past, vectorsOf).map((a) => a.question.id), ['b', 'c']);
  assert.deepEqual(pointingTo(own, 1, past, vectorsOf).map((a) => a.question.id), ['a']);
});

test('a choice in plain words becomes a question', () => {
  assert.deepEqual(choiceIn('Should I take the job in Berlin or stay in Leeds?')?.options, ['take the job in Berlin', 'stay in Leeds']);
  assert.deepEqual(choiceIn('Should I sell the car?')?.options, ['sell the car', 'not sell the car']);
  assert.equal(choiceIn('Where did I put the thimble?'), null);
});

test('a night finds the routine, that it stopped, and where life changed', () => {
  const vec = (a: number, b: number) => { const s = Math.hypot(a, b); return Float32Array.from([a / s, b / s]); };
  const life: Memory[] = [];
  const vectors = new Map<string, Float32Array>();
  for (let i = 0; i < 24; i++) {
    const d = new Date(Date.UTC(2025, 0, 2 + i * 7)).toISOString().slice(0, 10);
    life.push(m(`p${i}`, d, `Pottery class with Ana, number ${i}.`));
    vectors.set(`p${i}`, vec(1, 0.05));
  }
  for (let i = 0; i < 24; i++) {
    const d = new Date(Date.UTC(2025, 6, 3 + i * 9)).toISOString().slice(0, 10);
    life.push(m(`s${i}`, d, `Sailing out with Tom, trip ${i}.`));
    vectors.set(`s${i}`, vec(0.05, 1));
  }
  const pottery = findRoutines(life, vectors, now).find((r) => r.example.text.startsWith('Pottery'))!;
  assert.equal(pottery.weekday, 4);
  assert.equal(pottery.stopped, true);
  const chapters = findChapters(life, vectors);
  assert.deepEqual(chapters.map((c) => c.names[0]), ['Ana', 'Tom']);
  assert.equal(chapters[1].from.slice(0, 7), '2025-07');
});
