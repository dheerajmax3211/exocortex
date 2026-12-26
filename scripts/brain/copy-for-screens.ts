/** Writes an invented three-year life as a plain snapshot, for trying the screens. */
import { writeFileSync } from 'node:fs';
import { makeLife } from './life';
const { memories } = makeLife(1);
writeFileSync(process.argv[2], JSON.stringify(memories.filter((m) => m.date <= '2026-12-26').map((m) => ({ id: m.id, raw_text: m.text, event_date: m.date, entered_at: `${m.date}T20:00:00.000Z`, source: 'typed', status: 'committed' }))));
