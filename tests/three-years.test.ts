import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { newestWithin } from '../src/lib/storage/newest';

test('the newest memories are never the ones left out', () => {
  const days = Array.from({ length: 6000 }, (_, i) => i);
  assert.deepEqual(newestWithin(days), days);
  assert.equal(newestWithin(days, { limit: 5000 }).at(-1), 5999);
  assert.deepEqual(newestWithin(days, { limit: 2, offset: 1 }), [5997, 5998]);
  assert.deepEqual(newestWithin([1, 2], { limit: 5 }), [1, 2]);
});

test('the engine on this device reads every memory, not the first few thousand', () => {
  const engine = readFileSync('src/lib/local-runtime/local-brain-client.ts', 'utf8');
  assert.deepEqual(engine.match(/store\.list\w+\(\{ limit: \d+ \}\)/g), null);
});
