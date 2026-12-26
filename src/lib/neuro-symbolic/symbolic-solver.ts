import { extractAtomicClaims, normalizeDateIso } from './claims';
import { buildCanonicalEpisodes, deduplicateEntries } from './consolidator';
import { extractUpcomingPlans } from './future-plans';
import { describeSelf, identityIntent, plainQuotes } from './identity';
import type {
  AtomicClaim,
  CanonicalEpisode,
  EvidenceBundle,
  EvidenceReceipt,
  LifeArc,
  MemoryEntityRecord,
  MemoryEntryRecord,
  MemoryFactRecord,
  QueryIntent,
  SymbolicAnswer,
} from './types';

const MONTHS_BY_NAME: Record<string, string> = {
  january: '01', jan: '01',
  february: '02', feb: '02',
  march: '03', mar: '03',
  april: '04', apr: '04',
  may: '05',
  june: '06', jun: '06',
  july: '07', jul: '07',
  august: '08', aug: '08',
  september: '09', sep: '09', sept: '09',
  october: '10', oct: '10',
  november: '11', nov: '11',
  december: '12', dec: '12',
};

const STOPWORDS = new Set([
  'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how',
  'many', 'much', 'long', 'was', 'were', 'did', 'does', 'have', 'has', 'had',
  'the', 'this', 'that', 'these', 'those', 'with', 'from', 'about', 'into',
  'your', 'mine', 'tell', 'show', 'give', 'remember', 'know', 'days', 'day',
  'time', 'times', 'last', 'year', 'month', 'week', 'been', 'could', 'would',
  'should', 'there', 'their', 'they', 'them', 'just', 'like', 'some', 'more',
  'current', 'currently', 'right', 'now', 'really', 'actually', 'thing', 'things',
  'over', 'between', 'during', 'ever', 'still', 'open', 'any', 'are', 'for',
  'and', 'then', 'you', 'can', 'she', 'her', 'his', 'him', 'our', 'not', 'but', 'please', 'name',
]);

function extractTerms(text: string): string[] {
  return Array.from(
    new Set(
      plainQuotes(String(text || ''))
        .toLowerCase()
        .replace(/\b(what|who|where|when|how|why|it|that|there)'?s\b/g, '$1')
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    )
  );
}

export function collectAllowedNumbersAndDates(
  receipts: EvidenceReceipt[],
  extraNumbers: Array<{ value: number; raw: string; unit?: string }> = [],
  extraDates: string[] = []
): {
  allowedNumbers: Array<{ value: number; raw: string; unit?: string }>;
  allowedDates: string[];
} {
  const nums: Array<{ value: number; raw: string; unit?: string }> = [...extraNumbers];
  const dates = new Set<string>(extraDates);

  for (const r of receipts) {
    if (r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) dates.add(r.date);
    const hay = `${r.title} ${r.quote}`;

    // Extract ISO dates
    for (const m of hay.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)) {
      dates.add(m[1]);
    }
    // Extract natural month+day dates
    for (const m of hay.matchAll(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?/gi)) {
      const mm = MONTHS_BY_NAME[m[1].toLowerCase()];
      const dd = String(Number(m[2])).padStart(2, '0');
      const yr = m[3] || r.date?.slice(0, 4) || '';
      if (mm) {
        if (yr) dates.add(`${yr}-${mm}-${dd}`);
        dates.add(`${mm}-${dd}`);
      }
    }
    // Extract numbers + optional units
    for (const m of hay.matchAll(/[$£€₹]?(\d+(?:,\d+)*(?:\.\d+)?)\s*(kg|kgs|cm|km|kms|miles|days?|hours?|hrs?|lpa|lakhs?|l|%|pm|am)?/gi)) {
      const val = parseFloat(m[1].replace(/,/g, ''));
      if (Number.isFinite(val)) {
        nums.push({
          value: val,
          raw: m[0].trim(),
          unit: m[2]?.toLowerCase(),
        });
      }
    }
  }

  return { allowedNumbers: nums, allowedDates: Array.from(dates) };
}

