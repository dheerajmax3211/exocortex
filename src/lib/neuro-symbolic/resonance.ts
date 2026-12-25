import { analyzeEmotionalAffect } from '@/lib/cognitive-memory';
import { normalizeDateIso } from './claims';
import { deduplicateEntries } from './consolidator';
import type { LifeArc, MemoryEntryRecord, ResonanceMatch } from './types';

const RESONANCE_STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'have', 'been', 'were',
  'they', 'their', 'about', 'into', 'just', 'like', 'some', 'more', 'very',
  'really', 'today', 'yesterday', 'tomorrow', 'going', 'want', 'need', 'feel',
  'feeling', 'felt', 'think', 'thinking', 'thought', 'make', 'made', 'much',
  'also', 'when', 'where', 'what', 'which', 'while', 'after', 'before', 'because',
  'still', 'even', 'back', 'down', 'over', 'again', 'there', 'here', 'only',
]);

// Light associative semantic families so "exhausted" resonates with "tired/burnout/sleep",
// "skipped gym" resonates with "workout/fitness/slump", etc. — 0 MB, <10ms offline!
const SEMANTIC_FAMILIES: string[][] = [
  ['tired', 'exhausted', 'drained', 'burnout', 'burnt', 'fatigued', 'sleep', 'insomnia', 'midnight', 'late', 'scrolling'],
  ['gym', 'workout', 'fitness', 'strength', 'running', 'muscle', 'weight', 'protein', 'diet', 'slump', 'skipped'],
  ['career', 'job', 'work', 'transunion', 'salary', 'promotion', 'startup', 'project', 'founder', 'quit', 'coding'],
  ['money', 'savings', 'debt', 'invest', 'investing', 'sip', 'budget', 'finance', 'portfolio'],
  ['trip', 'travel', 'mountains', 'beach', 'ooty', 'gokarna', 'munnar', 'coorg', 'resort', 'road', 'offline'],
  ['family', 'parents', 'mom', 'dad', 'mother', 'father', 'birthday', 'home'],
  ['anxious', 'stress', 'stressed', 'overwhelmed', 'stuck', 'confused', 'clarity', 'calm', 'peaceful', 'reset'],
  ['alcohol', 'drinking', 'smoking', 'cigarettes', 'habit', 'discipline', 'routine', 'quit'],
  ['book', 'books', 'reading', 'movie', 'music', 'photography', 'camera'],
];

const TERM_TO_FAMILY = new Map<string, number>();
SEMANTIC_FAMILIES.forEach((fam, idx) => {
  for (const w of fam) TERM_TO_FAMILY.set(w, idx);
});

function tokenize(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !RESONANCE_STOPWORDS.has(w));
}

function getFamilyIds(tokens: string[]): Set<number> {
  const fams = new Set<number>();
  for (const t of tokens) {
    const id = TERM_TO_FAMILY.get(t);
    if (id !== undefined) fams.add(id);
  }
  return fams;
}

/**
 * Real-Time Associative Resonance Engine (<20ms on-device, 0 MB AI).
 *
 * As the user types a new thought or journal note, surfaces 2–3 resonant past
 * memories, evolving life arcs, or emotional echoes — giving Exocortex the genuine
 * feel of an associative human mind rather than a passive database.
 */
