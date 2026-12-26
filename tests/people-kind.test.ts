import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildClientMeetingBriefs } from '../src/lib/neuro-symbolic/meeting-brief';

function kindOf(name: string, text: string) {
  const { briefs } = buildClientMeetingBriefs({
    entries: [{ id: '1', raw_text: text, event_date: '2026-12-03', entered_at: '2026-12-03T10:00:00Z' }],
    entities: [{ id: 'p', name, type: 'person' }],
  } as Parameters<typeof buildClientMeetingBriefs>[0]);
  return briefs.find((b) => b.clientName === name)?.category;
}

test('someone from everyday life is personal, not work', () => {
  assert.equal(kindOf('Anika', 'Walked 6 km with Anika by the lake.'), 'personal');
});

test('someone from the office is work', () => {
  assert.equal(kindOf('Rohan', 'Rohan from the office joined our project meeting.'), 'work');
});
