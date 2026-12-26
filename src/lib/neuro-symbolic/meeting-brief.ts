import { normalizeDateIso } from './claims';
import { deduplicateEntries } from './consolidator';
import { extractUpcomingPlans, type UpcomingPlanItem } from './future-plans';
import type { MemoryEntityRecord, MemoryEntryRecord, MemoryFactRecord } from './types';

export interface BriefReceipt {
  entryId: string;
  date: string;
  quote: string;
  source?: string | null;
}

export interface BriefPromise {
  id: string;
  entryId: string;
  date: string;
  owner: 'you' | 'client' | 'shared';
  text: string;
  quote: string;
  resolved?: boolean;
  isManual?: boolean;
}

export interface BriefChange {
  metric: string;
  previousValue: string;
  previousDate: string;
  latestValue: string;
  latestDate: string;
  deltaLabel?: string;
  previousEntryId: string;
  latestEntryId: string;
  latestQuote: string;
}

export interface CalendarMeetingSummary {
  id: string;
  title: string;
  startAt: string;
  endAt?: string | null;
  attendees: Array<{ email?: string; name?: string }>;
  matchedClientName?: string | null;
}

export interface ManualPromiseRecord {
  id: string;
  clientName: string;
  owner: 'you' | 'client';
  text: string;
  date: string;
}

export interface AmbiguousNoteItem {
  entryId: string;
  date: string;
  quote: string;
  ambiguousTerm: string;
  candidateClients: string[];
}

export interface ClientMeetingBrief {
  id: string;
  clientName: string;
  entityId?: string;
  roleOrOrg?: string;
  category?: 'client' | 'work' | 'personal';
  totalNotes: number;
  firstSeenDate: string;
  lastSeenDate: string;
  nextMeeting: UpcomingPlanItem | null;
  nextCalendarMeeting?: CalendarMeetingSummary | null;
  lastDiscussed: {
    date: string;
    summary: string;
    quote: string;
    entryId: string;
  } | null;
  openPromises: BriefPromise[];
  resolvedPromises: BriefPromise[];
  whatChanged: BriefChange[];
  receipts: BriefReceipt[];
}

export interface ClientBriefsPayload {
  briefs: ClientMeetingBrief[];
  ambiguousNotes: AmbiguousNoteItem[];
  upcomingMeetings: UpcomingPlanItem[];
  calendarMeetings?: CalendarMeetingSummary[];
  totalClients: number;
  totalOpenPromises: number;
  generatedAt: string;
}

const SKIP_CLIENT_NAMES = new Set([
  'the', 'this', 'that', 'these', 'those', 'my', 'our', 'your', 'his', 'her', 'their', 'a', 'an',
  'today', 'yesterday', 'tomorrow', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday',
  'saturday', 'sunday', 'january', 'february', 'march', 'april', 'may', 'june', 'july',
  'august', 'september', 'october', 'november', 'december', 'jan', 'feb', 'mar', 'apr', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec', 'me', 'myself', 'i', 'him', 'them', 'us', 'you',
  'team', 'everyone', 'someone', 'anyone', 'nobody', 'client', 'clients', 'meeting', 'call',
  'zoom', 'google', 'meet', 'slack', 'email', 'notes', 'note', 'update', 'review', 'person',
  'morning', 'evening', 'night', 'afternoon', 'week', 'month', 'year', 'day', 'hr', 'legal',
  'breakfast', 'lunch', 'dinner', 'coffee', 'gym', 'office', 'home', 'work', 'bank', 'support',
  'vendor', 'recruiter', 'lawyer', 'accountant', 'doctor', 'dentist', 'boss', 'manager', 'friend',
  'friends', 'family', 'parents', 'career', 'finance', 'health', 'fitness', 'travel', 'mindset',
  'people', 'series', 'series a', 'series b', 'series c', 'seed', 'fund', 'fund i', 'fund ii',
  'q1', 'q2', 'q3', 'q4', 'board', 'board member', 'founder', 'ceo', 'cto', 'cfo', 'vp',
  'dr', 'mr', 'mrs', 'ms', 'prof', 'new', 'old', 'big', 'small', 'good', 'great', 'quick',
  'new york', 'san francisco', 'los angeles', 'london', 'singapore', 'bangalore',
  'bengaluru', 'mumbai', 'delhi', 'hyderabad', 'austin', 'seattle', 'boston', 'chicago',
  'india', 'usa', 'uk', 'europe', 'california', 'texas', 'dubai', 'tokyo', 'paris',
  'career & projects', 'body & habits', 'travel & places', 'people & relationships',
  'finance & goals', 'mindset & beliefs', 'food & dining', 'media & culture',
]);

const ROLE_TITLE_PREFIX_RE =
  /^(?:(Board\s+Member|Managing\s+Partner|General\s+Partner|Co-?Founder|Founder|CEO|CTO|CFO|COO|CMO|CPO|VP\s+of\s+[A-Z][a-z]+|VP\s+[A-Z][a-z]+|VP|Director|Head\s+of\s+[A-Z][a-z]+|Partner|Recruiter|Advisor|Mentor|Investor|Client|Candidate|Coachee)\s+)+((?:(?:Dr|Mr|Mrs|Ms|Prof)\.\s+)?[A-Z][a-zA-Z'-]{1,18}(?:\s+[A-Z][a-zA-Z'-]{1,18})?)$/;

