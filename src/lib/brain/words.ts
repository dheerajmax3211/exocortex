const COMMON = new Set(`a about after again all also am an and any are as at back be because been before being but by can could day did do does doing done down
each even ever every few for from get go going gone got had has have having he her here hers him his how i if in into is it its just last like ll made make me mine
more most much my myself new no not now of off on once one only or other our out over own re said same she should so some still such than that the their them
then there these they thing things this those through time to today told too two under until up us used ve very was we week went were what when where which while
who whom whose why will with would year yes yesterday yet you your remember tell know don didn doesn isn wasn won t s d m`.split(/\s+/));

const MONTHS = 'january february march april may june july august september october november december'.split(' ');
const NOT_NAMES = new Set([...MONTHS, ...'monday tuesday wednesday thursday friday saturday sunday i ok christmas easter english french german dutch spanish italian portuguese greek polish russian icelandic norwegian swedish danish finnish irish scottish welsh british american canadian australian chinese japanese korean indian african european'.split(' ')]);

/** A word without its common endings, so "cycling", "cycled" and "cycles" meet. */
export function stem(word: string): string {
  let w = word.replace(/'s$|’s$/, '');
  if (w.length > 5 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ied')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && /(s|x|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 3 && /([^aeiouls])\1$/.test(w)) w = w.slice(0, -1);
  return w.length > 3 && w.endsWith('e') ? w.slice(0, -1) : w;
}

/** The words that carry meaning, in order. */
export function stems(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+(?:['’]\p{L}+)?/gu) ?? [])
    .filter((w) => !COMMON.has(w.replace(/['’]\p{L}+$/u, '')))
    .map(stem);
}

export const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

function capitals(sentence: string): Array<{ name: string; first: boolean }> {
  return [...sentence.matchAll(/(?<![\p{L}\p{N}])\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+)*/gu)].map((m) => ({
    name: m[0].split(/\s+/).filter((w) => !NOT_NAMES.has(w.toLowerCase())).join(' '),
    first: m.index === 0,
  })).filter((c) => c.name);
}

/**
 * Finds the names of people and places. A capital at the start of a sentence says nothing by
 * itself, so a word there counts only when it is written as a name somewhere else.
 */
export function nameFinder(texts: string[]): (text: string) => string[] {
  const sure = new Set<string>();
  for (const text of texts) for (const s of sentencesOf(text)) {
    for (const c of capitals(s)) if (!c.first) sure.add(c.name);
    const starts = s.match(/^(\p{Lu}\p{L}+)(?: and I\b|['’]s\b)/u);
    if (starts && !COMMON.has(starts[1].toLowerCase())) sure.add(starts[1]);
  }
  return (text) => {
    const found = new Set<string>();
    for (const s of sentencesOf(text)) {
      for (const c of capitals(s)) {
        if (!c.first || sure.has(c.name)) { found.add(c.name); continue; }
        // "Called Mum": the first word only starts the sentence.
        const rest = c.name.split(' ').slice(1).join(' ');
        const lead = c.name.split(' ')[0];
        if (sure.has(lead)) found.add(lead);
        if (rest && sure.has(rest)) found.add(rest);
      }
    }
    return [...found];
  };
}

const DAY = 86_400_000;
const iso = (d: Date) => d.toLocaleDateString('en-CA');

/** The stretch of days a question is about, such as "last summer" or "in March 2025". */
export function daysAskedAbout(text: string, now: Date): { from: string; to: string } | null {
  const t = text.toLowerCase();
  const y = now.getFullYear();
  const span = (from: Date, to: Date) => ({ from: iso(from), to: iso(to) });
  const month = MONTHS.findIndex((m) => new RegExp(`\\b(?:in|last|during|since|of)\\s+(?:early |late )?${m}\\b|\\b${m}\\s+(?:19|20)\\d{2}\\b`).test(t));
  const said = t.match(/\b((?:19|20)\d{2})\b/);
  if (month >= 0) {
    const year = said ? Number(said[1]) : month <= now.getMonth() ? y : y - 1;
    return span(new Date(year, month, 1), new Date(year, month + 1, 0));
  }
  const season = t.match(/\b(last|this)?\s*(spring|summer|autumn|fall|winter)\b/);
  if (season && (season[1] || said)) {
    const start = { spring: 2, summer: 5, autumn: 8, fall: 8, winter: 11 }[season[2]]!;
    let year = said ? Number(said[1]) : y;
    if (!said && new Date(year, start, 1) > now) year -= 1;
    return span(new Date(year, start, 1), new Date(year, start + 3, 0));
  }
  if (said) return span(new Date(Number(said[1]), 0, 1), new Date(Number(said[1]), 11, 31));
  if (/\byesterday\b/.test(t)) return span(new Date(now.getTime() - DAY), new Date(now.getTime() - DAY));
  if (/\blast week\b/.test(t)) return span(new Date(now.getTime() - 10 * DAY), new Date(now.getTime() - DAY));
  if (/\blast month\b/.test(t)) return span(new Date(y, now.getMonth() - 1, 1), new Date(y, now.getMonth(), 0));
  if (/\blast year\b/.test(t)) return span(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31));
  const ago = t.match(/\b(\d{1,2}|a|two|three|four|five) (month|year)s? ago\b/);
  if (ago) {
    const n = { a: 1, two: 2, three: 3, four: 4, five: 5 }[ago[1]] ?? Number(ago[1]);
    const mid = ago[2] === 'year' ? new Date(y - n, now.getMonth(), now.getDate()) : new Date(y, now.getMonth() - n, now.getDate());
    const slack = (ago[2] === 'year' ? 120 : 21) * DAY;
    return span(new Date(mid.getTime() - slack), new Date(mid.getTime() + slack));
  }
  return null;
}

/**
 * "What did I buy the day my sister had the baby?" asks for one thing by way of another.
 * Gives back the thing asked for and the day it is tied to.
 */
export function tiedToADay(text: string): { asked: string; day: string } | null {
  const m = text.match(/^(.+?),?\s+(?:on|in|that)?\s*(?:the|that)\s+(?:same\s+)?(?:day|night|morning|afternoon|evening|week)\s+(?:that\s+|when\s+|of\s+)?(\p{L}.{6,}?)\??$/iu);
  return m && stems(m[1]).length > 0 && stems(m[2]).length > 0 ? { asked: m[1], day: m[2] } : null;
}
