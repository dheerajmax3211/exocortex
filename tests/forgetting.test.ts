import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { swapWords, tracesOf } from '../src/lib/storage/forget';
import { safeNext } from '../src/lib/safe-next';
import { config } from '../src/middleware';
import { withDb } from '../src/lib/server/one-memory';
import { nextQuestion, scoreOf, trustIn, type Answered } from '../src/lib/brain/guess';
import { timelinePage } from '../src/lib/timeline-page';

const entry = (id: string, raw_text: string) => ({ id, raw_text, event_date: '2025-01-01', status: 'committed' });

test('removing a memory takes its facts, its people and their links with it', () => {
  const t = tracesOf('a', {
    entries: [entry('a', 'Met Ivo at the lake.'), entry('b', 'Ada called.')],
    entities: [
      { id: 'me', name: 'Me', type: 'person', summary: 'Met Ivo at the lake.', props: { is_user: true } },
      { id: 'ivo', name: 'Ivo', type: 'person', summary: 'Met Ivo at the lake.' },
      { id: 'ada', name: 'Ada', type: 'person', summary: 'Ada called.' },
    ],
    edges: [{ id: 'e1', src: 'me', dst: 'ivo', relation: 'connected_with' }, { id: 'e2', src: 'me', dst: 'ada', relation: 'connected_with' }],
    facts: [{ id: 'f1', entity_id: 'ivo', key: 'met', value: 'lake', entry_id: 'a' }, { id: 'f2', entity_id: 'ada', key: 'called', value: 'yes', entry_id: 'b' }],
  });
  assert.deepEqual(t.facts, ['f1']);
  assert.deepEqual(t.entities, ['ivo']);
  assert.deepEqual(t.edges, ['e1']);
  assert.deepEqual(t.rewrite.map((e) => [e.id, e.summary]), [['me', '']]);
});

test('someone who is in another memory stays, described by that one', () => {
  const t = tracesOf('a', {
    entries: [entry('a', 'Met Ivo at the lake.'), entry('b', 'Ivo cooked.')],
    entities: [{ id: 'ivo', name: 'Ivo', type: 'person', summary: 'Met Ivo at the lake.' }],
    edges: [{ id: 'e1', src: 'me', dst: 'ivo', relation: 'connected_with' }], facts: [],
  });
  assert.deepEqual([t.entities, t.edges], [[], []]);
  assert.equal(t.rewrite[0].summary, 'Ivo cooked.');
});

test('signing in never sends anyone to another site', () => {
  for (const bad of ['@evil.example', '//evil.example', '/\\evil.example', 'https://evil.example', '.evil.example', '/\t/evil.example', null]) assert.equal(safeNext(bad), '/memories', String(bad));
  assert.equal(safeNext('/ask?x=1'), '/ask?x=1');
});

test('the files that work out meaning are served without a sign-in', () => {
  const guarded = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);
  assert.equal(guarded('/meaning/all-MiniLM-L6-v2/tokenizer.json'), false);
  assert.equal(guarded('/meaningful'), true);
  assert.equal(guarded('/you'), true);
});

test('only the signed-in owner can change or remove a memory', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const calls: string[] = [];
  const db = (user: string | null) => ({
    auth: { getUser: async () => ({ data: { user: user && { id: user } } }) },
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      const step = (name: string) => (...args: unknown[]) => { calls.push(`${table}.${name}(${JSON.stringify(args)})`); return q; };
      for (const n of ['delete', 'update', 'eq', 'neq', 'in', 'select']) q[n] = step(n);
      q.then = (ok: (v: unknown) => void) => ok({ data: [{ id }], error: null });
      return q;
    },
  });
  assert.equal((await withDb(db(null) as never).remove(id)).status, 401);
  assert.equal(calls.length, 0);
  assert.equal((await withDb(db('alice') as never).remove(id)).status, 200);
  assert.ok(calls.includes('entries.eq(["user_id","alice"])'));
  assert.equal((await withDb(db('alice') as never).change(id, '  ')).status, 400);
  assert.equal((await withDb(db('alice') as never).remove('not-an-id')).status, 400);
});