export function classifyQueryIntent(query: string): QueryIntent {
  const q = query.trim();
  const lower = q.toLowerCase();

  if (
    /^\s*(?:can you |could you |please )?(?:write|generate|create|debug|fix)\s+(?:some\s+)?code(?:\s+for me)?\s*[?.!]*\s*$/i.test(
      q
    )
  ) {
    return 'out_of_scope_coding';
  }
  const identity = identityIntent(q);
  if (identity) return identity;
  if (/\b(how many days|how long was|duration of|days long)\b/i.test(lower)) {
    return 'duration_count';
  }
  if (/\b(how many times|how often|how many workouts|how many runs|count of|total workouts|total runs)\b/i.test(lower)) {
    return 'frequency_count';
  }
  if (
    /\b(how has my|how did my|evolved|changed over|progression|trajectory|timeline of my|over the last \d+)\b/i.test(
      lower
    )
  ) {
    if (/\b(view|belief|opinion|mind|think|5\s*am|sleep|wake)\b/i.test(lower)) {
      return 'belief_reversal';
    }
    return 'timeline_evolution';
  }
  if (/\b(contradict|changed my mind|used to think|reversal)\b/i.test(lower)) {
    return 'belief_reversal';
  }
  if (/\b(what did (?:i|we) (?:eat|have|do)|breakfast|lunch|dinner)\b/i.test(lower) && /\b(day\s*\d|first day|second day|third day|fourth day|morning|evening)\b/i.test(lower)) {
    return 'episode_day_detail';
  }
  if (/\b(who came|who went|who joined|who was with me|companions)\b/i.test(lower)) {
    return 'companions_or_people';
  }
  if (/\b(promise|promises|open loops?|need to do|owed|owe|unfinished|todo|upcoming|coming up|plans|birthdays|(next|soon).*birthday|birthday.*soon|scheduled)\b/i.test(lower)) {
    return 'open_loops';
  }
  if (/\b(what is my (?:current |latest )?(?:weight|salary|ctc|savings|role|job|employer|height|goal weight|fitness goal))\b/i.test(lower)) {
    return 'latest_stat';
  }
  if (/\b(why did i|reason (?:i|for))\b/i.test(lower)) {
    return 'reason_why';
  }
  return 'general_recall';
}

function findMatchingEpisode(query: string, episodes: CanonicalEpisode[]): CanonicalEpisode | null {
  const lower = query.toLowerCase();
  let best: { ep: CanonicalEpisode; score: number } | null = null;
  for (const ep of episodes) {
    const titleWords = ep.title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3 && w !== 'trip');
    let score = 0;
    for (const w of titleWords) {
      if (lower.includes(w)) score += 3;
    }
    for (const loc of ep.locations) {
      if (loc.length >= 3 && lower.includes(loc.toLowerCase())) score += 1.5;
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { ep, score };
    }
  }
  return best?.ep || null;
}

