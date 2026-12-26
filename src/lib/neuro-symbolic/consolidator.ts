import { computeInclusiveDays, normalizeDateIso } from './claims';
import type {
  AtomicClaim,
  CanonicalEpisode,
  ConsolidationReport,
  DuplicateGroup,
  EpisodeChapter,
  MemoryEntryRecord,
} from './types';

function stripLeadingDateNoise(raw: string): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /^(?:on\s+)?(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*,?\s*\d{4})?[:,\s-]*/i,
      ''
    )
    .replace(/^(?:the\s+)?(?:first|second|third|fourth|fifth)\s+day\s+of\s+[^,.:]+[,.:]?\s*/i, '')
    .trim();
}

const SHORT_MEANINGFUL_TOKENS = new Set([
  'kg', 'km', 'lb', 'mi', 'hr', 'am', 'pm', 'rs', 'no', 'ok', 'go', 'bp', 'pr', 'ai', 'ml', 'ui', 'ux',
]);

/**
 * Extracts a normalized sorted signature of all numbers/measurements in a note
 * (e.g., "66 kg" -> "66", "5.5 km" -> "5.5"). Two entries with distinct numbers
 * (like "My weight is 66 kg" vs "My weight is 68 kg", or "Ran 5 km" vs "Ran 9 km")
 * MUST NEVER be collapsed as duplicates.
 */
export function extractNumericSignature(text: string): string {
  const cleaned = stripLeadingDateNoise(text).toLowerCase();
  const matches = cleaned.match(/\d+(?:[.,]\d+)?/g);
  if (!matches || matches.length === 0) return '';
  return matches
    .map((m) => m.replace(/,/g, ''))
    .map((m) => {
      const n = Number(m);
      return Number.isFinite(n) ? String(n) : m;
    })
    .sort()
    .join('|');
}

