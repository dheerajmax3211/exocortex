import type { MemoryEntryRecord } from './neuro-symbolic/types';

const DAY = 86_400_000;
/** A date-only value means that day where the person is, not midnight in London. */
const dayOf = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a: Date, b: Date) => Math.round((midnight(b).getTime() - midnight(a).getTime()) / DAY);

/**
 * "In 2008" is stored as 2008-01-01 and "July 2015" as 2015-07-01. This gives back what the person
 * said, or null when they gave the whole date.
 */
function saidOnly(iso: string, text: string): string | null {
  const [year, , date] = iso.slice(0, 10).split('-');
  if (date !== '01' || !text.includes(year) || text.includes(iso.slice(0, 10))) return null;
  const name = dayOf(iso).toLocaleDateString('en-GB', { month: 'long' });
  const said = `${name.slice(0, 3)}[a-z]*`;
  if (new RegExp(`\\b0?1(?:st)?\\s+(?:of\\s+)?${said}|\\b${said}\\s+0?1(?:st)?\\b`, 'i').test(text)) return null;
  return new RegExp(`\\b${said}\\.?,?\\s+(?:of\\s+)?${year}`, 'i').test(text) ? `${name} ${year}` : year;
}

/** The old memory to show today: this day in an earlier year, or else one that changes daily. */
export function memoryToReturn<T extends Pick<MemoryEntryRecord, 'id' | 'raw_text' | 'event_date' | 'entered_at'>>(entries: T[], today = new Date()): T | null {
  const dated = entries
    .filter((e) => e.raw_text?.trim() && /^\d{4}-\d{2}-\d{2}/.test(e.event_date || e.entered_at || ''))
    .map((e) => ({ e, day: dayOf((e.event_date || e.entered_at)!) }))
    .sort((a, b) => a.day.getTime() - b.day.getTime() || a.e.id.localeCompare(b.e.id));

  const sameDay = dated.find(({ e, day }) => !saidOnly((e.event_date || e.entered_at)!, e.raw_text) && day.getMonth() === today.getMonth() && day.getDate() === today.getDate() && day.getFullYear() < today.getFullYear());
  if (sameDay) return sameDay.e;

  const older = dated.filter(({ day }) => daysBetween(day, today) >= 30);
  if (older.length === 0) return null;
  return older[daysBetween(new Date(2020, 0, 1), today) % older.length].e;
}

export function whenItWas(iso: string, today = new Date(), text = ''): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return 'No date';
  const part = saidOnly(iso, text);
  if (part) return part;
  const day = dayOf(iso);
  const ago = daysBetween(day, today);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  if (ago > 0 && day.getMonth() === today.getMonth() && day.getDate() === today.getDate()) return `On this day in ${day.getFullYear()}`;
  return day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}
