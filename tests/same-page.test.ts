import assert from 'node:assert/strict';
import { test } from 'node:test';
import { samePage } from '../src/lib/same-page';

test('the menu marks the page on the website and in the phone app', () => {
  assert.equal(samePage('/ask', '/ask'), true);
  assert.equal(samePage('/ask/', '/ask'), true);
  assert.equal(samePage('/asked', '/ask'), false);
  assert.equal(samePage(null, '/ask'), false);
});
