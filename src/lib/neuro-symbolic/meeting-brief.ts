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

export interface ClientMeetingBrief {
  id: string;
  clientName: string;
  entityId?: string;
  roleOrOrg?: string;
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
  upcomingMeetings: UpcomingPlanItem[];
  calendarMeetings?: CalendarMeetingSummary[];
  totalClients: number;
  totalOpenPromises: number;
  generatedAt: string;
}

const SKIP_CLIENT_NAMES = new Set([
  'the', 'this', 'that', 'today', 'yesterday', 'tomorrow', 'monday', 'tuesday',
  'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february',
  'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october',
  'november', 'december', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep',
  'oct', 'nov', 'dec', 'me', 'myself', 'i', 'parents', 'family', 'friends',
  'team', 'everyone', 'someone', 'anyone', 'client', 'clients', 'meeting', 'call',
  'zoom', 'google', 'meet', 'slack', 'email', 'notes', 'note', 'update', 'review',
  'morning', 'evening', 'night', 'afternoon', 'week', 'month', 'year', 'day',
  'breakfast', 'lunch', 'dinner', 'coffee', 'gym', 'office', 'home', 'work',
  'career', 'finance', 'health', 'fitness', 'travel', 'mindset', 'people',
  'series', 'series a', 'series b', 'series c', 'seed', 'fund', 'fund i', 'fund ii',
  'q1', 'q2', 'q3', 'q4', 'board', 'board member', 'founder', 'ceo', 'cto', 'cfo', 'vp',
  'new york', 'san francisco', 'los angeles', 'london', 'singapore', 'bangalore',
  'bengaluru', 'mumbai', 'delhi', 'hyderabad', 'austin', 'seattle', 'boston', 'chicago',
  'india', 'usa', 'uk', 'europe', 'california', 'texas', 'dubai', 'tokyo', 'paris',
  'career & projects', 'body & habits', 'travel & places', 'people & relationships',
  'finance & goals', 'mindset & beliefs', 'food & dining', 'media & culture',
]);

const ROLE_TITLE_PREFIX_RE =
  /^(?:(Board\s+Member|Managing\s+Partner|General\s+Partner|Co-?Founder|Founder|CEO|CTO|CFO|COO|CMO|CPO|VP\s+of\s+[A-Z][a-z]+|VP\s+[A-Z][a-z]+|VP|Director|Head\s+of\s+[A-Z][a-z]+|Partner|Recruiter|Advisor|Mentor|Investor|Client|Candidate|Coachee)\s+)+([A-Z][a-z]{1,18}(?:\s+[A-Z][a-z]{1,18})?)$/;