const TRAILING_NOISE_WORDS = new Set([
  'about', 'regarding', 'on', 'for', 'at', 'in', 'from', 'who', 'and', 'client', 'today', 'yesterday', 'tomorrow',
]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function titleCaseWord(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function mentionsName(text: string, name: string): boolean {
  const clean = name.trim();
  if (clean.length < 2) return false;
  const re = new RegExp(`(?:^|[^a-zA-Z0-9])${escapeRegExp(clean)}(?:$|[^a-zA-Z0-9])`, 'i');
  return re.test(text);
}

function cleanCandidateName(raw: string): { name: string; inferredRole?: string } | null {
  let trimmed = raw.trim().replace(/[,:;!?]+$/, '').trim();
  if (!trimmed) return null;

  // Strip trailing non-honorific period
  if (trimmed.endsWith('.') && !/\b(?:Dr|Mr|Mrs|Ms|Prof)\.$/i.test(trimmed)) {
    trimmed = trimmed.slice(0, -1).trim();
  }

  // Strip trailing noise words (e.g. "New York client" -> "New York" -> rejected as city)
  const parts = trimmed.split(/\s+/);
  while (parts.length > 1 && TRAILING_NOISE_WORDS.has(parts[parts.length - 1].toLowerCase())) {
    parts.pop();
  }
  trimmed = parts.join(' ');

  let inferredRole: string | undefined;
  const titleMatch = trimmed.match(ROLE_TITLE_PREFIX_RE);
  if (titleMatch) {
    inferredRole = titleMatch[1].trim();
    trimmed = titleMatch[2].trim();
  }

  // Reject bare honorific ("Dr", "Mr.") without a surname
  if (/^(?:dr|mr|mrs|ms|prof)\.?$/i.test(trimmed)) {
    return null;
  }

  // Normalize honorific capitalization ("dr. mehta" -> "Dr. Mehta")
  const honorific = trimmed.match(/^(dr|mr|mrs|ms|prof)\.?\s+([a-zA-Z'-]{2,20}(?:\s+[a-zA-Z'-]{2,20})?)$/i);
  if (honorific) {
    const hon = `${titleCaseWord(honorific[1])}.`;
    const rest = honorific[2]
      .split(/\s+/)
      .map((w) => titleCaseWord(w))
      .join(' ');
    return { name: `${hon} ${rest}`, inferredRole };
  }

  const lower = trimmed.toLowerCase();
  const firstWord = lower.split(/\s+/)[0];
  if (
    trimmed.length < 2 ||
    SKIP_CLIENT_NAMES.has(lower) ||
    SKIP_CLIENT_NAMES.has(firstWord) ||
    /^(New|San|Los|North|South|East|West)\s+[A-Z]/i.test(trimmed)
  ) {
    return null;
  }

  // Normalize lowercase single names (e.g. "rajesh" -> "Rajesh")
  const normalized = trimmed
    .split(/\s+/)
    .map((w) => (w === w.toLowerCase() ? titleCaseWord(w) : w))
    .join(' ');

  return { name: normalized, inferredRole };
}

/**
 * Deterministically extracts people/contacts from natural work & personal notes
 * (zero LLM / zero API keys required). Handles honorifics ("Dr. Mehta"), titles
 * ("Board Member David"), lowercase mobile typing ("call with rajesh"), natural verbs
 * ("Spoke to Raj", "Had coffee with Elena"), and explicit "[Client: Name]" tags.
 */
export function extractMentionedPeopleFromText(
  text: string,
  userNameLower: string
): Array<{ name: string; inferredRole?: string }> {
  const found = new Map<string, { name: string; inferredRole?: string }>();

  const register = (raw: string, explicitRole?: string) => {
    const cleaned = cleanCandidateName(raw);
    if (!cleaned) return;
    const lower = cleaned.name.toLowerCase();
    if (lower === userNameLower) return;
    if (!found.has(lower)) {
      found.set(lower, {
        name: cleaned.name,
        inferredRole: explicitRole || cleaned.inferredRole,
      });
    } else if ((explicitRole || cleaned.inferredRole) && !found.get(lower)!.inferredRole) {
      found.get(lower)!.inferredRole = explicitRole || cleaned.inferredRole;
    }
  };

  // 0. Explicit manual assignment marker `[Client: Name]`
  for (const m of text.matchAll(/\[(?:Client|Person):\s*([^\]]{2,60})\]/gi)) {
    register(m[1]);
  }

  // 1. Honorifics anywhere after a contact/interaction verb ("Met with Dr. Mehta", "Saw Dr. Rao")
  for (const m of text.matchAll(
    /\b(?:with|to|saw|visited|called|emailed|texted|met)\s+((?:Dr|Mr|Mrs|Ms|Prof)\.?\s+[A-Za-z][a-zA-Z'-]{1,18}(?:\s+[A-Z][a-zA-Z'-]{1,18})?)/gi
  )) {
    register(m[1]);
  }

  // 2. Capitalized names after interaction phrases
  const CAP_PHRASE = `((?:(?:Dr|Mr|Mrs|Ms|Prof)\\.?\\s+)?[A-Z][a-zA-Z'-]{1,18}(?:\\s+[A-Z][a-zA-Z'-]{1,18}){0,3})`;

  const capPatterns: RegExp[] = [
    new RegExp(
      `\\b(?:call|sync|session|meeting|chat|check-?in|1:1|coaching|catch-?up|catchup|review|interview|intro|demo|coffee|lunch|dinner|breakfast|walk|zoom)\\s+with\\s+${CAP_PHRASE}`,
      'gi'
    ),
    new RegExp(
      `\\b(?:met|spoke|talked|chatted|emailed|messaged|texted|called|debriefed|caught\\s+up)\\s+(?:with\\s+|to\\s+)?${CAP_PHRASE}`,
      'gi'
    ),
    new RegExp(
      `\\b(?:client|founder|ceo|cto|cfo|vp|candidate|coachee|advisor|mentor|partner)\\s*[:\\-–]\\s*${CAP_PHRASE}`,
      'gi'
    ),
    new RegExp(`^([A-Z][a-z]{1,18}(?:\\s+[A-Z][a-z]{1,18})?)\\s*(?:\\([^)]+\\))?\\s*[:\\-–—]\\s+`, 'gm'),
  ];

  for (const re of capPatterns) {
    for (const m of text.matchAll(re)) {
      const rawCandidate = (m[1] || '').trim();
      const capWords: string[] = [];
      for (const tok of rawCandidate.split(/\s+/)) {
        if (/^(?:(?:Dr|Mr|Mrs|Ms|Prof)\.?|[A-Z][a-zA-Z'-]*)$/.test(tok)) {
          capWords.push(tok);
        } else {
          break;
        }
      }
      if (capWords.length === 0) continue;
      register(capWords.join(' '));
    }
  }

  // 3. Lowercase quick-typed names after explicit verbs ("call with rajesh about hiring", "spoke to priya")
  const lowerPatterns: RegExp[] = [
    /\b(?:call|sync|session|meeting|chat|check-?in|1:1|coaching|catch-?up|catchup|coffee|lunch|dinner|zoom)\s+with\s+([a-z]{3,16})(?=\s+(?:about|on|for|today|tomorrow|yesterday|who|and|regarding)\b|[.,!?\n]|$)/gi,
    /\b(?:met|spoke|talked|chatted|emailed|messaged|texted|called|caught\s+up)\s+(?:with\s+|to\s+)([a-z]{3,16})(?=\s+(?:about|on|for|today|tomorrow|yesterday|who|and|regarding)\b|[.,!?\n]|$)/gi,
  ];
  for (const re of lowerPatterns) {
    for (const m of text.matchAll(re)) {
      const word = (m[1] || '').trim();
      if (word && word === word.toLowerCase() && !SKIP_CLIENT_NAMES.has(word)) {
        register(titleCaseWord(word));
      }
    }
  }

  return Array.from(found.values());
}

function extractRoleOrOrg(text: string, clientName: string): string | undefined {
  const esc = escapeRegExp(clientName);
  const paren = text.match(new RegExp(`${esc}\\s*\\(([^)]{2,55})\\)`, 'i'));
  if (paren) return paren[1].trim();
  const aboutOrg = text.match(
    new RegExp(`${esc}\\s+(?:about|from|at)\\s+([A-Z][a-zA-Z0-9&'-]*(?:\\s+[A-Z][a-zA-Z0-9&'-]*)?)`)
  );
  if (aboutOrg) {
    const cleanOrg = aboutOrg[1].trim().replace(/[.,:;!?]+$/, '');
    if (cleanOrg && !SKIP_CLIENT_NAMES.has(cleanOrg.toLowerCase())) {
      return cleanOrg;
    }
  }
  const title = text.match(
    new RegExp(
      `${esc}(?:,\\s*|\\s+is\\s+(?:the\\s+|a\\s+)?|\\s+from\\s+|\\s+at\\s+)([A-Za-z0-9 &.,'-]{2,42})(?=[.!?\n]|\\s+(?:and|who|wants|said|asked|mentioned|confirmed)\\b|$)`,
      'i'
    )
  );
  if (title) return title[1].trim();
  return undefined;
}

const PROMISE_YOU_RE =
  /\b(?:i\s+(?:will|would|need\s+to|should|promised\s+to|agreed\s+to|committed\s+to|have\s+to|must|owe|'ll)|will\s+(?:send|share|draft|prepare|review|follow\s+up|intro|introduce|email|call)|told\s+(?:him|her|them)\s+i(?:'d|\s+would|\s+will)|promised\s+to|follow\s+up\s+(?:with|on)|send\s+(?:her|him|them|[A-Z][a-z]+)|share\s+(?:the|my|a)|prepare\s+(?:the|a)|action\s+item\s*:)\b/i;

const PROMISE_CLIENT_RE =
  /\b(?:(?:she|he|they|[A-Z][a-z]+)\s+(?:will|promised\s+to|agreed\s+to|committed\s+to|is\s+going\s+to|needs\s+to|asked\s+for)|waiting\s+on\s+(?:her|him|them|[A-Z][a-z]+))\b/i;

const FULFILLED_RE =
  /\b(?:sent|shared|delivered|completed|finished|done|resolved|closed|signed|received|hired|shipped|booked|paid|submitted|made\s+the|introduced)\b/i;

function extractCoreActionTokens(sentence: string): string[] {
  const stop = new Set([
    'will', 'would', 'told', 'need', 'promised', 'agreed', 'committed', 'should', 'must', 'have',
    'that', 'this', 'with', 'from', 'them', 'next', 'week', 'before', 'after', 'recruiter',
    'call', 'meeting', 'send', 'share', 'follow', 'item', 'action', 'today', 'tomorrow',
    'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  ]);
  return sentence
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w))
    .slice(0, 8);
}

function isPromiseFulfilledLater(
  promiseSentence: string,
  promiseDate: string,
  laterEntries: Array<{ date: string; raw_text: string }>
): boolean {
  const tokens = extractCoreActionTokens(promiseSentence);
  if (tokens.length === 0) return false;
  for (const later of laterEntries) {
    if (later.date < promiseDate) continue;
    const sentences = later.raw_text.split(/(?<=[.!?])\s+|\n+/);
    for (const s of sentences) {
      if (!FULFILLED_RE.test(s)) continue;
      const lower = s.toLowerCase();
      let hits = 0;
      for (const tok of tokens) {
        if (lower.includes(tok.slice(0, Math.max(4, tok.length - 2)))) hits++;
      }
      if (hits >= Math.min(2, tokens.length)) return true;
    }
  }
  return false;
}

interface ExtractedMetricPoint {
  metricKey: string;
  metricLabel: string;
  rawValue: string;
  numericValue?: number;
  unit?: string;
  date: string;
  entryId: string;
  quote: string;
}

const METRIC_PATTERNS: Array<{
  key: string;
  label: string;
  re: RegExp;
  unit?: string;
}> = [
  {
    key: 'arr_mrr',
    label: 'Revenue / ARR / MRR',
    re: /\b(?:arr|mrr|revenue)\s*(?:is|at|hit|reached|grew\s+to|dropped\s+to|now|to|:|=)?\s*(\$?\d+(?:[.,]\d+)?\s*(?:k|m|b|lpa|cr|usd)?)\b/i,
  },
  {
    key: 'burn',
    label: 'Monthly Burn',
    re: /\b(?:burn(?:ing)?(?:\s+rate)?)\s*(?:(?:is|was)\s+)?(?:down\s+to|up\s+to|at|now|around|:|=)?\s*(\$?\d+(?:[.,]\d+)?\s*(?:k|m)?(?:\/mo|\/month)?)\b/i,
  },
  {
    key: 'team_size',
    label: 'Team Size',
    re: /\b(?:team(?:\s+size)?|headcount|engineers|employees|reports)\s*(?:is|at|grew\s+to|now|up\s+to|down\s+to|:|=)?\s*(\d{1,4})\b/i,
    unit: 'people',
  },
  {
    key: 'runway',
    label: 'Runway',
    re: /\brunway\s*(?:is|at|now|down\s+to|extended\s+to|:|=)?\s*(\d+(?:\.\d+)?)\s*(months?|mos?)\b/i,
    unit: 'months',
  },
  {
    key: 'churn',
    label: 'Churn',
    re: /\bchurn\s*(?:is|at|now|dropped\s+to|up\s+to|:|=)?\s*(\d+(?:\.\d+)?%)\b/i,
  },
  {
    key: 'budget',
    label: 'Budget / Retainer',
    re: /\b(?:budget|retainer|deal\s+size|quote|fee)\s*(?:is|at|now|increased\s+to|set\s+at|:|=)?\s*(\$?\d+(?:,\d{3})*(?:\.\d+)?\s*(?:k|m|\/mo|\/month)?)\b/i,
  },
  {
    key: 'open_roles',
    label: 'Open Roles',
    re: /\b(?:hiring|open\s+roles?)\s*(?:for|:|=)?\s*(\d{1,3})\s*(?:roles?|engineers?|hires?|people|positions?)?\b/i,
    unit: 'roles',
  },
  {
    key: 'priority_status',
    label: 'Top Priority / Stage',
    re: /\b(?:top\s+priority|main\s+focus|stage|status)\s*(?:is|shifted\s+to|changed\s+to|now|:)\s*([^.!?\n]{4,70})/i,
  },
];

function parseNumericMetric(raw: string): number | null {
  const clean = raw.replace(/[$,\s]/g, '').toLowerCase();
  const m = clean.match(/^(\d+(?:\.\d+)?)(k|m|b|%)?/);
  if (!m) return null;
  let val = Number(m[1]);
  if (!Number.isFinite(val)) return null;
  if (m[2] === 'k') val *= 1000;
  if (m[2] === 'm') val *= 1_000_000;
  if (m[2] === 'b') val *= 1_000_000_000;
  return val;
}

function formatNumericDelta(diff: number): string {
  const sign = diff > 0 ? '+' : '';
  const abs = Math.abs(diff);
  if (abs >= 1_000_000) {
    return `${sign}${Number((diff / 1_000_000).toFixed(2))}M`;
  }
  if (abs >= 1000) {
    return `${sign}${Number((diff / 1000).toFixed(1))}k`;
  }
  return `${sign}${Number(diff.toFixed(2))}`;
}

function extractClientChanges(
  sortedEntries: Array<{ id: string; date: string; raw_text: string }>
): BriefChange[] {
  const byMetric = new Map<string, ExtractedMetricPoint[]>();

  const pushPoint = (pt: ExtractedMetricPoint) => {
    const list = byMetric.get(pt.metricKey) || [];
    list.push(pt);
    byMetric.set(pt.metricKey, list);
  };

  for (const entry of sortedEntries) {
    const sentences = entry.raw_text.split(/(?<=[.!?])\s+|\n+/);
    for (const s of sentences) {
      const trimmed = s.trim();
      if (trimmed.length < 6) continue;

      const revRange = trimmed.match(
        /\b(?:revenue|arr|mrr)\s+(?:went|grew|rose|dropped|fell|jumped|moved)\s+from\s+(\$?\d+(?:[.,]\d+)?\s*[kmb]?)\s+to\s+(\$?\d+(?:[.,]\d+)?\s*[kmb]?)(?:\s*(?:arr|mrr))?/i
      );
      if (revRange) {
        const v1 = revRange[1].trim();
        const v2 = revRange[2].trim();
        pushPoint({
          metricKey: 'arr_mrr',
          metricLabel: 'Revenue / ARR / MRR',
          rawValue: v1,
          numericValue: parseNumericMetric(v1) ?? undefined,
          date: entry.date,
          entryId: entry.id,
          quote: trimmed.slice(0, 200),
        });
        pushPoint({
          metricKey: 'arr_mrr',
          metricLabel: 'Revenue / ARR / MRR',
          rawValue: v2,
          numericValue: parseNumericMetric(v2) ?? undefined,
          date: entry.date,
          entryId: entry.id,
          quote: trimmed.slice(0, 200),
        });
      }

      for (const spec of METRIC_PATTERNS) {
        if (spec.key === 'arr_mrr' && revRange) continue;
        const m = trimmed.match(spec.re);
        if (!m || !m[1]) continue;
        const rawVal = m[2] ? `${m[1].trim()} ${m[2].trim()}` : m[1].trim();
        const numVal = parseNumericMetric(rawVal);
        pushPoint({
          metricKey: spec.key,
          metricLabel: spec.label,
          rawValue: spec.unit && !/[a-z%]/i.test(rawVal) ? `${rawVal} ${spec.unit}` : rawVal,
          numericValue: numVal ?? undefined,
          unit: spec.unit,
          date: entry.date,
          entryId: entry.id,
          quote: trimmed.slice(0, 200),
        });
      }
    }
  }

  const changes: BriefChange[] = [];
  for (const [, points] of byMetric.entries()) {
    if (points.length < 2) continue;
    const first = points[0];
    const latest = points[points.length - 1];
    if (first.rawValue.toLowerCase() === latest.rawValue.toLowerCase()) continue;

    let deltaLabel: string | undefined;
    if (
      typeof first.numericValue === 'number' &&
      typeof latest.numericValue === 'number' &&
      first.numericValue !== latest.numericValue
    ) {
      deltaLabel = formatNumericDelta(latest.numericValue - first.numericValue);
    }

    changes.push({
      metric: first.metricLabel,
      previousValue: first.rawValue,
      previousDate: first.date,
      latestValue: latest.rawValue,
      latestDate: latest.date,
      deltaLabel,
      previousEntryId: first.entryId,
      latestEntryId: latest.entryId,
      latestQuote: latest.quote,
    });
  }

  return changes;
}

function getFirstToken(name: string): string {
  const clean = name.replace(/^(?:Dr|Mr|Mrs|Ms|Prof)\.\s+/i, '').trim();
  return clean.toLowerCase().split(/\s+/)[0] || '';
}

function isMultiWordPerson(name: string): boolean {
  const clean = name.replace(/^(?:Dr|Mr|Mrs|Ms|Prof)\.\s+/i, '').trim();
  return clean.includes(' ');
}

/**
 * Builds confidential, receipt-backed Pre-Call & People Briefs with ZERO silent
 * cross-client contamination:
 * - If 2+ people share a first name (e.g. "Sarah Chen" & "Sarah Miller"), a note
 *   mentioning only "Sarah" is NEVER merged into either person — it is surfaced in
 *   `ambiguousNotes` for 1-click user assignment.
 * - A note naming "Sarah Miller" NEVER leaks into "Sarah Chen".
 */
export function buildClientMeetingBriefs(params: {
  entries: MemoryEntryRecord[];
  entities?: MemoryEntityRecord[];
  facts?: MemoryFactRecord[];
  userName?: string;
  referenceDate?: Date;
  resolvedPromiseIds?: Set<string> | string[];
  manualNoteClients?: Record<string, string>;
  manualPromises?: ManualPromiseRecord[];
  hiddenClientNames?: Set<string> | string[];
  calendarMeetings?: CalendarMeetingSummary[];
}): ClientBriefsPayload {
  const refDate = params.referenceDate || new Date();
  const userNameLower = (params.userName || 'Me').trim().toLowerCase();
  const resolvedPromiseSet = new Set<string>(
    Array.isArray(params.resolvedPromiseIds)
      ? params.resolvedPromiseIds
      : Array.from(params.resolvedPromiseIds || [])
  );
  const hiddenClientSet = new Set<string>(
    (Array.isArray(params.hiddenClientNames)
      ? params.hiddenClientNames
      : Array.from(params.hiddenClientNames || [])
    ).map((n) => n.toLowerCase())
  );
  const manualNoteClients = params.manualNoteClients || {};
  const manualPromises = params.manualPromises || [];

  const { canonicalEntries } = deduplicateEntries(
    (params.entries || []).filter((e) => e && e.status !== 'archived')
  );

  const normalizedEntries = canonicalEntries
    .map((e) => ({
      id: e.id,
      raw_text: String(e.raw_text || '').trim(),
      date: normalizeDateIso(e.event_date || e.entered_at),
      source: e.source || null,
    }))
    .filter((e) => e.raw_text.length > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  // PASS 1: Gather ALL distinct raw candidate names BEFORE merging so we know which first names are ambiguous!
  interface RawCandidate {
    name: string;
    entityId?: string;
    roleOrOrg?: string;
    category?: 'client' | 'work' | 'personal';
    aliases: string[];
    isManualClient?: boolean;
  }

  const rawByExactLower = new Map<string, RawCandidate>();

  const addRawCandidate = (cand: {
    name: string;
    entityId?: string;
    roleOrOrg?: string;
    category?: 'client' | 'work' | 'personal';
    aliases?: string[];
    isManualClient?: boolean;
  }) => {
    const cleanName = cand.name.trim();
    const lower = cleanName.toLowerCase();
    if (
      !cleanName ||
      cleanName.length < 2 ||
      lower === userNameLower ||
      SKIP_CLIENT_NAMES.has(lower)
    ) {
      return;
    }

    const existing = rawByExactLower.get(lower);
    if (existing) {
      if (!existing.entityId && cand.entityId) existing.entityId = cand.entityId;
      if (!existing.roleOrOrg && cand.roleOrOrg) existing.roleOrOrg = cand.roleOrOrg;
      if (!existing.category && cand.category) existing.category = cand.category;
      if (cand.isManualClient) existing.isManualClient = true;
      for (const al of cand.aliases || []) {
        if (al && !existing.aliases.includes(al)) existing.aliases.push(al);
      }
    } else {
      rawByExactLower.set(lower, {
        name: cleanName,
        entityId: cand.entityId,
        roleOrOrg: cand.roleOrOrg,
        category: cand.category,
        aliases: Array.from(new Set(cand.aliases || [])),
        isManualClient: cand.isManualClient,
      });
    }
  };

  for (const ent of params.entities || []) {
    if (!ent?.name) continue;
    if (ent.props?.is_user || ent.props?.is_domain_hub || ent.props?.is_category) continue;
    const typeLower = String(ent.type || '').toLowerCase();
    if (!['person', 'org', 'organization', 'client', 'company'].includes(typeLower)) continue;
    const rawCat = ent.props?.brief_category;
    const category: 'client' | 'work' | 'personal' | undefined =
      rawCat === 'client' || rawCat === 'work' || rawCat === 'personal' ? rawCat : undefined;
    addRawCandidate({
      name: ent.name,
      entityId: ent.id,
      roleOrOrg:
        (typeof ent.props?.role_or_org === 'string' && ent.props.role_or_org) ||
        (ent.summary ? ent.summary.slice(0, 72) : undefined),
      category,
      aliases: Array.isArray(ent.aliases) ? ent.aliases.filter(Boolean) : [],
      isManualClient: Boolean(ent.props?.is_client),
    });
  }

  for (const clientName of Object.values(manualNoteClients)) {
    if (clientName) addRawCandidate({ name: clientName, isManualClient: true });
  }
  for (const mp of manualPromises) {
    if (mp.clientName) addRawCandidate({ name: mp.clientName, isManualClient: true });
  }

  for (const entry of normalizedEntries) {
    const extracted = extractMentionedPeopleFromText(entry.raw_text, userNameLower);
    for (const person of extracted) {
      addRawCandidate({
        name: person.name,
        roleOrOrg: person.inferredRole,
      });
    }
  }

  // PASS 2: Count multi-word full names per first name to detect ambiguity ("Sarah Chen" + "Sarah Miller")!
  const fullNamesByFirst = new Map<string, string[]>();
  for (const cand of rawByExactLower.values()) {
    if (!isMultiWordPerson(cand.name)) continue;
    const first = getFirstToken(cand.name);
    if (first.length < 3) continue;
    const list = fullNamesByFirst.get(first) || [];
    if (!list.includes(cand.name)) list.push(cand.name);
    fullNamesByFirst.set(first, list);
  }

  // Build final clientPool:
  // - Multi-word full names ALWAYS remain distinct records.
  // - Single-word names ("Raj") merge ONLY when there is EXACTLY ONE multi-word full name ("Raj Patel").
  // - When 2+ multi-word names share that first name ("Sarah Chen", "Sarah Miller"), single-word "Sarah"
  //   is DROPPED from clientPool and recorded as an ambiguous first name for `ambiguousNotes`!
  const ambiguousFirstNames = new Map<string, string[]>();
  for (const [first, fullList] of fullNamesByFirst.entries()) {
    if (fullList.length >= 2) {
      ambiguousFirstNames.set(first, fullList.sort());
    }
  }

  const clientPool = new Map<string, RawCandidate>();

  // First insert all multi-word names
  for (const [lower, cand] of rawByExactLower.entries()) {
    if (isMultiWordPerson(cand.name)) {
      clientPool.set(lower, { ...cand, aliases: [...cand.aliases] });
    }
  }

  // Next handle single-word names carefully
  for (const [lower, cand] of rawByExactLower.entries()) {
    if (isMultiWordPerson(cand.name)) continue;
    const first = getFirstToken(cand.name);

    // If 2+ distinct full-name people share this first name, NEVER silently merge or guess!
    if (ambiguousFirstNames.has(first) && !cand.isManualClient) {
      continue;
    }

    const uniqueFullNames = fullNamesByFirst.get(first);
    if (uniqueFullNames && uniqueFullNames.length === 1) {
      const targetKey = uniqueFullNames[0].toLowerCase();
      const target = clientPool.get(targetKey);
      if (target) {
        if (!target.aliases.includes(cand.name)) target.aliases.push(cand.name);
        if (!target.entityId && cand.entityId) target.entityId = cand.entityId;
        if (!target.roleOrOrg && cand.roleOrOrg) target.roleOrOrg = cand.roleOrOrg;
        if (cand.isManualClient) target.isManualClient = true;
        continue;
      }
    }

    clientPool.set(lower, { ...cand, aliases: [...cand.aliases] });
  }

  // Helper: determine which clients an entry belongs to WITHOUT cross-contaminating same-first-name people!
  const allFullNames = Array.from(clientPool.values())
    .filter((c) => isMultiWordPerson(c.name))
    .map((c) => c.name);

  const entryToClients = new Map<string, Set<string>>();
  const ambiguousNotes: AmbiguousNoteItem[] = [];

  for (const entry of normalizedEntries) {
    const assigned = new Set<string>();
    const manualTarget = manualNoteClients[entry.id];

    if (manualTarget) {
      const targetMatch = Array.from(clientPool.values()).find(
        (c) => c.name.toLowerCase() === manualTarget.toLowerCase()
      );
      if (targetMatch) {
        assigned.add(targetMatch.name);
        entryToClients.set(entry.id, assigned);
        continue;
      }
    }

    // Step A: Match exact multi-word full names FIRST (e.g. "Sarah Miller" or "Sarah Chen")
    const matchedFullNames: string[] = [];
    for (const fullName of allFullNames) {
      if (mentionsName(entry.raw_text, fullName)) {
        assigned.add(fullName);
        matchedFullNames.push(fullName);
      }
    }

    // Step B: Mask matched full names before checking single-word names or aliases
    // so "Sarah Miller" can NEVER trigger alias "Sarah" on "Sarah Chen"!
    let residualText = entry.raw_text;
    for (const fullName of matchedFullNames) {
      residualText = residualText.replace(
        new RegExp(`(?:^|[^a-zA-Z0-9])${escapeRegExp(fullName)}(?=$|[^a-zA-Z0-9])`, 'gi'),
        ' '
      );
    }

    // Step C: Check ambiguous first names on the residual text!
    let flaggedAmbiguous = false;
    for (const [ambigFirst, candidates] of ambiguousFirstNames.entries()) {
      if (mentionsName(residualText, ambigFirst)) {
        ambiguousNotes.push({
          entryId: entry.id,
          date: entry.date,
          quote: entry.raw_text,
          ambiguousTerm: titleCaseWord(ambigFirst),
          candidateClients: candidates,
        });
        flaggedAmbiguous = true;
        break;
      }
    }

    // Step D: Match unambiguous single-word names & unambiguous aliases on residual text
    if (!flaggedAmbiguous) {
      for (const client of clientPool.values()) {
        if (assigned.has(client.name)) continue;
        // Never allow an ambiguous first-name alias to auto-match
        const safeNames = Array.from(new Set([client.name, ...client.aliases])).filter((n) => {
          const clean = n.trim();
          if (clean.length < 2) return false;
          if (!isMultiWordPerson(clean) && ambiguousFirstNames.has(getFirstToken(clean))) {
            return false;
          }
          return true;
        });

        if (safeNames.some((n) => mentionsName(residualText, n))) {
          assigned.add(client.name);
        }
      }
    }

    entryToClients.set(entry.id, assigned);
  }

  // 2. Upcoming meetings & deadlines across all notes
  const upcomingPlans = extractUpcomingPlans({
    entries: canonicalEntries,
    todayIso: refDate.toISOString().slice(0, 10),
    horizonDays: 60,
    includeYesterday: false,
    limit: 30,
  });

  const calendarMeetings = params.calendarMeetings || [];

  // 3. Assemble each person's receipt-backed brief
  const briefs: ClientMeetingBrief[] = [];

  for (const [, info] of clientPool.entries()) {
    if (hiddenClientSet.has(info.name.toLowerCase())) continue;
    const matched = normalizedEntries.filter((e) => entryToClients.get(e.id)?.has(info.name));
    const clientManualPromises = manualPromises.filter(
      (mp) => mp.clientName.toLowerCase() === info.name.toLowerCase()
    );

    if (matched.length === 0 && !info.isManualClient && clientManualPromises.length === 0) continue;

    let roleOrOrg = info.roleOrOrg;
    for (let i = matched.length - 1; i >= 0 && !roleOrOrg; i--) {
      const foundRole = extractRoleOrOrg(matched[i].raw_text, info.name);
      if (foundRole) {
        roleOrOrg = foundRole;
        break;
      }
    }

    const matchedEntryIds = new Set(matched.map((m) => m.id));
    const latest = matched.length > 0 ? matched[matched.length - 1] : null;

    const nextMeeting =
      upcomingPlans.find(
        (p) =>
          matchedEntryIds.has(p.entryId) ||
          mentionsName(`${p.title} ${p.exactQuote}`, info.name)
      ) || null;

    const nextCalendarMeeting =
      calendarMeetings.find((ev) => {
        if (ev.matchedClientName && ev.matchedClientName.toLowerCase() === info.name.toLowerCase()) {
          return true;
        }
        const hay = `${ev.title} ${(ev.attendees || []).map((a) => `${a.name || ''} ${a.email || ''}`).join(' ')}`;
        return mentionsName(hay, info.name);
      }) || null;

    const openPromises: BriefPromise[] = [];
    const resolvedPromises: BriefPromise[] = [];
    const seenPromises = new Set<string>();

    // Manual promises added directly by user on /brief
    for (const mp of clientManualPromises) {
      const resolved = resolvedPromiseSet.has(mp.id);
      const item: BriefPromise = {
        id: mp.id,
        entryId: 'manual',
        date: mp.date,
        owner: mp.owner,
        text: mp.text,
        quote: mp.text,
        resolved,
        isManual: true,
      };
      if (resolved) resolvedPromises.push(item);
      else openPromises.push(item);
    }

    // Automatically extracted promises from receipts
    for (let idx = 0; idx < matched.length; idx++) {
      const entry = matched[idx];
      const laterEntries = matched.slice(idx + 1);
      const sentences = entry.raw_text.split(/(?<=[.!?])\s+|\n+/);
      let sIdx = 0;
      for (const sentence of sentences) {
        const clean = sentence.trim();
        sIdx++;
        if (clean.length < 10) continue;
        const isYou = PROMISE_YOU_RE.test(clean);
        const isClient = !isYou && PROMISE_CLIENT_RE.test(clean);
        if (!isYou && !isClient) continue;
        if (FULFILLED_RE.test(clean) && !/\b(will|would|need to|should|promised to|still|yet|haven't)\b/i.test(clean)) {
          continue;
        }

        const dedupeKey = clean.toLowerCase().slice(0, 70);
        if (seenPromises.has(dedupeKey)) continue;
        seenPromises.add(dedupeKey);

        const promiseId = `promise:${entry.id.slice(0, 12)}:${sIdx}`;
        const autoFulfilled = isPromiseFulfilledLater(clean, entry.date, laterEntries);
        const manuallyResolved = resolvedPromiseSet.has(promiseId);

        const item: BriefPromise = {
          id: promiseId,
          entryId: entry.id,
          date: entry.date,
          owner: isYou ? 'you' : 'client',
          text: clean.slice(0, 220),
          quote: clean.slice(0, 260),
          resolved: autoFulfilled || manuallyResolved,
        };

        if (autoFulfilled || manuallyResolved) {
          resolvedPromises.push(item);
        } else {
          openPromises.push(item);
        }
      }
    }

    const whatChanged = extractClientChanges(matched);
    const receipts: BriefReceipt[] = [...matched]
      .reverse()
      .map((e) => ({
        entryId: e.id,
        date: e.date,
        quote: e.raw_text,
        source: e.source,
      }));

    const firstSentence = latest ? latest.raw_text.split(/(?<=[.!?])\s+|\n+/)[0] || latest.raw_text : '';

    // Infer universal category ('client' | 'work' | 'personal') when not manually set
    const combinedText = `${roleOrOrg || ''} ${matched.map((m) => m.raw_text).join(' ')}`.toLowerCase();
    const inferredCategory: 'client' | 'work' | 'personal' =
      info.category ||
      (/\b(mom|dad|sister|brother|family|birthday|doctor|dr\.|dentist|gym|trip|vacation|friend)\b/.test(combinedText)
        ? 'personal'
        : /\b(arr|mrr|retainer|client|coaching|board|investor|runway|churn|deal|budget)\b/.test(combinedText)
          ? 'client'
          : /\b(work|office|job|project|colleague|coworker|manager|boss|team|company|meeting)\b/.test(combinedText)
            ? 'work'
            : 'personal');

    briefs.push({
      id: info.entityId || `client:${info.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      clientName: info.name,
      entityId: info.entityId,
      roleOrOrg,
      category: inferredCategory,
      totalNotes: matched.length,
      firstSeenDate: matched[0]?.date || refDate.toISOString().slice(0, 10),
      lastSeenDate: latest?.date || refDate.toISOString().slice(0, 10),
      nextMeeting,
      nextCalendarMeeting,
      lastDiscussed: latest
        ? {
            date: latest.date,
            summary: firstSentence.slice(0, 220),
            quote: latest.raw_text.slice(0, 420),
            entryId: latest.id,
          }
        : null,
      openPromises: openPromises.slice(-10).reverse(),
      resolvedPromises: resolvedPromises.slice(-10).reverse(),
      whatChanged,
      receipts,
    });
  }

  briefs.sort((a, b) => {
    const aHasCal = Boolean(a.nextCalendarMeeting);
    const bHasCal = Boolean(b.nextCalendarMeeting);
    if (aHasCal && !bHasCal) return -1;
    if (!aHasCal && bHasCal) return 1;
    if (aHasCal && bHasCal) {
      return String(a.nextCalendarMeeting!.startAt).localeCompare(String(b.nextCalendarMeeting!.startAt));
    }
    if (a.nextMeeting && !b.nextMeeting) return -1;
    if (!a.nextMeeting && b.nextMeeting) return 1;
    if (a.nextMeeting && b.nextMeeting) {
      return a.nextMeeting.daysUntil - b.nextMeeting.daysUntil;
    }
    return b.lastSeenDate.localeCompare(a.lastSeenDate) || b.totalNotes - a.totalNotes;
  });

  const totalOpenPromises = briefs.reduce((sum, b) => sum + b.openPromises.length, 0);

  return {
    briefs,
    ambiguousNotes,
    upcomingMeetings: upcomingPlans,
    calendarMeetings,
    totalClients: briefs.length,
    totalOpenPromises,
    generatedAt: refDate.toISOString(),
  };
}

export function formatClientBriefAsMarkdown(brief: ClientMeetingBrief): string {
  const lines: string[] = [];
  lines.push(`# Brief — ${brief.clientName}${brief.roleOrOrg ? ` (${brief.roleOrOrg})` : ''}`);
  if (brief.nextCalendarMeeting) {
    lines.push(`**Calendar Event:** ${brief.nextCalendarMeeting.title} (${brief.nextCalendarMeeting.startAt})`);
  } else if (brief.nextMeeting) {
    lines.push(`**Next Scheduled:** ${brief.nextMeeting.countdownLabel} (${brief.nextMeeting.dueDate})`);
  }
  lines.push(`**Notes on File:** ${brief.totalNotes} (${brief.firstSeenDate} → ${brief.lastSeenDate})`);
  lines.push('');

  if (brief.lastDiscussed) {
    lines.push(`## Last Discussed (${brief.lastDiscussed.date})`);
    lines.push(`> ${brief.lastDiscussed.quote}`);
    lines.push('');
  }

  lines.push(`## Open Promises (${brief.openPromises.length})`);
  if (brief.openPromises.length === 0) {
    lines.push('- None open.');
  } else {
    for (const p of brief.openPromises) {
      lines.push(`- **[${p.owner === 'you' ? 'You' : brief.clientName} · ${p.date}]** ${p.text}`);
    }
  }
  lines.push('');

  lines.push(`## What Changed (${brief.whatChanged.length})`);
  if (brief.whatChanged.length === 0) {
    lines.push('- No numeric or status shifts tracked across multiple notes yet.');
  } else {
    for (const c of brief.whatChanged) {
      lines.push(
        `- **${c.metric}:** ${c.previousValue} (${c.previousDate}) → **${c.latestValue}** (${c.latestDate})${c.deltaLabel ? ` [${c.deltaLabel}]` : ''}`
      );
    }
  }
  lines.push('');

  lines.push(`## Source Receipts (${brief.receipts.length})`);
  for (const r of brief.receipts.slice(0, 10)) {
    lines.push(`- **[${r.date}]** "${r.quote.replace(/\s+/g, ' ').slice(0, 260)}"`);
  }

  return lines.join('\n');
}