function tokenizeForSimilarity(text: string): Set<string> {
  const words = stripLeadingDateNoise(text)
    .toLowerCase()
    .replace(/[^a-z0-9.\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w.length >= 3 || /\d/.test(w) || SHORT_MEANINGFUL_TOKENS.has(w));
  return new Set(words);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersect = 0;
  for (const w of a) {
    if (b.has(w)) intersect++;
  }
  const union = a.size + b.size - intersect;
  return union === 0 ? 0 : intersect / union;
}

function daysBetween(isoA: string, isoB: string): number {
  const t1 = new Date(`${isoA}T00:00:00Z`).getTime();
  const t2 = new Date(`${isoB}T00:00:00Z`).getTime();
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 999;
  return Math.abs(Math.round((t2 - t1) / (24 * 60 * 60 * 1000)));
}

/**
 * Detects near-duplicate journal entries (e.g., repeated retry saves like 8x Ooty Day 1)
 * without mutating anything, returning canonical unique entries + exact duplicate clusters.
 */
export function deduplicateEntries(entries: MemoryEntryRecord[]): {
  canonicalEntries: MemoryEntryRecord[];
  duplicateGroups: DuplicateGroup[];
  duplicateEntryIds: Set<string>;
} {
  const sorted = [...(entries || [])]
    .filter((e) => e && e.status !== 'archived' && String(e.raw_text || '').trim().length > 0)
    .sort((a, b) => {
      // Keep the most detailed (longest) version, preferring earlier original date on tie
      const lenDiff = String(b.raw_text || '').length - String(a.raw_text || '').length;
      if (Math.abs(lenDiff) > 25) return lenDiff;
      return normalizeDateIso(a.event_date || a.entered_at).localeCompare(
        normalizeDateIso(b.event_date || b.entered_at)
      );
    });

  const kept: Array<{
    entry: MemoryEntryRecord;
    date: string;
    tokens: Set<string>;
    numericSig: string;
    normFull: string;
    normPrefix: string;
    cleanedLen: number;
    dups: string[];
    maxSim: number;
  }> = [];

  const duplicateEntryIds = new Set<string>();

  for (const entry of sorted) {
    const date = normalizeDateIso(entry.event_date || entry.entered_at);
    const cleaned = stripLeadingDateNoise(entry.raw_text);
    const tokens = tokenizeForSimilarity(entry.raw_text);
    const numericSig = extractNumericSignature(entry.raw_text);
    const normFull = cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
    const normPrefix = normFull.slice(0, 120);

    let matchedBucket: (typeof kept)[number] | null = null;
    let matchedSim = 0;

    for (const bucket of kept) {
      // Safety rule: entries carrying different numeric values (e.g. "66 kg" vs "68 kg",
      // "Ran 5 km" vs "Ran 9 km", "$120" vs "$150") are distinct measurements, NEVER duplicates.
      if (numericSig !== bucket.numericSig) {
        continue;
      }

      const dayGap = daysBetween(date, bucket.date);
      const sameMonthDay = date.slice(5) === bucket.date.slice(5);

      // Exact verbatim retry save within ±2 days (even for short entries)
      if (normFull.length >= 8 && normFull === bucket.normFull && dayGap <= 2) {
        matchedBucket = bucket;
        matchedSim = 1.0;
        break;
      }

      // Exact long multi-sentence retry save (either within ±2 days, or same calendar month-day typo)
      const exactPrefix =
        normPrefix.length >= 90 &&
        normPrefix === bucket.normPrefix &&
        Math.abs(cleaned.length - bucket.cleanedLen) <= 45 &&
        (dayGap <= 2 || (cleaned.length >= 160 && sameMonthDay));

      if (exactPrefix) {
        matchedBucket = bucket;
        matchedSim = 0.99;
        break;
      }

      // Near-duplicate retry saves only collapse within ±2 days, with identical numeric
      // signature and high lexical overlap (>= 0.88), so legitimate recurring logs are preserved.
      if (dayGap <= 2) {
        const sim = jaccardSimilarity(tokens, bucket.tokens);
        if (sim >= 0.88) {
          matchedBucket = bucket;
          matchedSim = sim;
          break;
        }
      }
    }

    if (matchedBucket) {
      matchedBucket.dups.push(entry.id);
      matchedBucket.maxSim = Math.max(matchedBucket.maxSim, matchedSim);
      duplicateEntryIds.add(entry.id);
    } else {
      kept.push({
        entry,
        date,
        tokens,
        numericSig,
        normFull,
        normPrefix,
        cleanedLen: cleaned.length,
        dups: [],
        maxSim: 1,
      });
    }
  }

  const duplicateGroups: DuplicateGroup[] = kept
    .filter((b) => b.dups.length > 0)
    .map((b) => ({
      canonicalEntryId: b.entry.id,
      canonicalDate: b.date,
      duplicateEntryIds: b.dups,
      reason:
        b.maxSim >= 0.95
          ? 'Exact or date-prefixed duplicate re-submission'
          : `Near-identical text overlap (${Math.round(b.maxSim * 100)}%)`,
      similarity: Number(b.maxSim.toFixed(2)),
      snippet: String(b.entry.raw_text || '').replace(/\s+/g, ' ').slice(0, 160),
    }));

  const canonicalEntries = kept
    .map((b) => b.entry)
    .sort((a, b) =>
      normalizeDateIso(a.event_date || a.entered_at).localeCompare(
        normalizeDateIso(b.event_date || b.entered_at)
      )
    );

  return { canonicalEntries, duplicateGroups, duplicateEntryIds };
}

function extractMealsFromText(text: string): string[] {
  const found: string[] = [];
  const patterns = [
    /\b(?:had|ate|ordered|breakfast\s+(?:was|consisted\s+of))\s+([^.!?\n]{6,110})/gi,
  ];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const phrase = m[1].trim();
      if (
        /\b(idli|dosa|poori|paratha|channa|tea|coffee|biryani|paneer|papad|puri|chaat|mango|ground\s*nut|pasta|pizza|seafood|fish|thali|appam|stew|poha|omelette|eggs|oats|shake|salad|curry|rice|naan|roti|sandwich|burger|ramen|noodles|cake|breakfast|lunch|dinner)\b/i.test(
          phrase
        )
      ) {
        found.push(phrase.replace(/\s+/g, ' ').slice(0, 110));
      }
    }
  }
  return Array.from(new Set(found)).slice(0, 6);
}