const TRAILING_NOISE_WORDS = new Set([
  'about', 'regarding', 'on', 'for', 'at', 'in', 'from', 'who', 'and', 'client', 'today', 'yesterday',
]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mentionsName(text: string, name: string): boolean {
  const clean = name.trim();
  if (clean.length < 2) return false;
  const re = new RegExp(`(?:^|[^a-zA-Z0-9])${escapeRegExp(clean)}(?:$|[^a-zA-Z0-9])`, 'i');
  return re.test(text);
}

function cleanCandidateName(raw: string): { name: string; inferredRole?: string } | null {
  let trimmed = raw.trim().replace(/[.,:;!?]+$/, '').trim();
  if (!trimmed) return null;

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

  const lower = trimmed.toLowerCase();
  const firstWord = lower.split(/\s+/)[0];
  if (
    trimmed.length < 2 ||
    SKIP_CLIENT_NAMES.has(lower) ||
    SKIP_CLIENT_NAMES.has(firstWord) ||
    /^(New|San|Los|North|South|East|West)\s+[A-Z]/.test(trimmed)
  ) {
    return null;
  }

  return { name: trimmed, inferredRole };
}

/**
 * Deterministically extracts client/person names from natural coaching & consulting notes
 * (zero LLM / zero API keys required). Handles titles ("Board Member David"), natural verbs
 * ("Spoke to Raj", "Had coffee with Elena"), explicit "[Client: Name]" tags, and org mentions.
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
  for (const m of text.matchAll(/\[Client:\s*([^\]]{2,60})\]/gi)) {
    register(m[1]);
  }

  const CAP_PHRASE = `([A-Z][a-zA-Z'-]{1,18}(?:\\s+[A-Z][a-zA-Z'-]{1,18}){0,3})`;

  const patterns: RegExp[] = [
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

  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const rawCandidate = (m[1] || '').trim();
      // Keep only consecutive capitalized tokens (stop at lowercase words matched because of /i)
      const capWords: string[] = [];
      for (const tok of rawCandidate.split(/\s+/)) {
        if (/^[A-Z][a-zA-Z'-]*$/.test(tok)) {
          capWords.push(tok);
        } else {
          break;
        }
      }
      if (capWords.length === 0) continue;
      register(capWords.join(' '));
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
  /\b(?:i\s+(?:will|would|need\s+to|should|promised\s+to|agreed\s+to|committed\s+to|have\s+to|must|owe|'ll)|told\s+(?:him|her|them)\s+i(?:'d|\s+would|\s+will)|promised\s+to|follow\s+up\s+(?:with|on)|send\s+(?:her|him|them|[A-Z][a-z]+)|share\s+(?:the|my|a)|prepare\s+(?:the|a)|action\s+item\s*:)\b/i;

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

      // Capture explicit in-sentence revenue transition: "Revenue went from 1.2M to 1.4M ARR"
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

/**
 * Builds receipt-backed Confidential Pre-Call Client Briefs from raw entries, entities,
 * manual overrides, and optional synced calendar meetings.
 */
export function buildClientMeetingBriefs(params: {
  entries: MemoryEntryRecord[];
  entities?: MemoryEntityRecord[];
  facts?: MemoryFactRecord[];
  userName?: string;
  referenceDate?: Date;
  resolvedPromiseIds?: Set<string> | string[];
  manualNoteClients?: Record<string, string>;
  calendarMeetings?: CalendarMeetingSummary[];
}): ClientBriefsPayload {
  const refDate = params.referenceDate || new Date();
  const userNameLower = (params.userName || 'Me').trim().toLowerCase();
  const resolvedPromiseSet = new Set<string>(
    Array.isArray(params.resolvedPromiseIds)
      ? params.resolvedPromiseIds
      : Array.from(params.resolvedPromiseIds || [])
  );
  const manualNoteClients = params.manualNoteClients || {};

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

  // 1. Collect candidate client/person names from graph entities + deterministic text patterns
  const clientPool = new Map<
    string,
    {
      name: string;
      entityId?: string;
      roleOrOrg?: string;
      aliases: string[];
      isManualClient?: boolean;
    }
  >();

  const upsertClientCandidate = (cand: {
    name: string;
    entityId?: string;
    roleOrOrg?: string;
    aliases?: string[];
    isManualClient?: boolean;
  }) => {
    const cleanName = cand.name.trim();
    const lower = cleanName.toLowerCase();
    if (!cleanName || cleanName.length < 2 || lower === userNameLower || SKIP_CLIENT_NAMES.has(lower)) {
      return;
    }

    // Merge first-name ("Raj") and full-name ("Raj Patel") into a single record seamlessly
    const matchingKey = Array.from(clientPool.keys()).find((k) => {
      if (k === lower) return true;
      const existing = clientPool.get(k)!;
      const existingFirst = existing.name.toLowerCase().split(/\s+/)[0];
      const candFirst = lower.split(/\s+/)[0];
      // Merge only when one is a single first name matching the other's first name
      const oneIsSingleWord = !existing.name.includes(' ') || !cleanName.includes(' ');
      return oneIsSingleWord && existingFirst === candFirst && existingFirst.length >= 3;
    });

    if (matchingKey) {
      const existing = clientPool.get(matchingKey)!;
      if (cleanName.length > existing.name.length) {
        existing.aliases = Array.from(new Set([...existing.aliases, existing.name, ...(cand.aliases || [])]));
        existing.name = cleanName;
      } else if (cleanName.toLowerCase() !== existing.name.toLowerCase()) {
        existing.aliases = Array.from(new Set([...existing.aliases, cleanName, ...(cand.aliases || [])]));
      }
      if (!existing.entityId && cand.entityId) existing.entityId = cand.entityId;
      if (!existing.roleOrOrg && cand.roleOrOrg) existing.roleOrOrg = cand.roleOrOrg;
      if (cand.isManualClient) existing.isManualClient = true;
    } else {
      clientPool.set(lower, {
        name: cleanName,
        entityId: cand.entityId,
        roleOrOrg: cand.roleOrOrg,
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
    upsertClientCandidate({
      name: ent.name,
      entityId: ent.id,
      roleOrOrg:
        (typeof ent.props?.role_or_org === 'string' && ent.props.role_or_org) ||
        (ent.summary ? ent.summary.slice(0, 72) : undefined),
      aliases: Array.isArray(ent.aliases) ? ent.aliases.filter(Boolean) : [],
      isManualClient: Boolean(ent.props?.is_client),
    });
  }

  for (const clientName of Object.values(manualNoteClients)) {
    if (clientName) upsertClientCandidate({ name: clientName, isManualClient: true });
  }

  for (const entry of normalizedEntries) {
    const extracted = extractMentionedPeopleFromText(entry.raw_text, userNameLower);
    for (const person of extracted) {
      upsertClientCandidate({
        name: person.name,
        roleOrOrg: person.inferredRole,
      });
    }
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

  // 3. Assemble each client's receipt-backed brief
  const briefs: ClientMeetingBrief[] = [];

  for (const [, info] of clientPool.entries()) {
    const namesToMatch = Array.from(new Set([info.name, ...info.aliases])).filter((n) => n.length >= 2);
    const matched = normalizedEntries.filter((e) => {
      const manualTarget = manualNoteClients[e.id];
      if (manualTarget) {
        return namesToMatch.some((n) => n.toLowerCase() === manualTarget.toLowerCase());
      }
      return namesToMatch.some((n) => mentionsName(e.raw_text, n));
    });

    if (matched.length === 0 && !info.isManualClient) continue;

    let roleOrOrg = info.roleOrOrg;
    for (let i = matched.length - 1; i >= 0 && !roleOrOrg; i--) {
      for (const n of namesToMatch) {
        const foundRole = extractRoleOrOrg(matched[i].raw_text, n);
        if (foundRole) {
          roleOrOrg = foundRole;
          break;
        }
      }
    }

    const matchedEntryIds = new Set(matched.map((m) => m.id));
    const latest = matched.length > 0 ? matched[matched.length - 1] : null;

    // Match upcoming plans either by client name in the sentence OR by originating from this client's notes!
    const nextMeeting =
      upcomingPlans.find(
        (p) =>
          matchedEntryIds.has(p.entryId) ||
          namesToMatch.some((n) => mentionsName(`${p.title} ${p.exactQuote}`, n))
      ) || null;

    const nextCalendarMeeting =
      calendarMeetings.find((ev) => {
        if (ev.matchedClientName && namesToMatch.some((n) => n.toLowerCase() === ev.matchedClientName!.toLowerCase())) {
          return true;
        }
        const hay = `${ev.title} ${(ev.attendees || []).map((a) => `${a.name || ''} ${a.email || ''}`).join(' ')}`;
        return namesToMatch.some((n) => mentionsName(hay, n));
      }) || null;

    // Extract open & resolved promises with fulfillment + manual check-off filtering
    const openPromises: BriefPromise[] = [];
    const resolvedPromises: BriefPromise[] = [];
    const seenPromises = new Set<string>();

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

    briefs.push({
      id: info.entityId || `client:${info.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      clientName: info.name,
      entityId: info.entityId,
      roleOrOrg,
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
      openPromises: openPromises.slice(-8).reverse(),
      resolvedPromises: resolvedPromises.slice(-8).reverse(),
      whatChanged,
      receipts,
    });
  }

  // Sort: Upcoming calendar/note meeting soonest first, then most recently discussed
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
    upcomingMeetings: upcomingPlans,
    calendarMeetings,
    totalClients: briefs.length,
    totalOpenPromises,
    generatedAt: refDate.toISOString(),
  };
}

export function formatClientBriefAsMarkdown(brief: ClientMeetingBrief): string {
  const lines: string[] = [];
  lines.push(`# Pre-Call Brief — ${brief.clientName}${brief.roleOrOrg ? ` (${brief.roleOrOrg})` : ''}`);
  if (brief.nextCalendarMeeting) {
    lines.push(`**Calendar Call:** ${brief.nextCalendarMeeting.title} (${brief.nextCalendarMeeting.startAt})`);
  } else if (brief.nextMeeting) {
    lines.push(`**Next Call:** ${brief.nextMeeting.countdownLabel} (${brief.nextMeeting.dueDate})`);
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
