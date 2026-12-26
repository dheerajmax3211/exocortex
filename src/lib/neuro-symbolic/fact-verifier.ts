import type {
  EvidenceBundle,
  SymbolicAnswer,
  VerificationReport,
  VerificationViolation,
} from './types';

const MONTH_MAP: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

function numbersMatch(a: number, b: number): boolean {
  if (Math.abs(a - b) < 0.05) return true;
  // Allow rounding tolerance within 0.5 for approximate weights/stats when >= 10
  if (Math.abs(a) >= 10 && Math.abs(a - b) <= 0.5) return true;
  return false;
}

/**
 * Post-Generation Fact-Verification Shield.
 *
 * Audits every generated neural draft against the retrieved EvidenceBundle BEFORE
 * the user ever sees it:
 *   1. Blocks raw JSON / [Source: ...] metadata leaks
 *   2. Checks every quantity with a concrete unit (kg, days, LPA, ₹, $, %, km, cm, hours)
 *      against allowedNumbers extracted from verbatim receipts & symbolic math
 *   3. Checks every explicit calendar date (YYYY-MM-DD, DD/MM/YYYY, Month Day)
 *      against allowedDates in the EvidenceBundle
 *   4. Checks exact duration matches if a SymbolicAnswer computed a verified duration
 *
 * If ANY violation is caught, repairs the output immediately using the verified
 * Symbolic/Evidence Composer answer so hallucinated facts NEVER reach the user.
 */
export function verifyResponseAgainstEvidence(params: {
  draftText: string;
  evidence: EvidenceBundle;
  symbolicFallback: SymbolicAnswer;
}): VerificationReport {
  const { draftText, evidence, symbolicFallback } = params;
  const trimmed = String(draftText || '').trim();
  const violations: VerificationViolation[] = [];

  if (!trimmed) {
    return {
      verified: true,
      source: symbolicFallback.abstained ? 'abstained' : 'deterministic_composer',
      receiptCount: evidence.receipts.length,
      violations: [],
      finalAnswer: symbolicFallback.answer,
      receipts: evidence.receipts,
    };
  }

  // 1. Check for raw JSON / debug metadata leaks
  if (/\[Source:\s*[\[{]|\{\s*"title"\s*:|\{\s*\},\s*\{\s*\}/.test(trimmed)) {
    violations.push({
      kind: 'json_leak',
      found: trimmed.match(/\[Source:[^\]]+\]|\{[^}]+\}/)?.[0] || 'raw JSON',
      detail: 'Draft leaked raw JSON or internal source brackets.',
    });
  }

  // 2. Check every number attached to a concrete unit (kg, days, km, cm, %, ₹, $, LPA, hours)
  const unitQuantityRe =
    /(?:([$£€₹])\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*(lpa|lakhs?|l|k|cr)?|\b(\d+(?:,\d+)*(?:\.\d+)?)\s*(kg|kgs|lbs|cm|km|kms|miles|days?|hours?|hrs?|lpa|lakhs?|%))\b/gi;

  for (const m of trimmed.matchAll(unitQuantityRe)) {
    const rawNum = (m[2] || m[4] || '').replace(/,/g, '');
    const val = parseFloat(rawNum);
    if (!Number.isFinite(val)) continue;
    const rawFound = m[0].trim();

    // Ignore trivial small conversational numbers like "1st" or "2 sentences" unless it's a factual unit
    const unit = (m[3] || m[5] || m[1] || '').toLowerCase();
    const isMatched = evidence.allowedNumbers.some((allowed) => numbersMatch(allowed.value, val));

    if (!isMatched && evidence.receipts.length > 0) {
      violations.push({
        kind: 'unverified_number',
        found: rawFound,
        detail: `Number "${rawFound}" (${unit}) does not appear in any verified memory receipt.`,
      });
    }
  }

  // 3. Check explicit calendar dates (ISO YYYY-MM-DD, DD/MM/YYYY, Month Day)
  const allowedDateSet = new Set(evidence.allowedDates);
  const allowedMonthDays = new Set(
    evidence.allowedDates
      .map((d) => (d.length === 10 ? d.slice(5) : d))
      .filter((d) => /^\d{2}-\d{2}$/.test(d))
  );

  // ISO dates
  for (const m of trimmed.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)) {
    const d = m[1];
    if (evidence.allowedDates.length > 0 && !allowedDateSet.has(d) && !allowedMonthDays.has(d.slice(5))) {
      violations.push({
        kind: 'unverified_date',
        found: d,
        detail: `Date "${d}" is not grounded in retrieved memory receipts.`,
      });
    }
  }

  // Slash dates DD/MM/YYYY or MM/DD/YYYY (like the hallucinated 25/10/2026!)
  for (const m of trimmed.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) {
    const a = String(Number(m[1])).padStart(2, '0');
    const b = String(Number(m[2])).padStart(2, '0');
    const y = m[3];
    const dmy = `${y}-${b}-${a}`;
    const mdy = `${y}-${a}-${b}`;
    const valid =
      allowedDateSet.has(dmy) ||
      allowedDateSet.has(mdy) ||
      allowedMonthDays.has(`${b}-${a}`) ||
      allowedMonthDays.has(`${a}-${b}`);
    if (evidence.allowedDates.length > 0 && !valid) {
      violations.push({
        kind: 'unverified_date',
        found: m[0],
        detail: `Date "${m[0]}" does not match any verified memory date.`,
      });
    }
  }

  // Named month + day ("Oct 25", "October 29")
  for (const m of trimmed.matchAll(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/gi
  )) {
    const mm = MONTH_MAP[m[1].toLowerCase()];
    const dd = String(Number(m[2])).padStart(2, '0');
    const mmdd = `${mm}-${dd}`;
    if (mm && evidence.allowedDates.length > 0 && !allowedMonthDays.has(mmdd)) {
      violations.push({
        kind: 'unverified_date',
        found: m[0],
        detail: `Date "${m[0]}" is absent from retrieved memory receipts.`,
      });
    }
  }

  // 4. Exact symbolic duration guard
  const expectedDays = symbolicFallback.computedMeta?.dayCount;
  if (typeof expectedDays === 'number') {
    const dayMentions = Array.from(trimmed.matchAll(/\b(\d+)\s+days?\b/gi));
    for (const dm of dayMentions) {
      const mentioned = Number(dm[1]);
      if (mentioned !== expectedDays) {
        violations.push({
          kind: 'duration_mismatch',
          found: dm[0],
          expected: `${expectedDays} days`,
          detail: `Draft stated "${dm[0]}", but verified symbolic duration is ${expectedDays} days.`,
        });
      }
    }
  }

  if (violations.length > 0) {
    return {
      verified: false,
      source: 'repaired_by_shield',
      receiptCount: evidence.receipts.length,
      violations,
      finalAnswer: symbolicFallback.answer,
      receipts: evidence.receipts,
    };
  }

  return {
    verified: true,
    source: 'verified_neural',
    receiptCount: evidence.receipts.length,
    violations: [],
    finalAnswer: trimmed,
    receipts: evidence.receipts,
  };
}