function extractCompanionsFromText(text: string): string[] {
  const out = new Set<string>();
  const hasParents = /\bparents\b/i.test(text);
  if (hasParents) {
    out.add('Parents');
  } else {
    if (/\b(mom|mother)\b/i.test(text)) out.add('Mom');
    if (/\b(dad|father)\b/i.test(text)) out.add('Dad');
  }
  const named = text.matchAll(
    /\b(?:with|alongside)\s+([A-Z][a-z]{2,16})(?:\s+and\s+([A-Z][a-z]{2,16}))?/g
  );
  const skip = new Set([
    'The', 'My', 'Our', 'Some', 'Good', 'Great', 'Heavy', 'Early', 'Late', 'Friends',
    'Family', 'Parents', 'Ghee', 'Chilli', 'Sprite', 'Mix', 'More', 'Too', 'Very',
    'Tiger', 'Elephant', 'Deer', 'Wildlife', 'Safari', 'Nature', 'Rain', 'Mist',
    'Fog', 'Tea', 'Coffee', 'Views', 'Sunset', 'Sunrise', 'Bandipur', 'Ooty',
  ]);
  for (const m of named) {
    if (m[1] && !skip.has(m[1])) out.add(m[1]);
    if (m[2] && !skip.has(m[2])) out.add(m[2]);
  }
  return Array.from(out);
}

function extractTripNameFromEntry(text: string): string | null {
  const m1 = text.match(/\b([A-Z][a-z]{2,18})\s+(?:trip|getaway|vacation|road\s+trip)\b/);
  if (m1 && !/^(The|Our|This|That|My|Road|Weekend|Solo|Family|Day|Second|First|Third|Next)$/i.test(m1[1])) {
    return `${m1[1]} trip`;
  }
  const m2 = text.match(/\b(?:trip|road\s+trip|vacation|travel(?:ing|ling)?|going|drove|arrived|headed)\s+to\s+([A-Z][a-z]{2,18})\b/);
  if (m2 && !/^(The|My|Work|Office|Home|Bed|Sleep|Gym|Town|City|School|College)$/i.test(m2[1])) {
    return `${m2[1]} trip`;
  }
  const lower = text.toLowerCase();
  if (/\booty\b/.test(lower) && /\b(trip|day|resort|bandipur|coonoor|gundlupet|parents)\b/.test(lower)) {
    return 'Ooty trip';
  }
  return null;
}

/**
 * Merges sequential canonical entries belonging to the same trip/multi-day event
 * into unified CanonicalEpisodes with exact day spans, companions, meals, and chapters.
 */
