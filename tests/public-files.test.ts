import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/middleware';

const guarded = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

test('files a browser needs before sign-in are served, not redirected to sign-in', () => {
  for (const path of ['/manifest.json', '/sw.js', '/workbox-4754cb34.js', '/valley/morning.webp']) assert.equal(guarded(path), false, path);
});

test('pages and data still go through the sign-in check', () => {
  for (const path of ['/memories', '/ask', '/api/ask', '/api/export', '/api/manifest.json', '/ask/sw.js', '/timeline']) assert.equal(guarded(path), true, path);
});
