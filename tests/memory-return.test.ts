import assert from 'node:assert/strict';
import { test } from 'node:test';
import { memoryToReturn, whenItWas } from '../src/lib/memory-return';

const m = (id: string, event_date: string) => ({ id, event_date, raw_text: 'A day worth keeping.' });
const today = new Date(2026, 11, 26, 9);

test('the same day in an earlier year comes back first, the oldest one', () => {
  const list = [m('a', '2026-12-26'), m('b', '2021-12-26'), m('c', '2015-12-26'), m('d', '2010-03-01')];
  assert.equal(memoryToReturn(list, today)?.id, 'c');
});

test('otherwise an older memory comes back, the same one all day and another the next', () => {
  const list = [m('a', '2024-01-01'), m('b', '2023-05-05'), m('c', '2026-12-25')];
  const morning = memoryToReturn(list, today);
  assert.ok(['a', 'b'].includes(morning!.id));
  assert.equal(memoryToReturn(list, new Date(2026, 11, 26, 23))?.id, morning?.id);
  assert.notEqual(memoryToReturn(list, new Date(2026, 11, 27, 9))?.id, morning?.id);
});

test('nothing recent is dressed up as an old memory', () => {
  assert.equal(memoryToReturn([m('a', '2026-12-24')], today), null);
  assert.equal(memoryToReturn([], today), null);
});

test('dates are said plainly', () => {
  assert.equal(whenItWas('2015-12-26', today), 'On this day in 2015');
  assert.equal(whenItWas('2026-12-26', today), 'Today');
  assert.equal(whenItWas('2026-12-25', today), 'Yesterday');
  assert.equal(whenItWas('2024-01-01', today), '1 January 2024');
});

test('a memory shows only as much of its date as the person gave', () => {
  const today = new Date(2027, 0, 1);
  assert.equal(whenItWas('2008-01-01', today, 'Grandfather sold his scooter in 2008.'), '2008');
  assert.equal(whenItWas('2015-07-01', today, 'We moved house in July 2015.'), 'July 2015');
  assert.equal(whenItWas('2015-06-01', today, 'The summer of 2015 was so hot.'), '2015');
  assert.equal(whenItWas('2008-01-01', today, 'On 1 January 2008 we saw the sea.'), 'On this day in 2008');
  assert.equal(whenItWas('2015-07-01', today, 'July 1st, 2015. Our wedding.'), '1 July 2015');
  assert.equal(whenItWas('2015-07-01', today, '2015-07-01 our wedding'), '1 July 2015');
  assert.equal(whenItWas('2015-07-01', today, 'We got married by the lake.'), '1 July 2015');
});

test('a memory that only has a year is not said to be from this day', () => {
  const vague = { id: 'a', raw_text: 'Grandfather sold his scooter in 2008.', event_date: '2008-01-01', entered_at: '2026-12-01' };
  const exact = { id: 'b', raw_text: 'We saw the sea on 1 January 2012.', event_date: '2012-01-01', entered_at: '2026-12-01' };
  assert.equal(memoryToReturn([vague, exact], new Date(2027, 0, 1))?.id, 'b');
});