export function buildCanonicalEpisodes(
  canonicalEntries: MemoryEntryRecord[],
  claims: AtomicClaim[]
): CanonicalEpisode[] {
  const groups = new Map<string, { title: string; entries: MemoryEntryRecord[] }>();

  for (const entry of canonicalEntries) {
    const tripTitle = extractTripNameFromEntry(entry.raw_text || '');
    if (!tripTitle) continue;
    const slug = tripTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const bucket = groups.get(slug) || { title: tripTitle, entries: [] };
    bucket.entries.push(entry);
    groups.set(slug, bucket);
  }

  // Also capture multi-day trips that have explicit duration claims even if only 1 entry exists
  for (const c of claims) {
    if (c.category === 'travel' && c.predicate === 'duration' && c.startDate && c.endDate) {
      const slug = c.subject.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (!groups.has(slug)) {
        const matchEntry = canonicalEntries.find((e) => e.id === c.sourceEntryId);
        groups.set(slug, {
          title: c.subject,
          entries: matchEntry ? [matchEntry] : [],
        });
      }
    }
  }

  const episodes: CanonicalEpisode[] = [];

  for (const [slug, group] of groups.entries()) {
    const sorted = [...group.entries].sort((a, b) =>
      normalizeDateIso(a.event_date || a.entered_at).localeCompare(
        normalizeDateIso(b.event_date || b.entered_at)
      )
    );

    // Check if an explicit verified duration claim exists for this episode
    const durationClaim = claims.find(
      (c) =>
        c.predicate === 'duration' &&
        c.startDate &&
        c.endDate &&
        c.subject.toLowerCase().replace(/[^a-z0-9]+/g, '-') === slug
    );

    const entryDates = sorted.map((e) => normalizeDateIso(e.event_date || e.entered_at)).sort();
    const startDate = durationClaim?.startDate || entryDates[0] || new Date().toISOString().slice(0, 10);
    const endDate =
      durationClaim?.endDate || entryDates[entryDates.length - 1] || startDate;
    const dayCount =
      durationClaim?.numericValue ||
      computeInclusiveDays(startDate, endDate) ||
      Math.max(1, new Set(entryDates).size);

    const allCompanions = new Set<string>();
    const allMeals = new Set<string>();
    const allLocations = new Set<string>();
    const allStays = new Set<string>();
    let reason: string | undefined;

    const chapters: EpisodeChapter[] = [];
    const exactQuotes: CanonicalEpisode['exactQuotes'] = [];

    sorted.forEach((entry, idx) => {
      const text = String(entry.raw_text || '');
      const date = normalizeDateIso(entry.event_date || entry.entered_at);
      extractCompanionsFromText(text).forEach((c) => allCompanions.add(c));
      const meals = extractMealsFromText(text);
      meals.forEach((m) => allMeals.add(m));

      const stayMatch = text.match(/\b(Sterling[^,.!\n]{2,40}|[A-Z][a-zA-Z\s]{2,28}\s+(?:Resort|Hotel|Homestay|Hostel|Villa|Cottage))\b/);
      if (stayMatch) allStays.add(stayMatch[1].trim());

      const locMatches = text.matchAll(/\b(?:headed\s+to(?:wards)?|went\s+to|visited|reached|at)\s+([A-Z][a-zA-Z'\s]{2,26}?)(?=[,.!\n]|\s+(?:where|which|and|for|around|in)\b|$)/g);
      for (const lm of locMatches) {
        const place = lm[1].trim();
        if (place.length >= 3 && !/^(The|A|An|My|Our|That|This)$/i.test(place)) {
          allLocations.add(place);
        }
      }

      if (!reason && /\b(birthday|wanted to spend|instead of|celebrate|reset)\b/i.test(text)) {
        const reasonSent = text
          .split(/(?<=[.!?])\s+|\n+/)
          .find((s) => /\b(birthday|wanted to spend|instead of|celebrate|reset)\b/i.test(s));
        if (reasonSent) reason = reasonSent.trim().slice(0, 220);
      }

      const dayMatch = text.match(/\b(?:day\s*(\d)|(?:(first|second|third|fourth|fifth)\s+day))\b/i);
      const wordToNum: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
      const parsedDay = dayMatch
        ? dayMatch[1]
          ? Number(dayMatch[1])
          : wordToNum[dayMatch[2].toLowerCase()] || idx + 1
        : Math.max(1, Math.min(dayCount, computeInclusiveDays(startDate, date) || idx + 1));

      chapters.push({
        dayNumber: parsedDay,
        date,
        entryId: entry.id,
        summary: text.replace(/\s+/g, ' ').slice(0, 320),
        meals,
        places: Array.from(allLocations).slice(0, 5),
        highlights: [],
      });

      exactQuotes.push({
        date,
        entryId: entry.id,
        quote: text.replace(/\s+/g, ' ').slice(0, 340),
      });
    });

    episodes.push({
      id: `episode:${slug}:${startDate}`,
      title: group.title,
      slug,
      kind: 'trip',
      startDate,
      endDate,
      dayCount,
      entryIds: sorted.map((e) => e.id),
      companions: Array.from(allCompanions),
      locations: Array.from(allLocations).slice(0, 12),
      stayedAt: Array.from(allStays),
      meals: Array.from(allMeals),
      reason,
      chapters: chapters.sort((a, b) => a.dayNumber - b.dayNumber || a.date.localeCompare(b.date)),
      exactQuotes,
    });
  }

  return episodes.sort((a, b) => b.startDate.localeCompare(a.startDate));
}

export function runConsolidationAnalysis(params: {
  entries: MemoryEntryRecord[];
  claims: AtomicClaim[];
  arcsCount: number;
}): ConsolidationReport {
  const { canonicalEntries, duplicateGroups, duplicateEntryIds } = deduplicateEntries(params.entries);
  const episodes = buildCanonicalEpisodes(canonicalEntries, params.claims);
  return {
    totalRawEntries: params.entries.length,
    uniqueCanonicalEntries: canonicalEntries.length,
    duplicateCount: duplicateEntryIds.size,
    duplicateGroups,
    episodes,
    claimsCount: params.claims.length,
    arcsCount: params.arcsCount,
  };
}