test('a guess the person was shown first never counts towards the score or the trust', () => {
  const g = { chances: [1, 0], by: { kind: [1, 0], cases: [1, 0], diary: [0.5, 0.5], reader: [0.5, 0.5] }, trust: { kind: 1, cases: 0, diary: 0, reader: 0 } };
  const own: Answered[] = Array.from({ length: 30 }, (_, i) => ({ question: { id: `own:${i}`, ask: 'Should I?', options: ['a', 'b'] }, choice: 0, at: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`, guess: g }));
  assert.equal(scoreOf(own).asked, 0);
  assert.deepEqual(trustIn(own), trustIn([]));
  assert.ok(!nextQuestion(own, new Date('2027-01-01')).id.startsWith('own:'));
});

test('a page of the timeline is always a sensible size', () => {
  assert.deepEqual(timelinePage('3', '500'), { page: 3, limit: 500, from: 1000, to: 1499 });
  assert.deepEqual(timelinePage('-2', 'abc'), { page: 1, limit: 30, from: 0, to: 29 });
  assert.equal(timelinePage(null, '999999').limit, 500);
});

test('an edit that cannot be saved puts the old memory back', async () => {
  const kept = new Map([['a', entry('a', 'Met Ivo at the lake.')]]);
  const store = { forget: async (id: string) => { kept.delete(id); }, upsertEntry: async (e: ReturnType<typeof entry>) => { kept.set(e.id, e); } };
  await assert.rejects(swapWords(store as never, kept.get('a')!, async () => { throw new Error('full'); }), /full/);
  assert.equal(kept.get('a')?.raw_text, 'Met Ivo at the lake.');
});

/** Just enough of the account's database to see what is left in it. */
function account(tables: Record<string, Array<Record<string, unknown>>>, user = 'alice') {
  return {
    auth: { getUser: async () => ({ data: { user: { id: user } } }) },
    from: (table: string) => {
      const tests: Array<(r: Record<string, unknown>) => boolean> = [];
      let act: 'read' | 'delete' = 'read';
      const q = {
        select: () => q, delete: () => { act = 'delete'; return q; },
        eq: (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q; },
        neq: (k: string, v: unknown) => { tests.push((r) => r[k] !== v); return q; },
        in: (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q; },
        then: (ok: (v: unknown) => void) => {
          const data = tables[table].filter((r) => tests.every((t) => t(r)));
          if (act === 'delete') tables[table] = tables[table].filter((r) => !data.includes(r));
          ok({ data, error: null });
        },
      };
      return q;
    },
  } as never;
}
const A = '00000000-0000-4000-8000-00000000000a';
const row = (id: string, more = {}) => ({ id, user_id: 'alice', ...more });

test('removing a memory from an account takes the people only it knew', async () => {
  const tables = {
    entries: [row(A), row('b')], facts: [], edges: [row('e1', { src: 'hub', dst: 'ivo', entry_id: A }), row('e2', { src: 'hub', dst: 'ada', entry_id: 'b' })],
    entities: [row('ivo', { created_from_entry: A }), row('ada', { created_from_entry: A }), row('hub', { created_from_entry: A }), row('max', { created_from_entry: 'b' }), { id: 'theirs', user_id: 'bob', created_from_entry: A }],
    entry_entities: [{ entry_id: A, entity_id: 'ivo' }, { entry_id: A, entity_id: 'ada' }, { entry_id: 'b', entity_id: 'ada' }],
  };
  assert.equal((await withDb(account(tables)).remove(A)).status, 200);
  assert.deepEqual(tables.entities.map((e) => e.id), ['ada', 'hub', 'max', 'theirs']);
  assert.deepEqual(tables.entries.map((e) => e.id), ['b']);
});

test('a memory removed on the device is removed from the account too, not left blank', async () => {
  const tables = { entries: [row(A), row('b')], facts: [], edges: [], entities: [row('ivo'), { id: 'ivo', user_id: 'bob' }], entry_entities: [] };
  const db = withDb(account(tables));
  await db.removeSynced('entries', A, 'alice');
  await db.removeSynced('entities', 'ivo', 'alice');
  assert.deepEqual([tables.entries.map((e) => e.id), tables.entities.map((e) => (e as { user_id: string }).user_id)], [['b'], ['bob']]);
  assert.match(readFileSync('src/app/api/local-vault/route.ts', 'utf8'), /op\.action === 'delete'/);
});
