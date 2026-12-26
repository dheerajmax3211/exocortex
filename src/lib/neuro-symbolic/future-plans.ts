import type { MemoryEntryRecord } from './types';

export type UpcomingPlanStatus = 'today' | 'tomorrow' | 'upcoming' | 'yesterday';

export interface UpcomingPlanItem {
  id: string;
  entryId: string;
  title: string;
  exactQuote: string;
  loggedDate: string; // YYYY-MM-DD when the user wrote the note
  dueDate: string; // YYYY-MM-DD resolved target date
  daysUntil: number; // 0 = today, 1 = tomorrow, >1 = future, -1 = yesterday
  status: UpcomingPlanStatus;
  countdownLabel: string;
  kind: 'birthday' | 'travel' | 'appointment' | 'meeting' | 'deadline' | 'plan';
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addDays(baseIso: string, deltaDays: number): string {
  const d = new Date(`${baseIso.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(d.getTime())) return baseIso.slice(0, 10);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function addMonths(baseIso: string, deltaMonths: number): string {
  const d = new Date(`${baseIso.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(d.getTime())) return baseIso.slice(0, 10);
  d.setUTCMonth(d.getUTCMonth() + deltaMonths);
  return d.toISOString().slice(0, 10);
}

function diffDays(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${toIso.slice(0, 10)}T12:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

function nextWeekdayIso(baseIso: string, targetDow: number, forceNextWeek: boolean): string {
  const d = new Date(`${baseIso.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(d.getTime())) return baseIso.slice(0, 10);
  const currentDow = d.getUTCDay();
  let offset = (targetDow - currentDow + 7) % 7;
  if (offset === 0) offset = 7;
  if (forceNextWeek && offset < 7 && currentDow <= targetDow) {
    // "next Monday" when today is Friday is already next week (offset = 3);
    // "next Friday" when today is Monday (offset = 4) usually means the upcoming or following Friday — keep upcoming if <= 7d
  }
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function classifyPlanKind(sentence: string): UpcomingPlanItem['kind'] {
  const l = sentence.toLowerCase();
  if (/\b(birthday|bday|b'day|anniversary|wedding)\b/.test(l)) return 'birthday';
  if (/\b(flight|trip|train|vacation|hotel|travel|drive to|driving to|going to)\b/.test(l)) return 'travel';
  if (/\b(dentist|doctor|hospital|appointment|checkup|interview|exam)\b/.test(l)) return 'appointment';
  if (/\b(meet|meeting|dinner|lunch|coffee|party|call|catch up)\b/.test(l)) return 'meeting';
  if (/\b(deadline|due|submit|launch|release|bill|renew|pay)\b/.test(l)) return 'deadline';
  return 'plan';
}

const FUTURE_INTENT_CUE_RE =
  /\b(coming up|upcoming|birthday|bday|anniversary|wedding|appointment|flight|interview|exam|deadline|due|scheduled|remind|plan(?:ning)?\s+to|going\s+to|will\s+(?:be|go|meet|have|fly|drive|celebrate)|have\s+(?:a|an|my)|meeting\s+|trip\s+|check-?in\s+(?:on|in)|call\s+(?:on|in)|sync\s+(?:on|in)|session\s+(?:on|in)|follow-?up\s+(?:on|in)|next\s+(?:week|month|call|sync|check-?in|session|meeting|review|catch-?up|catchup|1:1|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|tomorrow|day\s+after\s+tomorrow|in\s+\d+\s+(?:days?|weeks?|months?))\b/i;

const PAST_ONLY_RE =
  /\b(was|were|went|had|met|did|completed|finished|visited|drove|flew|years?\s+ago|months?\s+ago|days?\s+ago|yesterday|last\s+(?:week|month|year))\b/i;

/**
 * Resolves a future target date (YYYY-MM-DD) from a single sentence relative to the date
 * the user logged the memory (`anchorIso`). Returns null if the sentence is not a future plan.
 */
export function resolveFutureDateFromSentence(
  sentence: string,
  anchorIso: string
): string | null {
  const s = sentence.trim();
  if (s.length < 6) return null;
  if (!FUTURE_INTENT_CUE_RE.test(s)) return null;

  // 1. "day after tomorrow"
  if (/\bday\s+after\s+tomorrow\b/i.test(s)) {
    return addDays(anchorIso, 2);
  }

  // 2. "tomorrow"
  if (/\btomorrow\b/i.test(s)) {
    return addDays(anchorIso, 1);
  }

  // 3. Relative N days / weeks / months ("in 4 days", "4 days from now", "in 2 weeks", "after 5 days")
  const relDays =
    s.match(/\b(?:in|after)\s+(\d{1,3})\s+days?\b/i) ||
    s.match(/\b(\d{1,3})\s+days?\s+(?:from\s+now|later|away)\b/i);
  if (relDays) {
    const n = Number(relDays[1]);
    if (n >= 1 && n <= 365) return addDays(anchorIso, n);
  }

  const relWeeks =
    s.match(/\b(?:in|after)\s+(\d{1,2})\s+weeks?\b/i) ||
    s.match(/\b(\d{1,2})\s+weeks?\s+(?:from\s+now|later|away)\b/i);
  if (relWeeks) {
    const n = Number(relWeeks[1]);
    if (n >= 1 && n <= 52) return addDays(anchorIso, n * 7);
  }
  if (/\bnext\s+week\b/i.test(s)) {
    return addDays(anchorIso, 7);
  }

  const relMonths = s.match(/\b(?:in|after)\s+(\d{1,2})\s+months?\b/i);
  if (relMonths) {
    const n = Number(relMonths[1]);
    if (n >= 1 && n <= 24) return addMonths(anchorIso, n);
  }

  // 4. Explicit ISO date strictly in the future relative to anchorIso
  const isoMatch = s.match(/\b((?:20)\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch && isoMatch[1] >= anchorIso) {
    return isoMatch[1];
  }

  // 5. Explicit Month + Day ("on January 5", "Jan 15, 2027", "Dec 29") when not past-tense
  const mdMatch =
    s.match(
      /\b(?:on|by|for|until|this|coming)?\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(20\d{2}))?\b/i
    ) ||
    s.match(
      /\b(?:on|by|for)?\s*(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,?\s*(20\d{2}))?\b/i
    );

  if (mdMatch && (!PAST_ONLY_RE.test(s) || /\b(birthday|anniversary|flight|appointment|scheduled|plan|upcoming|coming up|will)\b/i.test(s))) {
    const isDayFirst = /^\d+$/.test(mdMatch[1]);
    const monthWord = (isDayFirst ? mdMatch[2] : mdMatch[1]).toLowerCase();
    const dayNum = Number(isDayFirst ? mdMatch[1] : mdMatch[2]);
    const explicitYr = mdMatch[3] ? Number(mdMatch[3]) : null;
    const m = MONTHS[monthWord];
    if (m && dayNum >= 1 && dayNum <= 31) {
      const anchorYear = Number(anchorIso.slice(0, 4));
      let candidate = `${explicitYr || anchorYear}-${pad2(m)}-${pad2(dayNum)}`;
      // Smart year rollover: logging "Jan 5" on Dec 25, 2026 means 2027-01-05!
      if (!explicitYr && candidate < anchorIso) {
        candidate = `${anchorYear + 1}-${pad2(m)}-${pad2(dayNum)}`;
      }
      if (candidate >= anchorIso) {
        return candidate;
      }
    }
  }

  // 6. Named weekday ("next Tuesday", "this Friday", "on Saturday")
  const wdMatch = s.match(
    /\b(this|next|coming|on)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i
  );
  if (wdMatch && !PAST_ONLY_RE.test(s)) {
    const dow = WEEKDAYS[wdMatch[2].toLowerCase()];
    if (typeof dow === 'number') {
      return nextWeekdayIso(anchorIso, dow, wdMatch[1].toLowerCase() === 'next');
    }
  }

  return null;
}

/**
 * Extracts all upcoming, due-today, and just-passed (yesterday) prospective future plans
 * from the user's memories relative to `todayIso`, sorted chronologically by urgency.
 */
export function extractUpcomingPlans(args: {
  entries: MemoryEntryRecord[];
  todayIso?: string;
  resolvedIds?: Set<string>;
  horizonDays?: number;
  includeYesterday?: boolean;
  limit?: number;
}): UpcomingPlanItem[] {
  const todayIso = (args.todayIso || new Date().toISOString()).slice(0, 10);
  const resolvedIds = args.resolvedIds || new Set<string>();
  const horizonDays = args.horizonDays ?? 60;
  const minDays = args.includeYesterday !== false ? -1 : 0;
  const limit = args.limit ?? 8;

  const plans: UpcomingPlanItem[] = [];
  const seenKeys = new Set<string>();

  // Process newest entries first so updated plans take priority
  const sorted = [...(args.entries || [])].sort((a, b) =>
    String(b.entered_at || b.event_date || '').localeCompare(
      String(a.entered_at || a.event_date || '')
    )
  );

  for (const entry of sorted) {
    const raw = String(entry.raw_text || '').trim();
    if (raw.length < 8) continue;
    // Anchor relative phrases ("in 4 days", "tomorrow") to when the user actually wrote the note!
    const anchorIso = (entry.entered_at || entry.event_date || todayIso).slice(0, 10);
    const sentences = raw.split(/(?<=[.!?])\s+|\n+/);

    for (const sentence of sentences) {
      const clean = sentence.replace(/\s+/g, ' ').trim();
      if (clean.length < 8 || clean.length > 260) continue;

      const dueDate = resolveFutureDateFromSentence(clean, anchorIso);
      if (!dueDate) continue;

      const daysUntil = diffDays(todayIso, dueDate);
      if (daysUntil < minDays || daysUntil > horizonDays) continue;

      const dedupeKey = `${dueDate}:${clean.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32)}`;
      const id = `plan:${entry.id.slice(0, 10)}:${dueDate}`;
      if (seenKeys.has(dedupeKey) || resolvedIds.has(id)) continue;
      seenKeys.add(dedupeKey);

      const status: UpcomingPlanStatus =
        daysUntil === 0
          ? 'today'
          : daysUntil === 1
            ? 'tomorrow'
            : daysUntil < 0
              ? 'yesterday'
              : 'upcoming';

      const countdownLabel =
        daysUntil === 0
          ? 'TODAY'
          : daysUntil === 1
            ? 'Tomorrow'
            : daysUntil < 0
              ? 'Yesterday'
              : `In ${daysUntil} days`;

      plans.push({
        id,
        entryId: entry.id,
        title: clean.slice(0, 110),
        exactQuote: clean.slice(0, 240),
        loggedDate: anchorIso,
        dueDate,
        daysUntil,
        status,
        countdownLabel,
        kind: classifyPlanKind(clean),
      });
    }
  }

  return plans
    .sort((a, b) => a.daysUntil - b.daysUntil || b.loggedDate.localeCompare(a.loggedDate))
    .slice(0, limit);
}
