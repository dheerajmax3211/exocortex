import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phoneNumber, waysFrom } from '../src/lib/sign-in-ways';

test('only ways that are set up are offered, Apple first', () => {
  assert.deepEqual(waysFrom(undefined), []);
  assert.deepEqual(waysFrom('google, apple'), ['apple', 'google']);
  assert.deepEqual(waysFrom('facebook'), []);
});

test('a phone number needs its country', () => {
  assert.equal(phoneNumber('+44 7700 900123'), '+447700900123');
  assert.equal(phoneNumber('0044 (7700) 900-123'), '+447700900123');
  assert.equal(phoneNumber('07700 900123'), null);
  assert.equal(phoneNumber('hello'), null);
});
