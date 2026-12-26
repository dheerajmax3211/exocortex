import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importMarkdownNotes, type MarkdownNote } from '../src/lib/import-markdown';

const notes = (n: number, size = 10): MarkdownNote[] =>
  Array.from({ length: n }, (_, i) => ({ filename: `${i}.md`, content: 'x'.repeat(size) }));
const ok = (batch: MarkdownNote[]) => ({ importedNotes: batch.length, createdLinks: 1, createdEntities: [batch[0].filename], failedNotes: [] });

test('every note is imported, not only the first 50', async () => {
  const sent: string[] = [];
  const result = await importMarkdownNotes(notes(120), async (batch) => {
    assert.ok(batch.length <= 50);
    sent.push(...batch.map((n) => n.filename));
    return ok(batch);
  });
  assert.equal(new Set(sent).size, 120);
  assert.equal(result.importedNotes, 120);
  assert.equal(result.createdLinks, 3);
});

test('large notes are split so a request stays under the upload limit', async () => {
  let calls = 0;
  await importMarkdownNotes(notes(4, 1_500_000), async (batch) => {
    calls++;
    assert.ok(batch.reduce((n, x) => n + x.content.length, 0) <= 3_000_000);
    return ok(batch);
  });
  assert.equal(calls, 2);
});

test('a failed batch is reported by name and the rest still import', async () => {
  let call = 0;
  const result = await importMarkdownNotes(notes(60), async (batch) => {
    if (call++ === 0) throw new Error('offline');
    return ok(batch);
  });
  assert.equal(result.importedNotes, 10);
  assert.equal(result.failedNotes.length, 50);
  assert.equal(result.failedNotes[0], '0.md');
});

test('a note too big for one upload is reported, not dropped', async () => {
  const result = await importMarkdownNotes(notes(1, 3_000_001), async (batch) => ok(batch));
  assert.deepEqual(result.failedNotes, ['0.md']);
});

test('empty notes are skipped and progress is reported', async () => {
  const progress: number[] = [];
  const result = await importMarkdownNotes([{ filename: 'e.md', content: ' ' }, ...notes(51)], async (b) => ok(b), (done) => progress.push(done));
  assert.equal(result.importedNotes, 51);
  assert.deepEqual(progress, [50, 51]);
});