export function findAssociativeResonance(params: {
  draftText: string;
  entries: MemoryEntryRecord[];
  arcs?: LifeArc[];
  excludeEntryId?: string;
  limit?: number;
}): ResonanceMatch[] {
  const draft = String(params.draftText || '').trim();
  if (draft.length < 12) return [];

  const limit = params.limit ?? 3;
  const draftTokens = tokenize(draft);
  if (draftTokens.length === 0) return [];

  const draftSet = new Set(draftTokens);
  const draftFamilies = getFamilyIds(draftTokens);
  const draftAffect = analyzeEmotionalAffect(draft);

  const { canonicalEntries } = deduplicateEntries(params.entries || []);
  const matches: ResonanceMatch[] = [];

  // 1. Score canonical entries for lexical + semantic-family + emotional resonance
  for (const entry of canonicalEntries) {
    if (params.excludeEntryId && entry.id === params.excludeEntryId) continue;
    const raw = String(entry.raw_text || '').trim();
    if (raw.length < 20) continue;

    const eTokens = tokenize(raw);
    const eSet = new Set(eTokens);
    const sharedTerms = Array.from(draftSet).filter((t) => eSet.has(t));

    const eFamilies = getFamilyIds(eTokens);
    let sharedFamilies = 0;
    for (const f of draftFamilies) {
      if (eFamilies.has(f)) sharedFamilies++;
    }

    if (sharedTerms.length === 0 && sharedFamilies === 0) continue;

    const lexicalScore = sharedTerms.length / Math.max(2, Math.min(draftSet.size, 8));
    const familyScore = draftFamilies.size > 0 ? sharedFamilies / draftFamilies.size : 0;

    const eAffect = analyzeEmotionalAffect(raw.slice(0, 700));
    const emotionBonus =
      draftAffect.emotion !== 'neutral' && draftAffect.emotion === eAffect.emotion ? 0.16 : 0;

    const score = Math.min(1, lexicalScore * 0.62 + familyScore * 0.38 + emotionBonus);
    if (score < 0.22) continue;

    const date = normalizeDateIso(entry.event_date || entry.entered_at);
    const kind: ResonanceMatch['kind'] =
      emotionBonus > 0
        ? 'echo'
        : sharedFamilies >= 2
          ? 'pattern'
          : 'echo';

    const reason =
      sharedTerms.length > 0
        ? `Resonates via ${sharedTerms.slice(0, 3).join(', ')}${emotionBonus > 0 ? ` · shared ${draftAffect.emotion} tone` : ''}`
        : `Recurring theme across your timeline (${eAffect.emotion !== 'neutral' ? eAffect.emotion : 'related pattern'})`;

    matches.push({
      id: entry.id,
      date,
      title: raw.split(/[.!?\n]/)[0].slice(0, 72).trim(),
      excerpt: raw.replace(/\s+/g, ' ').slice(0, 210),
      score: Number(score.toFixed(2)),
      kind,
      reason,
      sharedTerms: sharedTerms.slice(0, 5),
      emotion: eAffect.emotion !== 'neutral' ? eAffect.emotion : undefined,
    });
  }

  // 2. Also surface any matching evolving LifeArc (e.g., weight progression or 5 AM belief reversal!)
  for (const arc of params.arcs || []) {
    const arcTokens = tokenize(`${arc.label} ${arc.summary}`);
    const arcSet = new Set(arcTokens);
    const shared = Array.from(draftSet).filter((t) => arcSet.has(t));
    const arcFams = getFamilyIds(arcTokens);
    let famHits = 0;
    for (const f of draftFamilies) {
      if (arcFams.has(f)) famHits++;
    }
    if (shared.length === 0 && famHits === 0) continue;

    const score = Math.min(0.95, shared.length * 0.28 + famHits * 0.35 + (arc.hasReversal ? 0.15 : 0));
    if (score < 0.32) continue;

    const latestPt = arc.points[arc.points.length - 1];
    matches.push({
      id: `arc:${arc.key}`,
      date: latestPt?.date || '',
      title: `${arc.label} Arc (${arc.points.length} checkpoints)`,
      excerpt: arc.summary,
      score: Number(score.toFixed(2)),
      kind: arc.hasReversal ? 'tension' : 'evolution',
      reason: arc.hasReversal
        ? 'Your perspective on this evolved before'
        : `Active life trajectory (${arc.earliestValue} → ${arc.latestValue})`,
      sharedTerms: shared.slice(0, 4),
    });
  }

  return matches
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
