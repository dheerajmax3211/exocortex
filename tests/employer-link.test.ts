import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isEmployer } from '../src/lib/graph-hierarchy';

test('anyone’s employer is recognised by its description, not by a built-in name', () => {
  assert.equal(isEmployer({ type: 'org', summary: 'Current employer' }), true);
  assert.equal(isEmployer({ type: 'org', summary: 'The company I work for' }), true);
  assert.equal(isEmployer({ type: 'org', summary: 'A cricket club' }), false);
  assert.equal(isEmployer({ type: 'person', summary: 'Runs a company' }), false);
  assert.equal(isEmployer({ type: 'org' }), false);
});
