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

export interface ClientMeetingBrief {
  id: string;
  clientName: string;
  entityId?: string;
  roleOrOrg?: string;
  totalNotes: number;
  firstSeenDate: string;
  lastSeenDate: string;
  nextMeeting: UpcomingPlanItem | null;
  lastDiscussed: {
    date: string;
    summary: string;
    quote: string;
    entryId: string;
  } | null;
  openPromises: BriefPromise[];
  whatChanged: BriefChange[];
  receipts: BriefReceipt[];
}

export interface ClientBriefsPayload {
  briefs: ClientMeetingBrief[];
  upcomingMeetings: UpcomingPlanItem[];
  totalClients: number;
  totalOpenPromises: number;
  generatedAt: string;
}

const SKIP_CLIENT_NAMES = new Set([
  'the', 'this', 'that', 'today', 'yesterday', 'tomorrow', 'monday', 'tuesday',
  'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february',
  'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october',
  'november', 'december', 'me', 'myself', 'i', 'parents', 'family', 'friends',
  'team', 'everyone', 'someone', 'anyone', 'client', 'clients', 'meeting', 'call',
  'zoom', 'google', 'meet', 'slack', 'email', 'notes', 'note', 'update', 'review',
  'morning', 'evening', 'night', 'afternoon', 'week', 'month', 'year', 'day',
  'breakfast', 'lunch', 'dinner', 'coffee', 'gym', 'office', 'home', 'work',
  'career', 'finance', 'health', 'fitness', 'travel', 'mindset', 'people',
  'career & projects', 'body & habits', 'travel & places', 'people & relationships',
  'finance & goals', 'mindset & beliefs', 'food & dining', 'media & culture',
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

/**
 * Deterministically extracts client/person names from call notes when entities
 * haven't been created yet (zero LLM / zero API keys required).
 */
function extractMentionedPeopleFromText(text: string, userNameLower: string): string[] {
  const found = new Map<string, string>();

  const patterns: RegExp[] = [
    /\b(?:call|sync|session|meeting|chat|check-in|checkin|1:1|coaching|catchup|catch-up|review|interview|intro|demo)\s+with\s+([A-Z][a-z]{1,18}(?:\s+[A-Z][a-z]{1,18})?)/g,
    /\b(?:met|spoke|talked|chatted|emailed|messaged|debriefed)\s+(?:with\s+)?([A-Z][a-z]{1,18}(?:\s+[A-Z][a-z]{1,18})?)/g,
    /\b(?:client|founder|ceo|vp|candidate|coachee|advisor|mentor|partner)\s*[:\-–]?\s+([A-Z][a-z]{1,18}(?:\s+[A-Z][a-z]{1,18})?)/g,
    /^([A-Z][a-z]{1,18}(?:\s+[A-Z][a-z]{1,18})?)\s*(?:\([^)]+\))?\s*[:\-–—]\s+/gm,
  ];

  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const candidate = (m[1] || '').trim();
      const lower = candidate.toLowerCase();
      const firstWord = lower.split(/\s+/)[0];
      if (
        candidate.length < 2 ||
        lower === userNameLower ||
        SKIP_CLIENT_NAMES.has(lower) ||
        SKIP_CLIENT_NAMES.has(firstWord)
      ) {
        continue;
      }
      if (!found.has(lower)) {
        found.set(lower, candidate);
      }
    }
  }

  return Array.from(found.values());
}

function extractRoleOrOrg(text: string, clientName: string): string | undefined {
  const esc = escapeRegExp(clientName);
  const paren = text.match(new RegExp(`${esc}\\s*\\(([^)]{2,45})\\)`, 'i'));
  if (paren) return paren[1].trim();
  const title = text.match(
    new RegExp(`${esc}(?:,\\s*|\\s+is\\s+(?:the\\s+|a\\s+)?|\\s+from\\s+|\\s+at\\s+)([A-Za-z0-9 &.,'-]{2,42})(?=[.!?\n]|\\s+(?:and|who|wants|said|asked|mentioned|confirmed)\\b|$)`, 'i')
  );
  if (title) return title[1].trim();
  return undefined;
}

