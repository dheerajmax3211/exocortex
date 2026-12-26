import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryTooLong, readWithFirst, type Reader } from '../src/lib/readers';
import { solveQuerySymbolically, type MemoryEntryRecord } from '../src/lib/neuro-symbolic';
import { answerCloudRead, type CloudReadDeps } from '../src/lib/server/cloud-read';
import { restoreIfEmpty, type PhoneFile } from '../src/lib/native/phone-copy';

const entries: MemoryEntryRecord[] = Array.from({ length: 60 }, (_, i) => ({
  id: `e${i}`, event_date: `2020-01-${String((i % 28) + 1).padStart(2, '0')}`, raw_text: `Day ${i}. ${'We walked by the river and talked for a long time. '.repeat(4)}`, status: 'committed',
}));
entries.push({ id: 'bike', event_date: '2019-05-03', raw_text: 'I bought a red bicycle for my sister Meera.', status: 'committed' });
const question = 'Who did I buy the bicycle for?';
const symbolic = solveQuerySymbolically({ query: question, entries, userName: 'Me', speakAsMe: false });
const args = { question, entries, symbolic, speakAsMe: false };
const good = (user: string) => JSON.stringify({ found: true, answer: 'You bought it for Meera.', sources: [Number(/\[(\d+)\][^\n]*bicycle/.exec(user)?.[1])] });

const reader = (id: Reader['id'], limits: number[], read: (user: string) => string, seen: string[]): Reader => ({
  id, limits, read: async (messages) => { seen.push(id); return read(messages.at(-1)!.content); },
});

test('the first AI that can answer is used, and the ones after it never see the memories', async () => {
  const seen: string[] = [];
  const r = await readWithFirst([reader('phone', [6000], good, seen), reader('cloud', [14000], good, seen)], args);
  assert.equal(r?.by, 'phone');
  assert.match(r!.answer.answer, /Meera/);
  assert.deepEqual(seen, ['phone']);
});

test('a small model that is given too much is asked again with less, and still gets the right memory', async () => {
  const sizes: number[] = [];
  const small: Reader = { id: 'phone', limits: [6000, 1500], read: async (m) => {
    const user = m.at(-1)!.content; sizes.push(user.length);
    if (user.length > 3000) throw new MemoryTooLong();
    return good(user);
  } };
  assert.match((await readWithFirst([small], args))!.answer.answer, /Meera/);
  assert.equal(sizes.length, 2);
  assert.ok(sizes[1] < sizes[0]);
});

test('when an AI breaks the next one is tried, and when all break the caller is told', async () => {
  const seen: string[] = [];
  const broken = reader('phone', [6000], () => { throw new Error('off'); }, seen);
  assert.equal((await readWithFirst([broken, reader('cloud', [14000], good, seen)], args))?.by, 'cloud');
  assert.equal(await readWithFirst([broken], args), null);
});

test('an AI that never answers is given up on, and the next one is tried', async () => {
  const stuck: Reader = { id: 'phone', limits: [6000, 2000], waitMs: 20, read: () => new Promise(() => {}) };
  const late = new Promise<'still waiting'>((resolve) => { setTimeout(resolve, 1500, 'still waiting'); });
  const result = await Promise.race([readWithFirst([stuck, reader('cloud', [14000], good, [])], args), late]);
  assert.equal(result === 'still waiting' ? result : result?.by, 'cloud');
});

const body = { consent: true, question, speakAsMe: false, history: [], memories: [{ n: 1, date: '2019-05-03', text: 'I bought a red bicycle for my sister Meera.' }] };
const cloud = (over: Partial<CloudReadDeps> = {}) => {
  const sent: string[] = [];
  const deps: CloudReadDeps = { userId: 'u1', paid: async () => true, limited: () => false, complete: async (system, user) => { sent.push(system + user); return good(user); }, ...over };
  return { deps, sent };
};

test('cloud AI refuses anyone signed out, not paying, or who has not agreed, and sends nothing on', async () => {
  for (const [over, input, status] of [
    [{ userId: null }, body, 401],
    [{ paid: async () => false }, body, 402],
    [{}, { ...body, consent: false }, 403],
    [{}, { ...body, consent: 'true' }, 403],
    [{}, null, 403],
    [{ limited: () => true }, body, 429],
  ] as const) {
    const { deps, sent } = cloud(over);
    assert.equal((await answerCloudRead(input, deps)).status, status);
    assert.deepEqual(sent, []);
  }
});

test('cloud AI cannot be used as a free general chatbot: the server writes the instructions and caps the size', async () => {
  const { deps, sent } = cloud();
  assert.equal((await answerCloudRead(body, deps)).status, 200);
  assert.match(sent[0], /using only those memories/);
  for (const bad of [{ ...body, memories: [] }, { ...body, question: '' }, { ...body, question: 'x'.repeat(2001) }, { ...body, memories: [{ n: 1, date: '2020-01-01', text: 'x'.repeat(20_000) }] }]) {
    assert.equal((await answerCloudRead(bad, deps)).status, 400);
  }
  assert.equal(sent.length, 1);
});

test('a phone that lost its storage gets its memories back, and a full one is left alone', async () => {
  const file: PhoneFile = { read: async () => JSON.stringify({ schemaVersion: 1, entries: [entries[0]], entities: [], edges: [], facts: [] }), write: async () => {}, remove: async () => {} };
  let restored = 0;
  const store = (count: number) => ({ listEntries: async () => entries.slice(0, count), importPortableSnapshot: async (s: { entries: unknown[] }) => { restored += s.entries.length; } });
  assert.equal(await restoreIfEmpty(store(0), file), true);
  assert.equal(restored, 1);
  assert.equal(await restoreIfEmpty(store(3), file), false);
  assert.equal(await restoreIfEmpty(store(0), { ...file, read: async () => null }), false);
  assert.equal(restored, 1);
});