function parseMonthFilter(query: string): { monthMm: string; monthLabel: string } | null {
  const lower = query.toLowerCase();
  for (const [word, mm] of Object.entries(MONTHS_BY_NAME)) {
    const re = new RegExp(`\\bin\\s+${word}\\b|\\b${word}\\s+\\d{4}\\b`, 'i');
    if (re.test(lower)) {
      const label = word.charAt(0).toUpperCase() + word.slice(1);
      return { monthMm: mm, monthLabel: label };
    }
  }
  return null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholeTerm(lowerText: string, term: string): boolean {
  if (!term) return false;
  if (term.length <= 4) {
    return new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i').test(lowerText);
  }
  return new RegExp(`\\b${escapeRegExp(term)}`, 'i').test(lowerText);
}

function extractQueryProperNouns(query: string): string[] {
  // Capture mid-sentence capitalized tokens (names, cities, brands) excluding common words & "I"
  const skip = new Set([
    'I', 'What', 'When', 'Where', 'Which', 'Who', 'Why', 'How', 'Did', 'Does',
    'Have', 'Has', 'Was', 'Were', 'Can', 'Could', 'Would', 'Should', 'Tell',
    'Show', 'Give', 'Day', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday',
    'Saturday', 'Sunday', 'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December', 'Indian',
  ]);
  const out: string[] = [];
  const tokens = query.replace(/[^A-Za-z0-9\s'-]/g, ' ').split(/\s+/);
  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (/^[A-Z][a-z]{2,20}$/.test(tok) && !skip.has(tok)) {
      out.push(tok.toLowerCase());
    }
  }
  return Array.from(new Set(out));
}

function scoreEntryRelevance(query: string, terms: string[], entry: MemoryEntryRecord): number {
  const lower = String(entry.raw_text || '').toLowerCase();
  if (!lower) return 0;

  // If the question explicitly names a specific place/person/brand (e.g. Tokyo, Paris, Ferrari,
  // Bitcoin, Bali), require that at least one named proper noun actually appears in the memory.
  const properNouns = extractQueryProperNouns(query);
  if (properNouns.length > 0 && !properNouns.some((pn) => hasWholeTerm(lower, pn))) {
    return 0;
  }

  let score = 0;
  let matchedCount = 0;
  for (const t of terms) {
    if (hasWholeTerm(lower, t)) {
      matchedCount++;
      score += t.length >= 5 ? 0.35 : 0.2;
      if (hasWholeTerm(lower.slice(0, 220), t)) score += 0.1;
    }
  }
  if (terms.length > 0 && matchedCount === 0) return 0;
  if (terms.length >= 3 && matchedCount < 2) return 0;
  const coverage = terms.length > 0 ? matchedCount / terms.length : 0;
  return Math.min(1, score * 0.55 + coverage * 0.55);
}

/**
 * Deterministic Neuro-Symbolic Solver + Hard Abstention Gate + 0-MB Evidence Composer.
 * Works 100% offline with ZERO API keys and ZERO LLM required.
 */
export function solveQuerySymbolically(params: {
  query: string;
  entries: MemoryEntryRecord[];
  entities?: MemoryEntityRecord[];
  facts?: MemoryFactRecord[];
  userName?: string;
  speakAsMe?: boolean;
  precomputed?: {
    canonicalEntries: MemoryEntryRecord[];
    claims: AtomicClaim[];
    arcs: LifeArc[];
    episodes: CanonicalEpisode[];
  };
}): SymbolicAnswer {
  const userName = (params.userName || 'Me').trim();
  const speakAsMe = params.speakAsMe ?? true;
  const query = params.query.trim();
  const intent = classifyQueryIntent(query);
  const terms = extractTerms(query);

  const canonicalEntries =
    params.precomputed?.canonicalEntries || deduplicateEntries(params.entries || []).canonicalEntries;
  const { claims, arcs } = params.precomputed
    ? { claims: params.precomputed.claims, arcs: params.precomputed.arcs }
    : extractAtomicClaims({
        entries: canonicalEntries,
        facts: params.facts,
        entities: params.entities,
        userName,
      });
  const episodes =
    params.precomputed?.episodes || buildCanonicalEpisodes(canonicalEntries, claims);

  const buildBundle = (
    receipts: EvidenceReceipt[],
    confidence: number,
    matchedClaims: AtomicClaim[] = [],
    matchedEpisodes: CanonicalEpisode[] = [],
    matchedArcs: LifeArc[] = [],
    extraNumbers: Array<{ value: number; raw: string; unit?: string }> = [],
    extraDates: string[] = []
  ): EvidenceBundle => {
    const { allowedNumbers, allowedDates } = collectAllowedNumbersAndDates(
      receipts,
      extraNumbers,
      extraDates
    );
    return {
      query,
      confidence: Number(Math.max(0, Math.min(1, confidence)).toFixed(2)),
      receipts: receipts.slice(0, 8),
      matchedClaims,
      matchedEpisodes,
      matchedArcs,
      allowedNumbers,
      allowedDates,
    };
  };

  // =========================================================================
  // 0. OUT-OF-SCOPE GENERIC CODING REQUEST
  // =========================================================================
  if (intent === 'out_of_scope_coding') {
    const employerClaim = [...claims].reverse().find((c) => c.predicate === 'employer');
    const roleClaim = [...claims].reverse().find((c) => c.predicate === 'role');
    const bg =
      roleClaim && employerClaim
        ? ` I know your background as ${roleClaim.value} at ${employerClaim.value}, so I can recall your projects or past architecture decisions.`
        : '';
    return {
      solved: true,
      intent,
      abstained: false,
      confidence: 1.0,
      answer: `${
        speakAsMe ? "I'm my Exocortex memory brain" : `I'm ${userName}'s Exocortex memory brain`
      } — built for grounded personal recall and reflection, not general code generation.${bg} For writing code with your memory attached, pair Exocortex with Claude or Cursor via MCP (\`npm run mcp\`).`,
      evidence: buildBundle([], 1.0),
    };
  }

  // =========================================================================
  // 0b. WHO THE PERSON IS ("what's my name?", "who am I?")
  // =========================================================================
  if (intent === 'identity_name' || intent === 'identity_overview') {
    const self = describeSelf(canonicalEntries, claims, userName);
    const my = speakAsMe ? 'My' : 'Your';
    const nameLine = self.name ? `${my} name is **${self.name}**.` : '';
    const found = intent === 'identity_name' ? Boolean(self.name) : Boolean(self.name || self.work || self.lines.length);
    if (!found) {
      return {
        solved: true,
        intent,
        abstained: true,
        confidence: 0,
        answer:
          intent === 'identity_name'
            ? 'You haven’t told me your name yet. Write “My name is …” and I’ll remember it.'
            : 'You haven’t written anything about yourself yet. Start with your name, where you grew up and who matters to you.',
        evidence: buildBundle([], 0),
      };
    }
    if (intent === 'identity_name') {
      const receipts = self.receipts.filter((r) => r.title === 'Your name');
      return { solved: true, intent, abstained: false, confidence: 0.99, answer: nameLine, evidence: buildBundle(receipts, 0.99) };
    }
    const parts = [nameLine, self.work ? `${speakAsMe ? 'I work' : 'You work'} as ${self.work}.` : ''].filter(Boolean);
    const own = self.lines.length
      ? `In ${speakAsMe ? 'my' : 'your'} own words:\n${self.lines.map((r) => `• [${r.date}] ${r.quote}`).join('\n')}`
      : '';
    return {
      solved: true,
      intent,
      abstained: false,
      confidence: 0.95,
      answer: [parts.join(' '), own].filter(Boolean).join('\n\n'),
      evidence: buildBundle(self.receipts, 0.95),
    };
  }

  // =========================================================================
  // 1. DURATION COUNT ("how many days was my Gokarna / Ooty trip?")
  // =========================================================================
  if (intent === 'duration_count') {
    const ep = findMatchingEpisode(query, episodes);
    if (ep) {
      const receipts: EvidenceReceipt[] = ep.exactQuotes.slice(0, 3).map((q, i) => ({
        id: `ep-q-${i}`,
        date: q.date,
        title: ep.title,
        quote: q.quote,
        sourceEntryId: q.entryId,
        kind: 'episode',
        relevance: 0.98,
      }));
      const answer = `${speakAsMe ? 'My' : 'Your'} ${ep.title} lasted **${ep.dayCount} ${
        ep.dayCount === 1 ? 'day' : 'days'
      }** (${ep.startDate} to ${ep.endDate} inclusive)${
        ep.companions.length > 0 ? `, with ${ep.companions.join(' and ')}` : ''
      }.`;
      return {
        solved: true,
        intent,
        abstained: false,
        confidence: 0.99,
        answer,
        evidence: buildBundle(
          receipts,
          0.99,
          [],
          [ep],
          [],
          [{ value: ep.dayCount, raw: `${ep.dayCount} days`, unit: 'days' }],
          [ep.startDate, ep.endDate]
        ),
        computedMeta: { dayCount: ep.dayCount, startDate: ep.startDate, endDate: ep.endDate },
      };
    }

    // No matching trip/episode found -> Hard Abstention!
    return {
      solved: true,
      intent,
      abstained: true,
      confidence: 0.05,
      answer: "I haven't recorded a trip or event matching that in memory yet. Tell me the dates and I'll remember it.",
      evidence: buildBundle([], 0.05),
    };
  }

  // =========================================================================
  // 2. FREQUENCY COUNT ("how many workouts in October?", "how many times did I meet Aarav?")
  // =========================================================================
  if (intent === 'frequency_count') {
    const lower = query.toLowerCase();
    const monthFilter = parseMonthFilter(query);

    const isWorkoutQuery = /\b(workout|workouts|gym|trained|training|exercise)\b/i.test(lower);
    const isRunQuery = /\b(run|runs|running|jogged)\b/i.test(lower);

    if (isWorkoutQuery || isRunQuery) {
      const pred = isRunQuery ? 'run_logged' : 'workout_logged';
      let matching = claims.filter((c) => c.predicate === pred);
      if (monthFilter) {
        matching = matching.filter((c) => c.eventDate.slice(5, 7) === monthFilter.monthMm);
      }
      // Deduplicate by date so two notes on the same day count as 1 session unless distinct
      const byDate = new Map<string, AtomicClaim>();
      for (const c of matching) {
        if (!byDate.has(c.eventDate)) byDate.set(c.eventDate, c);
      }
      const uniqueSessions = Array.from(byDate.values()).sort((a, b) =>
        a.eventDate.localeCompare(b.eventDate)
      );

      if (uniqueSessions.length === 0) {
        return {
          solved: true,
          intent,
          abstained: true,
          confidence: 0.15,
          answer: `I haven't recorded any ${isRunQuery ? 'runs' : 'workouts'}${
            monthFilter ? ` in ${monthFilter.monthLabel}` : ''
          } yet.`,
          evidence: buildBundle([], 0.15),
        };
      }

      const receipts: EvidenceReceipt[] = uniqueSessions.slice(0, 6).map((c) => ({
        id: c.id,
        date: c.eventDate,
        title: isRunQuery ? `Run (${c.value})` : 'Workout Logged',
        quote: c.exactQuote,
        sourceEntryId: c.sourceEntryId,
        kind: 'claim',
        relevance: 0.96,
      }));

      const totalDist = isRunQuery
        ? Number(uniqueSessions.reduce((s, c) => s + (c.numericValue || 0), 0).toFixed(1))
        : null;
      const dateSpan = `${uniqueSessions[0].eventDate} to ${
        uniqueSessions[uniqueSessions.length - 1].eventDate
      }`;
      const label = isRunQuery ? 'run' : 'workout';

      const answer = `${speakAsMe ? 'I' : 'You'} logged **${uniqueSessions.length} ${label}${
        uniqueSessions.length === 1 ? '' : 's'
      }**${monthFilter ? ` in ${monthFilter.monthLabel}` : ''}${
        totalDist ? ` totaling ${totalDist} ${uniqueSessions[0].unit || 'km'}` : ''
      } (spanning ${dateSpan}).`;

      return {
        solved: true,
        intent,
        abstained: false,
        confidence: 0.98,
        answer,
        evidence: buildBundle(
          receipts,
          0.98,
          uniqueSessions,
          [],
          [],
          [
            { value: uniqueSessions.length, raw: String(uniqueSessions.length), unit: 'sessions' },
            ...(totalDist ? [{ value: totalDist, raw: `${totalDist} km`, unit: 'km' }] : []),
          ]
        ),
        computedMeta: { count: uniqueSessions.length, totalDist },
      };
    }

    // Person meeting count ("how many times did I meet Aarav?")
    const personMatch = query.match(/\b(?:meet|met|see|saw|hang\s+out\s+with|catch\s+up\s+with|call|called|talk\s+to)\s+([A-Z][a-z]{2,18})\b/i);
    if (personMatch) {
      const targetName = personMatch[1].toLowerCase();
      let interactions = claims.filter(
        (c) => c.predicate === 'interaction' && c.subject.toLowerCase() === targetName
      );
      if (monthFilter) {
        interactions = interactions.filter((c) => c.eventDate.slice(5, 7) === monthFilter.monthMm);
      }
      // Deduplicate by date
      const uniqueDates = new Map<string, AtomicClaim>();
      for (const c of interactions) {
        if (!uniqueDates.has(c.eventDate)) uniqueDates.set(c.eventDate, c);
      }
      const list = Array.from(uniqueDates.values()).sort((a, b) => a.eventDate.localeCompare(b.eventDate));

      if (list.length === 0) {
        return {
          solved: true,
          intent,
          abstained: true,
          confidence: 0.1,
          answer: `I haven't recorded meeting ${personMatch[1]}${
            monthFilter ? ` in ${monthFilter.monthLabel}` : ''
          } yet.`,
          evidence: buildBundle([], 0.1),
        };
      }

      const receipts: EvidenceReceipt[] = list.slice(0, 6).map((c) => ({
        id: c.id,
        date: c.eventDate,
        title: `Met ${c.subject}`,
        quote: c.exactQuote,
        sourceEntryId: c.sourceEntryId,
        kind: 'claim',
        relevance: 0.95,
      }));

      const dateList = list.slice(0, 5).map((c) => c.eventDate).join(', ');
      return {
        solved: true,
        intent,
        abstained: false,
        confidence: 0.97,
        answer: `${speakAsMe ? 'I' : 'You'} recorded connecting with **${list[0].subject}** **${
          list.length
        } ${list.length === 1 ? 'time' : 'times'}**${
          monthFilter ? ` in ${monthFilter.monthLabel}` : ''
        } (${dateList}${list.length > 5 ? ', …' : ''}).`,
        evidence: buildBundle(
          receipts,
          0.97,
          list,
          [],
          [],
          [{ value: list.length, raw: String(list.length), unit: 'times' }]
        ),
        computedMeta: { person: list[0].subject, count: list.length },
      };
    }
  }

  // =========================================================================
  // 3. LATEST PERSONAL STAT ("what is my current weight / salary / role / employer?")
  // =========================================================================
  if (intent === 'latest_stat') {
    const lower = query.toLowerCase();
    const targetPred =
      /\b(goal\s+weight|target\s+weight)\b/.test(lower)
        ? 'goal_weight'
        : /\bweight\b/.test(lower)
          ? 'weight'
          : /\b(salary|ctc|compensation|pay)\b/.test(lower)
            ? 'salary'
            : /\bsavings\b/.test(lower)
              ? 'savings'
              : /\b(employer|company|work at)\b/.test(lower)
                ? 'employer'
                : /\b(role|job title|position)\b/.test(lower)
                  ? 'role'
                  : /\bheight\b/.test(lower)
                    ? 'height'
                    : null;

    if (targetPred) {
      const matching = claims
        .filter((c) => c.predicate === targetPred)
        .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
      const latest = matching[matching.length - 1];
      const goalClaim =
        targetPred === 'weight'
          ? claims
              .filter((c) => c.predicate === 'goal_weight')
              .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
              .pop()
          : undefined;
      const arc = arcs.find((a) => a.key === targetPred);

      if (latest) {
        const receipts: EvidenceReceipt[] = [
          {
            id: latest.id,
            date: latest.eventDate,
            title: `Latest ${targetPred.replace(/_/g, ' ')}`,
            quote: latest.exactQuote,
            sourceEntryId: latest.sourceEntryId,
            kind: 'claim',
            relevance: 0.99,
          },
        ];
        if (goalClaim) {
          receipts.push({
            id: goalClaim.id,
            date: goalClaim.eventDate,
            title: 'Fitness goal',
            quote: goalClaim.exactQuote,
            sourceEntryId: goalClaim.sourceEntryId,
            kind: 'claim',
            relevance: 0.95,
          });
        }
        const label = targetPred.replace(/_/g, ' ');
        const arcNote =
          arc && arc.points.length >= 2
            ? ` (moved from ${arc.earliestValue} on ${arc.points[0].date}${
                typeof arc.numericDelta === 'number'
                  ? `, ${arc.numericDelta >= 0 ? '+' : ''}${arc.numericDelta}${arc.unit ? ' ' + arc.unit : ''}`
                  : ''
              })`
            : '';
        const goalNote = goalClaim ? ` Target goal: ${goalClaim.value}.` : '';

        const extraNums: Array<{ value: number; raw: string; unit?: string }> = [];
        const extraDates: string[] = [];
        if (arc && arc.points.length >= 2) {
          const earliestPt = arc.points[0];
          extraDates.push(earliestPt.date);
          if (typeof earliestPt.numericValue === 'number') {
            extraNums.push({
              value: earliestPt.numericValue,
              raw: earliestPt.value,
              unit: earliestPt.unit,
            });
          }
          if (typeof arc.numericDelta === 'number') {
            extraNums.push({
              value: Math.abs(arc.numericDelta),
              raw: `${arc.numericDelta}`,
              unit: arc.unit,
            });
          }
          receipts.push({
            id: earliestPt.claimId,
            date: earliestPt.date,
            title: `Baseline ${label}`,
            quote: earliestPt.exactQuote,
            sourceEntryId: earliestPt.sourceEntryId,
            kind: 'arc',
            relevance: 0.94,
          });
        }

        return {
          solved: true,
          intent,
          abstained: false,
          confidence: 0.98,
          answer: `${speakAsMe ? 'My' : 'Your'} latest recorded ${label} is **${latest.value}** (logged ${latest.eventDate})${arcNote}.${goalNote}`,
          evidence: buildBundle(
            receipts,
            0.98,
            [latest, ...(goalClaim ? [goalClaim] : [])],
            [],
            arc ? [arc] : [],
            extraNums,
            extraDates
          ),
          computedMeta: { predicate: targetPred, latestValue: latest.value, arcDelta: arc?.numericDelta },
        };
      }
    }
  }

  // =========================================================================
  // 4. TIMELINE EVOLUTION & BELIEF REVERSALS ("how has my weight / view on 5 AM changed?")
  // =========================================================================
  if (intent === 'timeline_evolution' || intent === 'belief_reversal') {
    const lower = query.toLowerCase();
    const matchedArc =
      arcs.find((a) => {
        if (a.key === 'weight' && /\b(weight|kg|lbs|body|fitness)\b/.test(lower)) return true;
        if (a.key === 'salary' && /\b(salary|pay|ctc|compensation|income)\b/.test(lower)) return true;
        if (a.key === 'savings' && /\b(savings|money|finances|net worth)\b/.test(lower)) return true;
        if (a.key === 'role' && /\b(role|career|job|promotion)\b/.test(lower)) return true;
        if (a.key === 'belief:sleep_routine' && /\b(5\s*am|wake|sleep|morning)\b/.test(lower)) return true;
        if (a.key === 'belief:substances' && /\b(alcohol|drinking|smoking|cigarettes)\b/.test(lower)) return true;
        if (a.key === 'belief:career_philosophy' && /\b(career|startup|job|quit)\b/.test(lower)) return true;
        return terms.some((t) => a.label.toLowerCase().includes(t) || a.summary.toLowerCase().includes(t));
      }) || null;

    if (matchedArc) {
      const receipts: EvidenceReceipt[] = matchedArc.points.map((pt) => ({
        id: pt.claimId,
        date: pt.date,
        title: `${matchedArc.label} (${pt.date})`,
        quote: pt.exactQuote,
        sourceEntryId: pt.sourceEntryId,
        kind: 'arc',
        relevance: 0.97,
      }));
      const timelineStr = matchedArc.points
        .map((pt) => `• [${pt.date}] ${matchedArc.key.startsWith('belief:') ? pt.exactQuote : pt.value}`)
        .join('\n');

      return {
        solved: true,
        intent,
        abstained: false,
        confidence: 0.97,
        answer: `${matchedArc.summary}\n\nChronological checkpoints:\n${timelineStr}`,
        evidence: buildBundle(
          receipts,
          0.97,
          [],
          [],
          [matchedArc],
          typeof matchedArc.numericDelta === 'number'
            ? [
                {
                  value: Math.abs(matchedArc.numericDelta),
                  raw: `${matchedArc.numericDelta}`,
                  unit: matchedArc.unit,
                },
              ]
            : []
        ),
        computedMeta: { arcKey: matchedArc.key, pointsCount: matchedArc.points.length, hasReversal: matchedArc.hasReversal },
      };
    }
  }

  // =========================================================================
  // 5. SPECIFIC EPISODE DAY DETAIL ("what did we eat on day 2 morning in Munnar / Ooty?")
  // =========================================================================
  if (intent === 'episode_day_detail') {
    const ep = findMatchingEpisode(query, episodes);
    if (ep) {
      const dayNumMatch = query.match(/\bday\s*(\d)\b/i);
      const wordDay = /\bfirst\s+day\b/i.test(query)
        ? 1
        : /\bsecond\s+day\b/i.test(query)
          ? 2
          : /\bthird\s+day\b/i.test(query)
            ? 3
            : /\bfourth\s+day\b/i.test(query)
              ? 4
              : null;
      const targetDay = dayNumMatch ? Number(dayNumMatch[1]) : wordDay;
      const chapter =
        (targetDay ? ep.chapters.find((ch) => ch.dayNumber === targetDay) : null) ||
        ep.chapters.find((ch) => ch.meals.length > 0) ||
        ep.chapters[0];

      if (chapter) {
        const mealText =
          chapter.meals.length > 0
            ? chapter.meals.join('; ')
            : chapter.summary;
        const receipt: EvidenceReceipt = {
          id: `ch-${chapter.entryId}`,
          date: chapter.date,
          title: `${ep.title} — Day ${chapter.dayNumber}`,
          quote: chapter.summary,
          sourceEntryId: chapter.entryId,
          kind: 'episode',
          relevance: 0.98,
        };
        return {
          solved: true,
          intent,
          abstained: false,
          confidence: 0.97,
          answer: `On Day ${chapter.dayNumber} of ${speakAsMe ? 'my' : 'your'} ${ep.title} (${chapter.date}): ${mealText}.`,
          evidence: buildBundle([receipt], 0.97, [], [ep]),
        };
      }
    }
  }

  // =========================================================================
  // 6. COMPANIONS ("who came with me to Gokarna / Ooty?")
  // =========================================================================
  if (intent === 'companions_or_people') {
    const ep = findMatchingEpisode(query, episodes);
    if (ep && ep.companions.length > 0) {
      const receipts: EvidenceReceipt[] = ep.exactQuotes.slice(0, 2).map((q, i) => ({
        id: `comp-${i}`,
        date: q.date,
        title: ep.title,
        quote: q.quote,
        sourceEntryId: q.entryId,
        kind: 'episode',
        relevance: 0.97,
      }));
      return {
        solved: true,
        intent,
        abstained: false,
        confidence: 0.97,
        answer: `${ep.companions.join(', ')} went with ${speakAsMe ? 'me' : 'you'} on the ${ep.title} (${ep.startDate} to ${ep.endDate}).`,
        evidence: buildBundle(receipts, 0.97, [], [ep]),
      };
    }
  }

  // =========================================================================
  // 7. REASON / WHY ("why did I go to Ooty with parents instead of friends?")
  // =========================================================================
  if (intent === 'reason_why') {
    const ep = findMatchingEpisode(query, episodes);
    if (ep && ep.reason) {
      const receipt: EvidenceReceipt = {
        id: `why-${ep.id}`,
        date: ep.startDate,
        title: `${ep.title} — Reason`,
        quote: ep.reason,
        kind: 'episode',
        relevance: 0.97,
      };
      return {
        solved: true,
        intent,
        abstained: false,
        confidence: 0.97,
        answer: `From ${speakAsMe ? 'my' : 'your'} recorded note (${ep.startDate}): "${ep.reason}"`,
        evidence: buildBundle([receipt], 0.97, [], [ep]),
      };
    }
  }

  // =========================================================================
  // 8. OPEN PROMISES & UPCOMING FUTURE PLANS
  // =========================================================================
  if (intent === 'open_loops') {
    const wantsUpcoming = /\b(upcoming|coming up|plans|birthdays?|scheduled)\b/i.test(query);
    const upcomingPlans = extractUpcomingPlans({
      entries: canonicalEntries,
      horizonDays: 90,
      includeYesterday: false,
      limit: 6,
    });

    if (wantsUpcoming && upcomingPlans.length > 0) {
      const receipts: EvidenceReceipt[] = upcomingPlans.map((p) => ({
        id: p.id,
        date: p.loggedDate,
        title: `Scheduled for ${p.dueDate} (${p.countdownLabel})`,
        quote: p.exactQuote,
        sourceEntryId: p.entryId,
        kind: 'entry',
        relevance: 0.98,
      }));
      return {
        solved: true,
        intent,
        abstained: false,
        confidence: 0.98,
        answer: `${speakAsMe ? 'I have' : 'You have'} **${upcomingPlans.length}** upcoming ${
          upcomingPlans.length === 1 ? 'plan' : 'plans'
        }:\n${upcomingPlans
          .map((p) => `• **${p.countdownLabel}** (${p.dueDate}): ${p.title}`)
          .join('\n')}`,
        evidence: buildBundle(
          receipts,
          0.98,
          [],
          [],
          [],
          [{ value: upcomingPlans.length, raw: String(upcomingPlans.length) }],
          upcomingPlans.map((p) => p.dueDate)
        ),
        computedMeta: { upcomingCount: upcomingPlans.length },
      };
    }

    const promises = claims.filter((c) => c.predicate === 'open_promise');
    // Filter out promises explicitly marked done in a later entry
    const allLowerText = canonicalEntries.map((e) => ({
      date: normalizeDateIso(e.event_date || e.entered_at),
      text: String(e.raw_text || '').toLowerCase(),
    }));
    const actionVerbs = new Set([
      'send', 'call', 'book', 'pay', 'buy', 'make', 'get', 'renew', 'schedule',
      'finish', 'write', 'meet', 'check', 'fix', 'find', 'start', 'stop', 'keep',
      'bring', 'take', 'give', 'plan', 'complete', 'submit', 'deliver', 'before',
      'next', 'today', 'tomorrow', 'soon', 'later', 'myself',
    ]);
    const stillOpen = promises.filter((p) => {
      const targetWords = extractTerms(p.value)
        .filter((w) => !actionVerbs.has(w))
        .slice(0, 5);
      if (targetWords.length === 0) return true;
      const requiredHits = Math.min(2, targetWords.length);
      const fulfilledLater = allLowerText.some((e) => {
        if (e.date <= p.eventDate) return false;
        if (
          !/\b(done|finished|completed|sent|paid|booked|called|bought|submitted|delivered|kept my promise|finally did|scheduled|renewed)\b/.test(
            e.text
          )
        ) {
          return false;
        }
        const hits = targetWords.filter((w) => e.text.includes(w)).length;
        return hits >= requiredHits;
      });
      return !fulfilledLater;
    });

    if (stillOpen.length === 0) {
      return {
        solved: true,
        intent,
        abstained: false,
        confidence: 0.9,
        answer: wantsUpcoming ? 'There is nothing coming up in your memories.' : 'There are no unfinished promises in your memories.',
        evidence: buildBundle([], 0.9),
      };
    }

    const receipts: EvidenceReceipt[] = stillOpen.slice(0, 6).map((p) => ({
      id: p.id,
      date: p.eventDate,
      title: 'Open Promise',
      quote: p.exactQuote,
      sourceEntryId: p.sourceEntryId,
      kind: 'claim',
      relevance: 0.95,
    }));

    return {
      solved: true,
      intent,
      abstained: false,
      confidence: 0.95,
      answer: `${speakAsMe ? 'I have' : 'You have'} **${stillOpen.length}** open ${
        stillOpen.length === 1 ? 'promise' : 'promises'
      } recorded:\n${stillOpen
        .slice(0, 6)
        .map((p) => `• [${p.eventDate}] ${p.value}`)
        .join('\n')}`,
      evidence: buildBundle(
        receipts,
        0.95,
        stillOpen,
        [],
        [],
        [{ value: stillOpen.length, raw: String(stillOpen.length) }]
      ),
      computedMeta: { openCount: stillOpen.length },
    };
  }

  // =========================================================================
  // 9. GENERAL RECALL + HARD ABSTENTION GATE
  // =========================================================================
  const scoredEntries = canonicalEntries
    .map((entry) => ({
      entry,
      score: scoreEntryRelevance(query, terms, entry),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const properNouns = extractQueryProperNouns(query);
  const scoredClaims = claims
    .map((claim) => {
      const hay = `${claim.subject} ${claim.predicate} ${claim.value} ${claim.exactQuote}`.toLowerCase();
      if (properNouns.length > 0 && !properNouns.some((pn) => hasWholeTerm(hay, pn))) {
        return { claim, score: 0 };
      }
      const hits = terms.filter((t) => hasWholeTerm(hay, t)).length;
      if (terms.length >= 3 && hits < 2) return { claim, score: 0 };
      const score = terms.length > 0 ? hits / terms.length : 0;
      return { claim, score };
    })
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const topScore = Math.max(
    scoredEntries[0]?.score || 0,
    scoredClaims[0]?.score || 0
  );

  // HARD ABSTENTION GATE:
  // If no strong lexical/claim/entity match exists for an empirical question, DO NOT GUESS!
  if (topScore < 0.45) {
    return {
      solved: true,
      intent,
      abstained: true,
      confidence: Number(topScore.toFixed(2)),
      answer:
        'I can’t find that in your memories yet.',
      evidence: buildBundle([], topScore),
    };
  }

  const receipts: EvidenceReceipt[] = [
    ...scoredClaims.slice(0, 3).map((x) => ({
      id: x.claim.id,
      date: x.claim.eventDate,
      title: `${x.claim.subject} (${x.claim.predicate.replace(/_/g, ' ')})`,
      quote: x.claim.exactQuote,
      sourceEntryId: x.claim.sourceEntryId,
      kind: 'claim' as const,
      relevance: x.score,
    })),
    ...scoredEntries.slice(0, 4).map((x) => ({
      id: `entry:${x.entry.id}`,
      date: normalizeDateIso(x.entry.event_date || x.entry.entered_at),
      title: 'Recorded Memory',
      quote: String(x.entry.raw_text || '').replace(/\s+/g, ' ').slice(0, 320),
      sourceEntryId: x.entry.id,
      kind: 'entry' as const,
      relevance: x.score,
    })),
  ];

  // Deterministic Evidence Composer reply (0 MB, 0 API keys, 0% hallucination!)
  const topLines = receipts.slice(0, 3).map((r) => `• [${r.date}] ${r.quote}`);
  const composed = `From ${speakAsMe ? 'my' : 'your'} memories:\n${topLines.join('\n')}`;

  return {
    solved: false, // Allows OS-native / local MLX / cloud phraser to polish prose — guarded by Fact-Verifier Shield!
    intent,
    abstained: false,
    confidence: Number(Math.max(0.45, topScore).toFixed(2)),
    answer: composed,
    evidence: buildBundle(
      receipts,
      Math.max(0.45, topScore),
      scoredClaims.map((x) => x.claim)
    ),
  };
}