const PROMISE_YOU_RE =
  /\b(?:i\s+(?:will|need\s+to|should|promised\s+to|agreed\s+to|committed\s+to|have\s+to|must|owe|'ll)|promised\s+to|follow\s+up\s+(?:with|on)|send\s+(?:her|him|them|[A-Z][a-z]+)|share\s+(?:the|my|a)|prepare\s+(?:the|a)|action\s+item\s*:)\b/i;

const PROMISE_CLIENT_RE =
  /\b(?:(?:she|he|they|[A-Z][a-z]+)\s+(?:will|promised\s+to|agreed\s+to|committed\s+to|is\s+going\s+to|needs\s+to)|waiting\s+on\s+(?:her|him|them|[A-Z][a-z]+))\b/i;

const FULFILLED_RE =
  /\b(?:sent|shared|delivered|completed|finished|done|resolved|closed|signed|received|hired|shipped|booked|paid|submitted)\b/i;

function extractCoreActionTokens(sentence: string): string[] {
  const stop = new Set([
    'will', 'need', 'promised', 'agreed', 'committed', 'should', 'must', 'have',
    'that', 'this', 'with', 'from', 'them', 'next', 'week', 'before', 'after',
    'call', 'meeting', 'send', 'share', 'follow', 'item', 'action', 'today', 'tomorrow',
  ]);
  return sentence
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w))
    .slice(0, 6);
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
    re: /\b(?:arr|mrr|revenue)\s*(?:is|at|hit|reached|grew\s+to|dropped\s+to|now|:|=)?\s*(\$?\d+(?:[.,]\d+)?\s*(?:k|m|b|lpa|cr|usd)?)\b/i,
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

function extractClientChanges(
  sortedEntries: Array<{ id: string; date: string; raw_text: string }>
): BriefChange[] {
  const byMetric = new Map<string, ExtractedMetricPoint[]>();

  for (const entry of sortedEntries) {
    const sentences = entry.raw_text.split(/(?<=[.!?])\s+|\n+/);
    for (const s of sentences) {
      const trimmed = s.trim();
      if (trimmed.length < 6) continue;
      for (const spec of METRIC_PATTERNS) {
        const m = trimmed.match(spec.re);
        if (!m || !m[1]) continue;
        const rawVal = m[2] ? `${m[1].trim()} ${m[2].trim()}` : m[1].trim();
        const numVal = parseNumericMetric(rawVal);
        const list = byMetric.get(spec.key) || [];
        list.push({
          metricKey: spec.key,
          metricLabel: spec.label,
          rawValue: spec.unit && !/[a-z%]/i.test(rawVal) ? `${rawVal} ${spec.unit}` : rawVal,
          numericValue: numVal ?? undefined,
          unit: spec.unit,
          date: entry.date,
          entryId: entry.id,
          quote: trimmed.slice(0, 200),
        });
        byMetric.set(spec.key, list);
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
      const diff = latest.numericValue - first.numericValue;
      const sign = diff > 0 ? '+' : '';
      if (Math.abs(diff) >= 1000 && Math.abs(diff) % 1000 === 0) {
        deltaLabel = `${sign}${diff / 1000}k`;
      } else {
        deltaLabel = `${sign}${Number(diff.toFixed(2))}`;
      }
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
 * Builds receipt-backed Confidential Pre-Call Client Briefs from raw entries + entities.
 * Works 100% deterministically (zero LLM API keys required) on both Cloud and Local IndexedDB.
 */
export function buildClientMeetingBriefs(params: {
  entries: MemoryEntryRecord[];
  entities?: MemoryEntityRecord[];
  facts?: MemoryFactRecord[];
  userName?: string;
  referenceDate?: Date;
}): ClientBriefsPayload {
  const refDate = params.referenceDate || new Date();
  const userNameLower = (params.userName || 'Me').trim().toLowerCase();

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
    { name: string; entityId?: string; roleOrOrg?: string; aliases: string[] }
  >();

  for (const ent of params.entities || []) {
    if (!ent?.name) continue;
    if (ent.props?.is_user || ent.props?.is_domain_hub || ent.props?.is_category) continue;
    const typeLower = String(ent.type || '').toLowerCase();
    if (!['person', 'org', 'organization', 'client', 'company'].includes(typeLower)) continue;
    const lower = ent.name.trim().toLowerCase();
    if (lower === userNameLower || SKIP_CLIENT_NAMES.has(lower) || lower.length < 2) continue;
    clientPool.set(lower, {
      name: ent.name.trim(),
      entityId: ent.id,
      roleOrOrg: ent.summary ? ent.summary.slice(0, 72) : undefined,
      aliases: Array.isArray(ent.aliases) ? ent.aliases.filter(Boolean) : [],
    });
  }

  for (const entry of normalizedEntries) {
    const extracted = extractMentionedPeopleFromText(entry.raw_text, userNameLower);
    for (const name of extracted) {
      const lower = name.toLowerCase();
      // Merge single first-name into existing full-name entry if unambiguous
      const fullMatchKey = Array.from(clientPool.keys()).find(
        (k) => k === lower || k.startsWith(`${lower} `) || lower.startsWith(`${k} `)
      );
      if (fullMatchKey) {
        const existing = clientPool.get(fullMatchKey)!;
        // Prefer longer full name ("Sarah Chen" over "Sarah")
        if (name.length > existing.name.length) {
          existing.aliases = Array.from(new Set([...existing.aliases, existing.name]));
          existing.name = name;
        } else if (name.toLowerCase() !== existing.name.toLowerCase()) {
          existing.aliases = Array.from(new Set([...existing.aliases, name]));
        }
      } else {
        clientPool.set(lower, { name, aliases: [] });
      }
    }
  }

  // 2. Upcoming meetings & deadlines across all notes
  const upcomingPlans = extractUpcomingPlans({
    entries: canonicalEntries,
    todayIso: refDate.toISOString().slice(0, 10),
    horizonDays: 60,
    includeYesterday: false,
    limit: 20,
  });

  // 3. Assemble each client's receipt-backed brief
  const briefs: ClientMeetingBrief[] = [];

  for (const [, info] of clientPool.entries()) {
    const namesToMatch = Array.from(new Set([info.name, ...info.aliases])).filter((n) => n.length >= 2);
    const matched = normalizedEntries.filter((e) =>
      namesToMatch.some((n) => mentionsName(e.raw_text, n))
    );
    if (matched.length === 0) continue;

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

    const latest = matched[matched.length - 1];
    const nextMeeting =
      upcomingPlans.find((p) =>
        namesToMatch.some((n) => mentionsName(`${p.title} ${p.exactQuote}`, n))
      ) || null;

    // Extract open promises with fulfillment filtering
    const openPromises: BriefPromise[] = [];
    const seenPromises = new Set<string>();
    for (let idx = 0; idx < matched.length; idx++) {
      const entry = matched[idx];
      const laterEntries = matched.slice(idx + 1);
      const sentences = entry.raw_text.split(/(?<=[.!?])\s+|\n+/);
      for (const sentence of sentences) {
        const clean = sentence.trim();
        if (clean.length < 10) continue;
        const isYou = PROMISE_YOU_RE.test(clean);
        const isClient = !isYou && PROMISE_CLIENT_RE.test(clean);
        if (!isYou && !isClient) continue;
        if (FULFILLED_RE.test(clean) && !/\b(will|need to|promised to|still|yet|haven't)\b/i.test(clean)) {
          continue;
        }
        if (isPromiseFulfilledLater(clean, entry.date, laterEntries)) continue;

        const dedupeKey = clean.toLowerCase().slice(0, 70);
        if (seenPromises.has(dedupeKey)) continue;
        seenPromises.add(dedupeKey);

        openPromises.push({
          id: `promise:${entry.id}:${openPromises.length}`,
          entryId: entry.id,
          date: entry.date,
          owner: isYou ? 'you' : 'client',
          text: clean.slice(0, 220),
          quote: clean.slice(0, 260),
        });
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

    const firstSentence = latest.raw_text.split(/(?<=[.!?])\s+|\n+/)[0] || latest.raw_text;

    briefs.push({
      id: info.entityId || `client:${info.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      clientName: info.name,
      entityId: info.entityId,
      roleOrOrg,
      totalNotes: matched.length,
      firstSeenDate: matched[0].date,
      lastSeenDate: latest.date,
      nextMeeting,
      lastDiscussed: {
        date: latest.date,
        summary: firstSentence.slice(0, 220),
        quote: latest.raw_text.slice(0, 420),
        entryId: latest.id,
      },
      openPromises: openPromises.slice(-8).reverse(),
      whatChanged,
      receipts,
    });
  }

  // Sort: Upcoming meeting soonest first, then most recently discussed
  briefs.sort((a, b) => {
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
    totalClients: briefs.length,
    totalOpenPromises,
    generatedAt: refDate.toISOString(),
  };
}

export function formatClientBriefAsMarkdown(brief: ClientMeetingBrief): string {
  const lines: string[] = [];
  lines.push(`# Pre-Call Brief — ${brief.clientName}${brief.roleOrOrg ? ` (${brief.roleOrOrg})` : ''}`);
  if (brief.nextMeeting) {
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
    lines.push('- None detected across recorded notes.');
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
