import type { Chapter, Routine } from './sleep';
import type { Score } from './guess';

const monthOf = (iso: string) => new Date(`${iso.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

export const listOf = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function chapterSpan(c: Chapter): string {
  const [a, b] = [monthOf(c.from), monthOf(c.to)];
  if (a === b) return a;
  return a.slice(-4) === b.slice(-4) ? `${a.slice(0, -5)} to ${b}` : `${a} to ${b}`;
}

export function howOften(r: Routine): string {
  if (r.weekday !== null) return `On ${DAYS[r.weekday]}`;
  if (r.everyDays <= 1) return 'Most days';
  if (r.everyDays <= 5) return 'Every few days';
  if (r.everyDays <= 10) return 'About once a week';
  if (r.everyDays <= 45) return 'About once or twice a month';
  return 'Now and then';
}

/** The score in one or two honest sentences. Null before there is anything to count. */
export function sayScore(s: Score): string | null {
  if (s.asked === 0) return null;
  const luck = Math.round(s.luck * s.asked);
  const right = `So far I guessed ${s.right} of ${s.asked} right.`;
  if (s.asked < 20) return `${right} After 20 I can tell whether that is more than luck.`;
  return s.real ? `${right} Luck alone would give about ${luck}.` : `${right} Luck alone would give about ${luck}, so I do not know you yet.`;
}
export function saySteady(s: Score): string | null {
  return s.steady !== null && s.repeats >= 3 ? `When I asked you the same thing again weeks later, you gave the same answer ${Math.round(s.steady * s.repeats)} of ${s.repeats} times. Nobody could guess you better than that.` : null;
}
