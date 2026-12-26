import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { solveQuerySymbolically, type MemoryEntryRecord } from '../src/lib/neuro-symbolic';
import { answerFromMemories, selectMemories } from '../src/lib/memory-reader';
import { askLocalModel, listLocalModels } from '../src/lib/local-runtime/local-model';

const note = (id: string, event_date: string, raw_text: string): MemoryEntryRecord => ({ id, event_date, raw_text, status: 'committed' });

const DAYS = [
  note('1', '2026-10-02', 'Went to the beach with Aarav and ate masala dosa.'),
  note('2', '2026-10-09', 'Bought a red bicycle for my sister Meera at the Sunday market.'),
  note('3', '2026-11-14', 'Rained all evening. Amma told the story of the flooded well again.'),
];
const INTRO = note('4', '2026-11-20', 'My name is Dheeraj. I grew up in a small town by the river.');

const ask = (query: string, entries: MemoryEntryRecord[], extra: { userName?: string; speakAsMe?: boolean } = {}) =>
  solveQuerySymbolically({ query, entries, userName: 'Me', speakAsMe: false, ...extra });

const NAME_QUESTIONS = ['so whats my name?', "What's my name?", 'what’s my name', 'what is my name again?', 'do you know my name'];

test('a name written in a memory answers every way of asking for it, with that memory as the source', () => {
  for (const q of NAME_QUESTIONS) {
    const a = ask(q, [...DAYS, INTRO]);
    assert.equal(a.abstained, false, q);
    assert.match(a.answer, /Dheeraj/, q);
    assert.deepEqual(a.evidence.receipts.map((r) => r.sourceEntryId), ['4'], q);
  }
});

test('an account name is used when no memory states one', () => {
  assert.match(ask('whats my name', DAYS, { userName: 'Dheeraj' }).answer, /Your name is \*\*Dheeraj\*\*/);
  assert.match(ask('whats my name', DAYS, { userName: 'Dheeraj', speakAsMe: true }).answer, /My name is \*\*Dheeraj\*\*/);
});

test('an unknown name is asked for, and the placeholder "Me" is never given as a name', () => {
  for (const q of [...NAME_QUESTIONS, 'who am i?']) {
    const a = ask(q, DAYS);
    assert.equal(a.abstained, true, q);
    assert.equal(a.evidence.receipts.length, 0, q);
    assert.doesNotMatch(a.answer, /\bMe\b|memory graph|canonical|claims|brain/, q);
  }
});

test('"who am i?" answers with the person’s own words, never with statistics', () => {
  const a = ask('who am i?', [...DAYS, INTRO]);
  assert.equal(a.abstained, false);
  assert.match(a.answer, /Dheeraj/);
  assert.match(a.answer, /small town by the river/);
  assert.doesNotMatch(a.answer, /memory graph|canonical|claims/);
});

test('other uses of "call me" and "name" are not mistaken for the person’s name', () => {
  const entries = [note('5', '2026-11-21', 'Ravi said he would call me back. My name is not on the list yet.')];
  assert.equal(ask('whats my name?', entries).abstained, true);
  assert.doesNotMatch(ask('What is the name of my sister?', [...DAYS, INTRO]).answer, /Dheeraj/);
});

test('a question with no usable words is not answered with statistics', () => {
  const a = ask('and then?', DAYS);
  assert.equal(a.abstained, true);
  assert.doesNotMatch(a.answer, /memory graph|canonical|claims/);
});

test('"what is coming up?" says so plainly when nothing is', () => {
  const a = ask('What is coming up?', DAYS);
  assert.match(a.answer, /nothing coming up/i);
  assert.doesNotMatch(a.answer, /loop/);
});

test('asking for one person\u2019s birthday looks for it, instead of listing what is coming up', () => {
  const known = [...DAYS, note('9', '2020-03-01', 'Anika told me her birthday is 9 August.')];
  assert.match(ask('What is Anika’s birthday?', known).answer, /9 August/);
  assert.equal(ask('What is Anika’s birthday?', DAYS).abstained, true);
  assert.match(ask('Any birthdays coming up?', DAYS).answer, /nothing coming up/i);
});

test('small collections are read whole, large ones by relevance within the limit', () => {
  assert.deepEqual(selectMemories('who has a cycle?', DAYS).map((m) => m.id), ['1', '2', '3']);
  const many = Array.from({ length: 400 }, (_, i) => note(`n${i}`, '2025-01-01', `An ordinary day number ${i}. ${'Nothing much happened. '.repeat(6)}`));
  const chosen = selectMemories('Where did I buy the bicycle?', [...many, DAYS[1]], 4000);
  assert.ok(chosen.some((m) => m.id === '2'));
  assert.ok(chosen.reduce((n, m) => n + m.text.length, 0) <= 4000);
});

const reply = (value: unknown) => async () => JSON.stringify(value);

test('a model finds what word matching cannot, and its source is shown', async () => {
  const q = 'Who did I get the two-wheeler for?';
  const symbolic = ask(q, DAYS);
  assert.equal(symbolic.abstained, true);
  const a = await answerFromMemories({ question: q, entries: DAYS, symbolic, speakAsMe: false, complete: reply({ found: true, answer: 'Your sister Meera.', sources: [2] }) });
  assert.equal(a?.answer, 'Your sister Meera.');
  assert.deepEqual(a?.evidence.receipts.map((r) => r.sourceEntryId), ['2']);
});

test('a model answer without a real source, or with an invented number or date, is refused', async () => {
  const q = 'Who did I get the two-wheeler for?';
  const symbolic = ask(q, DAYS);
  for (const bad of [
    { found: true, answer: 'Your cousin.', sources: [] },
    { found: true, answer: 'Your cousin.', sources: [99] },
    { found: true, answer: 'Your sister Meera, for ₹9,500.', sources: [2] },
    { found: true, answer: 'Your sister Meera, on 2026-12-25.', sources: [2] },
    { found: false, answer: 'Not in here.', sources: [] },
  ]) {
    const a = await answerFromMemories({ question: q, entries: DAYS, symbolic, speakAsMe: false, complete: reply(bad) });
    assert.equal(a?.abstained, true, JSON.stringify(bad));
    assert.equal(a?.evidence.receipts.length, 0);
  }
  assert.equal(await answerFromMemories({ question: q, entries: DAYS, symbolic, speakAsMe: false, complete: async () => 'not json' }), null);
});

test('the local model client talks to Ollama and never offers a model that runs in the cloud', async () => {
  let sent: any = null;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/api/tags') {
        res.end(JSON.stringify({ models: [{ name: 'gemma4:12b' }, { name: 'gemma4:31b-cloud' }, { name: 'mine:latest', remote_host: 'https://ollama.com' }, { name: 'nomic-embed-text:latest' }] }));
      } else {
        sent = JSON.parse(body);
        res.end(JSON.stringify({ message: { role: 'assistant', content: '{"found":false}' } }));
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    assert.deepEqual(await listLocalModels(base), ['gemma4:12b']);
    assert.equal(await askLocalModel('gemma4:12b', [{ role: 'user', content: 'hi' }], base), '{"found":false}');
    assert.equal(sent.stream, false);
    assert.equal(sent.format.type, 'object');
    assert.ok(sent.options.num_ctx >= 8192);
  } finally {
    server.close();
  }
  assert.equal(await listLocalModels(base), null, 'null means Ollama is not running');
});
