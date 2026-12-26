import { analyzeEmotionalAffect } from '@/lib/cognitive-memory';
import type {
  AtomicClaim,
  LifeArc,
  MemoryEntityRecord,
  MemoryEntryRecord,
  MemoryFactRecord,
} from './types';

const CURRENCY: Record<string, string> = { $: 'USD', '£': 'GBP', '€': 'EUR', '₹': 'INR' };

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

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function normalizeDateIso(raw?: string | null): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const d = new Date(s);
  if (Number.isFinite(d.getTime())) return d.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

export function parseMonthDayToIso(monthWord: string, dayNum: number, fallbackYear: number, explicitYear?: number): string | null {
  const m = MONTHS[monthWord.toLowerCase()];
  if (!m || dayNum < 1 || dayNum > 31) return null;
  const y = explicitYear && explicitYear >= 1990 && explicitYear <= 2099 ? explicitYear : fallbackYear;
  return `${y}-${pad2(m)}-${pad2(dayNum)}`;
}

export function computeInclusiveDays(startIso: string, endIso: string): number | null {
  const d1 = new Date(`${startIso}T00:00:00Z`);
  const d2 = new Date(`${endIso}T00:00:00Z`);
  if (!Number.isFinite(d1.getTime()) || !Number.isFinite(d2.getTime())) return null;
  const diff = Math.round((d2.getTime() - d1.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  return diff >= 1 && diff <= 365 ? diff : null;
}

function splitSentences(raw: string): string[] {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 10);
}

function makeClaimId(entryId: string, predicate: string, index: number): string {
  return `claim:${entryId.slice(0, 12)}:${predicate}:${index}`;
}

/**
 * Extracts deterministic, verbatim-quoted Atomic Grounded Claims from raw entries
 * and structured facts, automatically building bitemporal superseding links.
 */
export function extractAtomicClaims(params: {
  entries: MemoryEntryRecord[];
  facts?: MemoryFactRecord[];
  entities?: MemoryEntityRecord[];
  userName?: string;
}): { claims: AtomicClaim[]; arcs: LifeArc[] } {
  const userName = (params.userName || 'Me').trim();
  const claims: AtomicClaim[] = [];
  const seenKeys = new Set<string>();

  const pushClaim = (c: Omit<AtomicClaim, 'id'>) => {
    const dedupe = `${c.eventDate}|${c.subject.toLowerCase()}|${c.predicate}|${c.value.toLowerCase()}`;
    if (seenKeys.has(dedupe)) return;
    seenKeys.add(dedupe);
    claims.push({
      ...c,
      id: makeClaimId(c.sourceEntryId, c.predicate, claims.length),
    });
  };

  // Sort chronologically so superseding flows strictly forward in time
  const sortedEntries = [...(params.entries || [])].sort((a, b) =>
    normalizeDateIso(a.event_date || a.entered_at).localeCompare(
      normalizeDateIso(b.event_date || b.entered_at)
    )
  );

  for (const entry of sortedEntries) {
    const raw = String(entry.raw_text || '').trim();
    if (raw.length < 12) continue;

    const eventDate = normalizeDateIso(entry.event_date || entry.entered_at);
    const entryYear = Number(eventDate.slice(0, 4)) || new Date().getUTCFullYear();
    const sentences = splitSentences(raw);
    const affect = analyzeEmotionalAffect(raw.slice(0, 1200));

    for (const sentence of sentences) {
      const lower = sentence.toLowerCase();

      // ---------------------------------------------------------------------
      // 1. BIOMETRICS: Current Weight, Goal Weight, Height, Sleep Hours
      // ---------------------------------------------------------------------
      const weightMatch = sentence.match(
        /\b(?:i\s+weigh|weigh(?:ing|ed)?|current\s+weight(?:\s+(?:this\s+morning|today|now|currently))?(?:\s+is|\s*:)?|weight(?:\s+(?:this\s+morning|today|now|tonight|yesterday|currently))?(?:\s+is|\s+was|\s+dropped\s+to|\s+hit|\s+at|\s*:)?|body\s+weight(?:\s+(?:today|now))?(?:\s+of|\s+is)?)\s*(?:about|around|~|approx\.?)?\s*(\d{2,3}(?:\.\d)?)\s*(kg|kgs|kilograms|lbs|lb)\b/i
      );
      if (weightMatch && !/\b(goal|target|reach|reaching|want to|aiming)\b/i.test(sentence.slice(0, (weightMatch.index || 0) + 10))) {
        const num = parseFloat(weightMatch[1]);
        const unit = weightMatch[2].toLowerCase().startsWith('lb') ? 'lbs' : 'kg';
        if (num >= 35 && num <= 220) {
          pushClaim({
            category: 'biometric',
            subject: userName,
            predicate: 'weight',
            value: `${num} ${unit}`,
            numericValue: num,
            unit,
            eventDate,
            exactQuote: sentence.slice(0, 280),
            sourceEntryId: entry.id,
            emotion: affect.emotion,
            confidence: 0.94,
          });
        }
      }

      const goalWeightMatch = sentence.match(
        /\b(?:goal|target|reach(?:ing)?|get\s+to)\s+(?:weight\s+(?:of|is)\s+)?(?:around\s+|~)?(\d{2,3}(?:\.\d)?(?:\s*[-–]\s*\d{2,3}(?:\.\d)?)?)\s*(kg|kgs|lbs)\b/i
      );
      if (goalWeightMatch) {
        const firstNum = parseFloat(goalWeightMatch[1]);
        const unit = goalWeightMatch[2].toLowerCase().startsWith('lb') ? 'lbs' : 'kg';
        pushClaim({
          category: 'fitness',
          subject: userName,
          predicate: 'goal_weight',
          value: `${goalWeightMatch[1].replace(/\s+/g, '')} ${unit}`,
          numericValue: Number.isFinite(firstNum) ? firstNum : undefined,
          unit,
          eventDate,
          exactQuote: sentence.slice(0, 280),
          sourceEntryId: entry.id,
          emotion: affect.emotion,
          confidence: 0.9,
        });
      }

      const heightMatch = sentence.match(
        /\b(?:height(?:\s+is|\s*:)?|i(?:'m| am)\s+about)\s*(?:about|around|~)?\s*(\d{3}(?:\s*[-–]\s*\d{3})?)\s*cm\b/i
      );
      if (heightMatch) {
        pushClaim({
          category: 'biometric',
          subject: userName,
          predicate: 'height',
          value: `${heightMatch[1]} cm`,
          numericValue: parseFloat(heightMatch[1]),
          unit: 'cm',
          eventDate,
          exactQuote: sentence.slice(0, 240),
          sourceEntryId: entry.id,
          confidence: 0.92,
        });
      }

      const sleepMatch = sentence.match(
        /\b(?:slept|sleep(?:ing)?|got)\s+(?:only\s+|about\s+|around\s+)?(\d+(?:\.\d)?)\s*(?:hours|hrs|hr)\s*(?:of\s+sleep)?\b/i
      );
      if (sleepMatch && /\bsleep|slept\b/i.test(sentence)) {
        const hrs = parseFloat(sleepMatch[1]);
        if (hrs >= 1 && hrs <= 16) {
          pushClaim({
            category: 'biometric',
            subject: userName,
            predicate: 'sleep_hours',
            value: `${hrs} hours`,
            numericValue: hrs,
            unit: 'hours',
            eventDate,
            exactQuote: sentence.slice(0, 240),
            sourceEntryId: entry.id,
            emotion: affect.emotion,
            confidence: 0.88,
          });
        }
      }

      // ---------------------------------------------------------------------
      // 2. FITNESS: Workouts & Runs (for exact frequency counting!)
      // ---------------------------------------------------------------------
      const didWorkout =
        /\b(did\s+(?:a\s+|my\s+)?(?:(?:full|solid|quick|heavy|intense|great|good|short|long|morning|evening|brutal|\d+[- ]?min(?:ute)?)\s+){0,2}(?:gym(?:\s+workout|\s+session)?|workout|leg\s+day|push\s+day|pull\s+day|upper\s+body|lower\s+body|chest|back|strength|cardio)|went\s+to\s+(?:the\s+)?gym|finished\s+(?:my\s+|a\s+)?(?:(?:full|solid|quick|heavy|intense|great|good)\s+)?(?:gym|workout|strength\s+session|lifting\s+session)|completed\s+(?:my\s+|a\s+)?(?:gym\s+)?workout|hit\s+(?:the\s+)?gym|worked\s+out(?:\s+at\s+(?:the\s+)?gym)?|lifted\s+weights|gym\s+session\s+done|(?:morning|evening)\s+workout\s+done|logged\s+(?:a\s+)?workout|trained\s+(?:legs|back|chest|shoulders|arms|full\s+body|upper\s+body))\b/i.test(
          sentence
        ) &&
        !/\b(skipped|missed|didn't\s+go|did\s+not\s+go|haven't\s+been|stopped\s+going|want\s+to\s+go|plan\s+to\s+go|need\s+to\s+go)\b/i.test(
          sentence
        );

      if (didWorkout) {
        pushClaim({
          category: 'fitness',
          subject: userName,
          predicate: 'workout_logged',
          value: 'workout completed',
          numericValue: 1,
          unit: 'session',
          eventDate,
          exactQuote: sentence.slice(0, 260),
          sourceEntryId: entry.id,
          emotion: affect.emotion,
          confidence: 0.92,
        });
      }

      const runMatch = sentence.match(
        /\b(?:ran|jogged|running|completed\s+a)\s+(?:about\s+|around\s+)?(\d+(?:\.\d)?)\s*(km|kms|kilometers|miles|mi)\b/i
      );
      if (runMatch && !/\b(want to|goal|plan to|skipped|missed)\b/i.test(sentence)) {
        const dist = parseFloat(runMatch[1]);
        const unit = runMatch[2].toLowerCase().startsWith('m') ? 'miles' : 'km';
        if (dist > 0 && dist <= 100) {
          pushClaim({
            category: 'fitness',
            subject: userName,
            predicate: 'run_logged',
            value: `${dist} ${unit}`,
            numericValue: dist,
            unit,
            eventDate,
            exactQuote: sentence.slice(0, 260),
            sourceEntryId: entry.id,
            emotion: affect.emotion,
            confidence: 0.93,
          });
        }
      }

      // ---------------------------------------------------------------------
      // 3. CAREER & FINANCE: Employer, Role, Salary, Savings, Projects
      // ---------------------------------------------------------------------
      const employerMatch = sentence.match(
        /\b(?:i\s+work\s+at|working\s+at|job\s+(?:as\s+[^,]+?\s+)?at|joined)\s+([A-Z][A-Za-z0-9&/\s.-]{2,36}?)(?:\s+as\s+|\s+since\s+|[,.;]|$)/
      );
      if (employerMatch) {
        const company = employerMatch[1].trim().replace(/\s+$/, '');
        if (company.length >= 2 && !/^(home|the|my|a|an|this|that)$/i.test(company)) {
          pushClaim({
            category: 'career',
            subject: userName,
            predicate: 'employer',
            value: company,
            eventDate,
            exactQuote: sentence.slice(0, 260),
            sourceEntryId: entry.id,
            confidence: 0.9,
          });
        }
      }

      const roleMatch = sentence.match(
        /\b(?:as\s+a\s+|promoted\s+to\s+|role\s+(?:is|as)\s+)((?:Senior\s+|Staff\s+|Lead\s+)?(?:Software\s+Developer|Software\s+Engineer|Backend\s+Engineer|Full[- ]Stack\s+Engineer|Tech\s+Lead|Product\s+Manager|Founder)(?:\s+SD\d|\s+L\d|\s+II|\s+III)?)\b/i
      );
      if (roleMatch) {
        pushClaim({
          category: 'career',
          subject: userName,
          predicate: 'role',
          value: roleMatch[1].trim(),
          eventDate,
          exactQuote: sentence.slice(0, 260),
          sourceEntryId: entry.id,
          confidence: 0.91,
        });
      }

      const salaryMatch = sentence.match(
        /\b(?:salary|ctc|compensation|package|pay)\s+(?:is|of|bumped\s+to|increased\s+to|raised\s+to|now|hit|at)\s*(?:about|around|~)?\s*(₹\s*\d+(?:\.\d+)?\s*(?:LPA|L|lakhs?|cr)?|[$£€]\s*\d+(?:,\d+)*(?:k)?|\d+(?:\.\d+)?\s*(?:LPA|lakhs?))\b/i
      );
      if (salaryMatch) {
        const rawVal = salaryMatch[1].replace(/\s+/g, '');
        const num = parseFloat(rawVal.replace(/[^0-9.]/g, ''));
        const unit = /l/i.test(rawVal) ? 'LPA' : CURRENCY[rawVal[0]];
        pushClaim({
          category: 'finance',
          subject: userName,
          predicate: 'salary',
          value: rawVal,
          numericValue: Number.isFinite(num) ? num : undefined,
          unit,
          eventDate,
          exactQuote: sentence.slice(0, 260),
          sourceEntryId: entry.id,
          confidence: 0.92,
        });
      }

      const savingsMatch = sentence.match(
        /\b(?:savings|emergency\s+fund|bank\s+balance|net\s+worth|portfolio)\s+(?:hit|reached|is\s+now|is\s+at|crossed|at)\s*(?:about|around|~)?\s*(₹\s*\d+(?:,\d+)*(?:\.\d+)?\s*(?:L|lakhs?|k|cr)?|[$£€]\s*\d+(?:,\d+)*(?:k)?)\b/i
      );
      if (savingsMatch) {
        const rawVal = savingsMatch[1].replace(/\s+/g, '');
        const num = parseFloat(rawVal.replace(/[^0-9.]/g, ''));
        pushClaim({
          category: 'finance',
          subject: userName,
          predicate: 'savings',
          value: rawVal,
          numericValue: Number.isFinite(num) ? num : undefined,
          unit: CURRENCY[rawVal[0]],
          eventDate,
          exactQuote: sentence.slice(0, 260),
          sourceEntryId: entry.id,
          confidence: 0.89,
        });
      }

      // ---------------------------------------------------------------------
      // 4. TRAVEL DATE SPANS (e.g., "starts on October 2nd ... ends on October 4th")
      // ---------------------------------------------------------------------
      const spanMatch = sentence.match(
        /\b([a-zA-Z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?(?:\s+morning|\s+evening)?\s+(?:to|through|until|and\s+(?:ends|will\s+be\s+returning|returning|return)\s+on)\s+([a-zA-Z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?/i
      );
      if (spanMatch) {
        const startIso = parseMonthDayToIso(
          spanMatch[1],
          Number(spanMatch[2]),
          entryYear,
          spanMatch[3] ? Number(spanMatch[3]) : undefined
        );
        const endIso = parseMonthDayToIso(
          spanMatch[4],
          Number(spanMatch[5]),
          entryYear,
          spanMatch[6] ? Number(spanMatch[6]) : undefined
        );
        if (startIso && endIso) {
          const days = computeInclusiveDays(startIso, endIso);
          if (days) {
            const destMatch =
              sentence.match(/\b([A-Z][a-z]{2,18})\s+trip\b/) ||
              sentence.match(/\btrip\s+to\s+([A-Z][a-z]{2,18})\b/i) ||
              sentence.match(/\bgoing\s+to\s+([A-Z][a-z]{2,18})\b/i);
            const subject = destMatch ? `${destMatch[1]} trip` : 'Trip';
            pushClaim({
              category: 'travel',
              subject,
              predicate: 'duration',
              value: `${days} ${days === 1 ? 'day' : 'days'}`,
              numericValue: days,
              unit: 'days',
              startDate: startIso,
              endDate: endIso,
              eventDate: startIso,
              exactQuote: sentence.slice(0, 280),
              sourceEntryId: entry.id,
              confidence: 0.96,
            });
          }
        }
      }

      // ---------------------------------------------------------------------
      // 5. BELIEFS & MINDSET REVERSALS (for bitemporal belief evolution!)
      // ---------------------------------------------------------------------
      const isBelief =
        /\b(i\s+believe|i\s+think|my\s+rule\s+is|i\s+used\s+to\s+think|actually\s+|i\s+realized\s+that|i\s+changed\s+my\s+mind|learned\s+that)\b/i.test(
          sentence
        ) && sentence.length >= 30;
      if (isBelief) {
        // Bucket belief topic cleanly (e.g., 5 AM / sleep, alcohol, career, money, fitness)
        const topic =
          /\b(5\s*am|wake\s*up|waking(?:\s+up)?|sleep(?:ing)?|morning\s+routine)\b/i.test(lower)
            ? 'sleep_routine'
            : /\b(alcohol|drinking|smoking|cigarettes)\b/i.test(lower)
              ? 'substances'
              : /\b(career|job|startup|quit|remote|office)\b/i.test(lower)
                ? 'career_philosophy'
                : /\b(gym|workout|diet|fitness|muscle)\b/i.test(lower)
                  ? 'fitness_philosophy'
                  : /\b(money|savings|invest|spending|debt)\b/i.test(lower)
                    ? 'money_philosophy'
                    : null;

        if (topic) {
          const pred = `belief:${topic}`;
          const existingSameEntry = claims.find(
            (c) => c.sourceEntryId === entry.id && c.predicate === pred
          );
          if (existingSameEntry) {
            const combined = `${existingSameEntry.exactQuote} ${sentence}`.slice(0, 340);
            existingSameEntry.exactQuote = combined;
            existingSameEntry.value = combined.slice(0, 280);
          } else {
            pushClaim({
              category: 'belief',
              subject: userName,
              predicate: pred,
              value: sentence.slice(0, 280),
              eventDate,
              exactQuote: sentence.slice(0, 340),
              sourceEntryId: entry.id,
              emotion: affect.emotion,
              confidence: 0.85,
            });
          }
        }
      }

      // ---------------------------------------------------------------------
      // 6. PEOPLE INTERACTIONS (for "how many times did I meet X?")
      // ---------------------------------------------------------------------
      const metMatches = sentence.matchAll(
        /\b(?:[Mm]et(?:\s+up)?\s+with|[Mm]et|[Cc]aught\s+up\s+with|[Hh]ung\s+out\s+with|[Hh]ad\s+(?:coffee|dinner|lunch|breakfast)\s+with|[Cc]alled|[Ss]poke\s+with|[Tt]alked\s+to)\s+([A-Z][a-z]{2,16})\b/g
      );
      for (const metMatch of metMatches) {
        if (
          metMatch[1] &&
          !/^(My|The|Some|Friends|Parents|Family|Everyone|Someone|Today|Yesterday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)$/i.test(
            metMatch[1]
          )
        ) {
          const person = metMatch[1];
          pushClaim({
            category: 'relationship',
            subject: person,
            predicate: 'interaction',
            value: `connected with ${person}`,
            numericValue: 1,
            unit: 'time',
            eventDate,
            exactQuote: sentence.slice(0, 260),
            sourceEntryId: entry.id,
            emotion: affect.emotion,
            confidence: 0.88,
          });
        }
      }

      // ---------------------------------------------------------------------
      // 7. PROMISES / OPEN LOOPS & FULFILLMENTS
      // ---------------------------------------------------------------------
      const promiseMatch = sentence.match(
        /\b(?:i\s+promised\s+(?:to|myself\s+to)|i\s+need\s+to|remind\s+me\s+to|i\s+must\s+remember\s+to|todo:|i\s+owe)\s+([^.!?\n]{8,140})/i
      );
      if (promiseMatch) {
        pushClaim({
          category: 'promise',
          subject: userName,
          predicate: 'open_promise',
          value: promiseMatch[1].trim(),
          eventDate,
          exactQuote: sentence.slice(0, 260),
          sourceEntryId: entry.id,
          confidence: 0.86,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 8. ALSO INGEST STRUCTURED DB FACTS AS ATOMIC CLAIMS
  // -------------------------------------------------------------------------
  const entById = new Map<string, MemoryEntityRecord>();
  for (const e of params.entities || []) {
    if (e?.id) entById.set(e.id, e);
  }

  const factDatesByEnt = new Map<string, { start?: string; end?: string; entryId?: string }>();
  for (const f of params.facts || []) {
    if (!f?.key || !f?.value) continue;
    if (['bootstrap_external_id', 'source_url'].includes(f.key)) continue;
    const ent = entById.get(f.entity_id);
    const subj = ent?.name || userName;
    const k = f.key.toLowerCase();
    if (k === 'event_date' || k === 'start_date') {
      const rec = factDatesByEnt.get(f.entity_id) || {};
      rec.start = String(f.value).trim();
      rec.entryId = f.entry_id || rec.entryId;
      factDatesByEnt.set(f.entity_id, rec);
    } else if (k === 'date_end' || k === 'end_date') {
      const rec = factDatesByEnt.get(f.entity_id) || {};
      rec.end = String(f.value).trim();
      rec.entryId = f.entry_id || rec.entryId;
      factDatesByEnt.set(f.entity_id, rec);
    }

    pushClaim({
      category: 'general',
      subject: subj,
      predicate: k,
      value: String(f.value).trim(),
      eventDate: normalizeDateIso(f.valid_from),
      exactQuote: `${subj} — ${f.key.replace(/_/g, ' ')}: ${f.value}`,
      sourceEntryId: f.entry_id || `fact:${f.entity_id}:${f.key}`,
      confidence: 0.95,
    });
  }

  for (const [entId, span] of factDatesByEnt.entries()) {
    if (!span.start || !span.end) continue;
    const days = computeInclusiveDays(span.start, span.end);
    if (!days) continue;
    const subj = entById.get(entId)?.name || 'Trip';
    pushClaim({
      category: 'travel',
      subject: subj,
      predicate: 'duration',
      value: `${days} ${days === 1 ? 'day' : 'days'}`,
      numericValue: days,
      unit: 'days',
      startDate: span.start,
      endDate: span.end,
      eventDate: span.start,
      exactQuote: `${subj} spans ${span.start} to ${span.end} (${days} days inclusive)`,
      sourceEntryId: span.entryId || `span:${entId}`,
      confidence: 0.99,
    });
  }

  // -------------------------------------------------------------------------
  // 9. BITEMPORAL SUPERSEDING & LIVING LIFE ARCS
  // -------------------------------------------------------------------------
  const singleValuedPredicates = new Set([
    'weight',
    'goal_weight',
    'employer',
    'role',
    'salary',
    'savings',
    'belief:sleep_routine',
    'belief:substances',
    'belief:career_philosophy',
    'belief:fitness_philosophy',
    'belief:money_philosophy',
  ]);

  const byArcKey = new Map<string, AtomicClaim[]>();
  for (const c of claims) {
    if (!singleValuedPredicates.has(c.predicate)) continue;
    const key = c.predicate;
    const list = byArcKey.get(key) || [];
    list.push(c);
    byArcKey.set(key, list);
  }

  const arcs: LifeArc[] = [];
  for (const [key, list] of byArcKey.entries()) {
    list.sort((a, b) => a.eventDate.localeCompare(b.eventDate));
    for (let i = 0; i < list.length - 1; i++) {
      list[i].supersededById = list[i + 1].id;
      list[i + 1].supersedesId = list[i].id;
    }

    if (list.length >= 2) {
      const first = list[0];
      const last = list[list.length - 1];
      const numericDelta =
        typeof first.numericValue === 'number' && typeof last.numericValue === 'number'
          ? Number((last.numericValue - first.numericValue).toFixed(2))
          : undefined;
      const isBeliefArc = key.startsWith('belief:');
      const hasReversal =
        isBeliefArc &&
        list.some((item) =>
          /\b(actually|ruined|wrong|changed my mind|instead|stopped believing|no longer|used to think)\b/i.test(
            item.exactQuote
          )
        );

      const niceLabel = key
        .replace(/^belief:/, '')
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase());

      const deltaStr =
        typeof numericDelta === 'number'
          ? ` (${numericDelta >= 0 ? '+' : ''}${numericDelta}${last.unit ? ' ' + last.unit : ''})`
          : '';

      const summary = isBeliefArc
        ? `${niceLabel} perspective evolved from "${first.exactQuote.slice(0, 110)}" (${first.eventDate}) to "${last.exactQuote.slice(0, 120)}" (${last.eventDate}).`
        : `${niceLabel} evolved from ${first.value} (${first.eventDate}) to ${last.value} (${last.eventDate})${deltaStr} across ${list.length} checkpoints.`;

      arcs.push({
        key,
        label: niceLabel,
        category: last.category,
        points: list.map((c) => ({
          claimId: c.id,
          date: c.eventDate,
          value: c.value,
          numericValue: c.numericValue,
          unit: c.unit,
          exactQuote: c.exactQuote,
          sourceEntryId: c.sourceEntryId,
        })),
        latestValue: last.value,
        earliestValue: first.value,
        numericDelta,
        unit: last.unit,
        hasReversal,
        summary,
      });
    }
  }

  return { claims, arcs };
}
