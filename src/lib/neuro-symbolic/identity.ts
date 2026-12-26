import { normalizeDateIso } from './claims';
import type { AtomicClaim, EvidenceReceipt, MemoryEntryRecord } from './types';

const OPENING = String.raw`^(?:(?:so|hey|hi|ok|okay|and|um|well|please|then)\b[\s,]*)*`;
const ASIDE = String.raw`(?:(?:(?:do|can|could) you )?(?:please )?(?:know|remember|recall|say|tell me)\s+)?`;
const CLOSING = String.raw`(?:\s+(?:again|please|now|then|really|exactly))*[\s?.!]*$`;
const ASKS_NAME = new RegExp(`${OPENING}${ASIDE}(?:what(?:'?s| is| was)?\\s+)?my\\s+(?:own\\s+|full\\s+|real\\s+)?name(?:\\s+is)?${CLOSING}`, 'i');
const ASKS_WHO = new RegExp(`${OPENING}${ASIDE}who\\s+(?:am\\s+i|i\\s+am)${CLOSING}`, 'i');
const ASKS_ABOUT_ME = /\b(?:summari[sz]e me|summary of me|(?:know|remember|recall|tell me) about (?:me|myself))\b/i;

const PLACEHOLDER_NAMES = new Set(['', 'me', 'i', 'myself', 'user']);

/** Typed apostrophes come in several shapes; questions are matched against one. */
export const plainQuotes = (text: string) => text.replace(/[‘’ʼ`]/g, "'");

export function identityIntent(query: string): 'identity_name' | 'identity_overview' | null {
  const q = plainQuotes(query).trim();
  if (ASKS_NAME.test(q)) return 'identity_name';
  if (ASKS_WHO.test(q) || ASKS_ABOUT_ME.test(q)) return 'identity_overview';
  return null;
}

const NOT_A_NAME = new Set([
  'not', 'on', 'in', 'at', 'the', 'a', 'an', 'spelled', 'spelt', 'written', 'missing', 'wrong', 'still', 'also',
  'now', 'called', 'too', 'very', 'so', 'one', 'under', 'there', 'being', 'often', 'always', 'never', 'my', 'and',
]);
const WORD = String.raw`[\p{L}][\p{L}'-]+`;
const NAME_IS = new RegExp(String.raw`\bmy (?:full )?name(?: is|'s) (${WORD}(?: \p{Lu}[\p{L}'-]+){0,3})`, 'iu');
// Without "my name is", only a capitalised word is a name: "call me back" is not.
const KNOWN_AS = new RegExp(String.raw`\b(?:[Ii] am called|I'm called|(?:[Ee]veryone|[Pp]eople|[Ff]riends|[Tt]hey) calls? me|[Yy]ou can call me) (\p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+){0,3})`, 'u');

const dateOf = (e: MemoryEntryRecord) => normalizeDateIso(e.event_date || e.entered_at);
const sentencesOf = (e: MemoryEntryRecord) =>
  plainQuotes(String(e.raw_text || '')).split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

const receipt = (e: MemoryEntryRecord, quote: string, title: string): EvidenceReceipt => ({
  id: `self:${e.id}`,
  date: dateOf(e),
  title,
  quote: quote.slice(0, 320),
  sourceEntryId: e.id,
  kind: 'entry',
  relevance: 0.98,
});

/** The name the person most recently gave as their own. */
function statedName(newestFirst: MemoryEntryRecord[]): { name: string; receipt: EvidenceReceipt } | null {
  for (const e of newestFirst) {
    for (const s of sentencesOf(e)) {
      const words = (NAME_IS.exec(s) ?? KNOWN_AS.exec(s))?.[1].split(' ');
      if (!words || NOT_A_NAME.has(words[0].toLowerCase())) continue;
      // The pattern ignores case, so later words only count when they are written as names.
      const rest = words.slice(1);
      const end = rest.findIndex((w) => !/^\p{Lu}/u.test(w));
      const name = [words[0][0].toUpperCase() + words[0].slice(1), ...(end < 0 ? rest : rest.slice(0, end))].join(' ');
      return { name, receipt: receipt(e, s, 'Your name') };
    }
  }
  return null;
}

const ABOUT_SELF = /^(?:(?:I am|I'm) (?:a|an|the|from|\d|married|retired|studying|working)\b|I (?:live|work|grew up|was born|study|teach|come from|believe|love)\b)/i;

export interface SelfPortrait {
  name: string | null;
  work: string | null;
  lines: EvidenceReceipt[];
  receipts: EvidenceReceipt[];
}

/** What the person has written about themselves, with where each part was found. */
export function describeSelf(entries: MemoryEntryRecord[], claims: AtomicClaim[], accountName: string): SelfPortrait {
  const newestFirst = [...entries].sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
  const stated = statedName(newestFirst);
  const latest = (predicate: string) =>
    claims.filter((c) => c.predicate === predicate).sort((a, b) => b.eventDate.localeCompare(a.eventDate))[0];
  const role = latest('role');
  const employer = latest('employer');
  const lines = newestFirst
    .flatMap((e) => sentencesOf(e).filter((s) => ABOUT_SELF.test(s)).map((s, i) => ({ ...receipt(e, s, 'About you'), id: `self:${e.id}:${i}` })))
    .slice(0, 4);
  const fromClaims = [role, employer].filter((c): c is AtomicClaim => Boolean(c)).map((c): EvidenceReceipt => ({
    id: c.id, date: c.eventDate, title: 'Your work', quote: c.exactQuote, sourceEntryId: c.sourceEntryId, kind: 'claim', relevance: 0.95,
  }));
  const receipts: EvidenceReceipt[] = [];
  for (const r of [...(stated ? [stated.receipt] : []), ...fromClaims, ...lines]) {
    if (!receipts.some((x) => x.sourceEntryId === r.sourceEntryId && x.quote === r.quote)) receipts.push(r);
  }
  return {
    name: stated?.name ?? (PLACEHOLDER_NAMES.has(accountName.trim().toLowerCase()) ? null : accountName.trim()),
    work: role && employer ? `${role.value} at ${employer.value}` : role?.value ?? null,
    lines,
    receipts,
  };
}
