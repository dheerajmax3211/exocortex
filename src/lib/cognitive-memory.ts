/**
 * Cognitive Memory Engine
 *
 * Implements biologically grounded memory mechanics without requiring external LLM calls
 * or unapplied database migrations:
 * 1. Salience & Promotion Gate (episodic trivia folds into parent events; meaningful/repeated
 *    entities promote to semantic graph nodes).
 * 2. Amygdala Emotional Valence & Flashbulb Encoding (high-arousal emotional memories resist
 *    forgetting even after a single occurrence).
 * 3. Ebbinghaus Recency, Recall LTP & Hebbian Synaptic Weighting (revisiting memories strengthens
 *    their stability curve; co-occurring edges wire stronger).
 * 4. Spreading Activation Recall (2-hop decaying activation across the memory graph).
 * 5. Prospective Memory (Open Loops) & Predictive Coding (Absence / Cadence Violations).
 */

export type EmotionTag =
  | 'joy'
  | 'pride'
  | 'awe'
  | 'calm'
  | 'stress'
  | 'grief'
  | 'longing'
  | 'neutral';

export interface AffectiveProfile {
  valence: number;     // [-1.0, +1.0] emotional polarity
  arousal: number;     // [0.0, 1.0] emotional intensity
  emotion: EmotionTag;
  isFlashbulb: boolean; // arousal >= 0.72 -> resists forgetting permanently
}

export interface MemoryPerspective {
  id: string;
  text: string;
  mood: EmotionTag;
  createdAt: string;
}

export interface CognitiveNodeInput {
  id: string;
  name: string;
  type: string;
  summary?: string | null;
  isUser?: boolean;
  isDomainHub?: boolean;
  isCategory?: boolean;
  isTension?: boolean;
  connectionCount: number;
  mentionCount?: number;
  recallCount?: number;
  createdAt?: string | null;
  startDate?: string | null;
  lastMentionAt?: string | null;
  lastRecalledAt?: string | null;
  affect?: AffectiveProfile | null;
  props?: Record<string, any>;
}

export interface CognitiveMetrics {
  salience: number; // [0.15, 1.0] — importance & structural weight
  recency: number;  // [0.25, 1.0] — Ebbinghaus retention brightness
  strength: number; // [0.15, 1.0] — combined synaptic persistence
  isEpisodicDetail: boolean;
  affect: AffectiveProfile;
  recallCount: number;
  lastRecalledAt: string | null;
}

export interface OpenLoopItem {
  id: string;
  entryId: string;
  text: string;
  snippet: string;
  triggerEntity: string | null;
  detectedDate: string | null;
  createdAt: string;
}

export interface PredictiveAbsenceItem {
  id: string;
  entityId: string;
  entityName: string;
  entityType: string;
  baselineDays: number;
  silentDays: number;
  lastSeenIso: string;
  prompt: string;
}

export interface SpreadingActivationResult {
  activated: Array<{ id: string; score: number; hop: number }>;
  seedIds: string[];
}

const EPISODIC_TRIVIA_TYPES = new Set(['dish', 'item', 'other']);
const ALWAYS_PROMOTE_TYPES = new Set([
  'person',
  'place',
  'org',
  'school',
  'event',
  'period',
  'movie',
  'show',
  'book',
  'restaurant',
]);

// ---- 1. Amygdala Emotional Valence & Flashbulb Analysis ----

const EMOTION_LEXICON: Array<{
  emotion: EmotionTag;
  valence: number;
  arousal: number;
  terms: RegExp;
}> = [
  {
    emotion: 'joy',
    valence: 0.82,
    arousal: 0.58,
    terms: /\b(happy|joy|loved|love|amazing|wonderful|delicious|celebrat\w*|laughed|hilarious|fun|best day|grateful|thrilled|excited|blessed|enjoyed|awesome)\b/gi,
  },
  {
    emotion: 'pride',
    valence: 0.78,
    arousal: 0.62,
    terms: /\b(proud|achieved|shipped|launched|promoted|milestone|accomplished|won|breakthrough|built|conquered|nailed|graduated)\b/gi,
  },
  {
    emotion: 'awe',
    valence: 0.72,
    arousal: 0.66,
    terms: /\b(magical|breathtaking|unforgettable|stunning|sunset|mountains|stars|ocean|inspiring|mind[- ]?blowing|goosebumps|surreal|beautiful)\b/gi,
  },
  {
    emotion: 'calm',
    valence: 0.45,
    arousal: 0.34,
    terms: /\b(peaceful|calm|quiet|relaxed|rested|serene|clarity|grounded|present|meditat\w*|cozy|content|slow morning)\b/gi,
  },
  {
    emotion: 'stress',
    valence: -0.68,
    arousal: 0.64,
    terms: /\b(stressed|anxious|anxiety|overwhelmed|burnt ?out|burnout|frustrated|exhausted|delayed|blocked|pressure|panic|deadline|stuck|drain\w*|angry|furious|terrible|worst|wait time)\b/gi,
  },
  {
    emotion: 'grief',
    valence: -0.88,
    arousal: 0.82,
    terms: /\b(heartbroken|grief|passed away|funeral|breakup|broke up|devastated|crying|cried|loss|lonely|depressed|hopeless|regret|painful)\b/gi,
  },
  {
    emotion: 'longing',
    valence: -0.18,
    arousal: 0.62,
    terms: /\b(miss(?:ed|ing)?|nostalg\w*|reset|wish i|want to change|searching for|figuring out|someday|turning point|used to|remember when)\b/gi,
  },
];

const FLASHBULB_INTENSIFIERS =
  /\b(never forget|turning point|life[- ]?changing|first time|changed my life|forever|unforgettable|best day|worst day|pivotal|defining moment)\b/i;

/**
 * Deterministic Amygdala affect classifier.
 * Computes emotional valence [-1, 1], arousal [0, 1], dominant emotion, and flashbulb status.
 */
export function analyzeEmotionalAffect(text?: string | null): AffectiveProfile {
  const clean = (text || '').trim();
  if (clean.length < 4) {
    return { valence: 0, arousal: 0.15, emotion: 'neutral', isFlashbulb: false };
  }

  let bestEmotion: EmotionTag = 'neutral';
  let bestScore = 0;
  let valenceSum = 0;
  let arousalSum = 0;
  let totalHits = 0;

  for (const entry of EMOTION_LEXICON) {
    const matches = clean.match(entry.terms);
    if (!matches || matches.length === 0) continue;
    const count = matches.length;
    const weighted = count * (0.6 + entry.arousal * 0.5);
    if (weighted > bestScore) {
      bestScore = weighted;
      bestEmotion = entry.emotion;
    }
    valenceSum += entry.valence * count;
    arousalSum += entry.arousal * count;
    totalHits += count;
  }

  if (totalHits === 0) {
    const hasExclaim = /!/.test(clean);
    const baseArousal = hasExclaim ? 0.32 : 0.18;
    return { valence: 0, arousal: baseArousal, emotion: 'neutral', isFlashbulb: false };
  }

  const avgValence = Math.max(-1, Math.min(1, valenceSum / totalHits));
  let arousal = Math.min(1, arousalSum / totalHits + Math.min(0.18, (totalHits - 1) * 0.05));

  if (FLASHBULB_INTENSIFIERS.test(clean)) {
    arousal = Math.min(1, Math.max(arousal + 0.2, 0.78));
  }
  if ((clean.match(/!/g) || []).length >= 2) {
    arousal = Math.min(1, arousal + 0.08);
  }

  const isFlashbulb = arousal >= 0.76;

  return {
    valence: Number(avgValence.toFixed(3)),
    arousal: Number(arousal.toFixed(3)),
    emotion: bestEmotion,
    isFlashbulb,
  };
}

function pickLatestIso(...candidates: Array<string | null | undefined>): string | null {
  let latestMs = -Infinity;
  let latestIso: string | null = null;
  for (const c of candidates) {
    if (!c) continue;
    const ms = new Date(c).getTime();
    if (Number.isFinite(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = c;
    }
  }
  return latestIso;
}

// ---- 2. Ebbinghaus Retention + Recall LTP + Flashbulb Stability ----

/**
 * Ebbinghaus retention curve R = exp(-t / S) enhanced with:
 * - Spaced repetition (mentionCount)
 * - Retrieval Practice / Long-Term Potentiation (recallCount)
 * - Amygdala emotional arousal (flashbulb memories resist fading permanently)
 */
export function computeEbbinghausRecency(
  lastActiveIso?: string | null,
  mentionCount = 1,
  nowMs: number = Date.now(),
  arousal = 0,
  recallCount = 0
): number {
  const safeArousal = Math.max(0, Math.min(1, arousal || 0));
  const isFlashbulb = safeArousal >= 0.76;
  const floor = isFlashbulb ? 0.74 : 0.25;

  if (!lastActiveIso) return Number(Math.max(floor, 0.55).toFixed(3));
  const ts = new Date(lastActiveIso).getTime();
  if (!Number.isFinite(ts)) return Number(Math.max(floor, 0.55).toFixed(3));

  const daysAgo = Math.max(0, (nowMs - ts) / (1000 * 60 * 60 * 24));
  // Stability S grows with repetitions + recall LTP, multiplied by emotional arousal
  const effectiveRepeats = Math.max(0, mentionCount - 1) + Math.max(0, recallCount) * 0.75;
  const stabilityDays = (14 + effectiveRepeats * 21) * (1 + safeArousal * 2.5);
  const retention = Math.exp(-daysAgo / stabilityDays);

  return Number((floor + (1 - floor) * retention).toFixed(3));
}

/**
 * Computes biological salience, Amygdala affect, Recall LTP & synaptic persistence for a graph node.
 */
export function computeNodeCognitiveMetrics(
  node: CognitiveNodeInput,
  nowMs: number = Date.now()
): CognitiveMetrics {
  const storedAffect =
    node.affect ||
    (node.props?.affect && typeof node.props.affect === 'object'
      ? (node.props.affect as AffectiveProfile)
      : null);
  const affect: AffectiveProfile =
    storedAffect && typeof storedAffect.arousal === 'number'
      ? storedAffect
      : analyzeEmotionalAffect(`${node.name || ''} ${node.summary || ''}`);

  const recallCount = Math.max(0, Number(node.recallCount ?? node.props?.recall_count ?? 0) || 0);
  const lastRecalledAt =
    node.lastRecalledAt ||
    (typeof node.props?.last_recalled_at === 'string' ? node.props.last_recalled_at : null);

  if (node.isUser) {
    return {
      salience: 1.0,
      recency: 1.0,
      strength: 1.0,
      isEpisodicDetail: false,
      affect: { valence: 0, arousal: 0.2, emotion: 'neutral', isFlashbulb: false },
      recallCount,
      lastRecalledAt,
    };
  }
  if (node.isDomainHub) {
    return {
      salience: 0.92,
      recency: 0.95,
      strength: 0.94,
      isEpisodicDetail: false,
      affect: { valence: 0, arousal: 0.2, emotion: 'neutral', isFlashbulb: false },
      recallCount,
      lastRecalledAt,
    };
  }
  if (node.isCategory) {
    return {
      salience: 0.72,
      recency: 0.85,
      strength: 0.78,
      isEpisodicDetail: false,
      affect: { valence: 0, arousal: 0.2, emotion: 'neutral', isFlashbulb: false },
      recallCount,
      lastRecalledAt,
    };
  }

  const mentions = Math.max(1, node.mentionCount || 1);
  const degree = Math.max(0, node.connectionCount || 0);
  const isPinned = Boolean(node.props?.pinned);
  const lastActive = pickLatestIso(
    lastRecalledAt,
    node.lastMentionAt,
    node.startDate,
    node.createdAt
  );

  const recency = computeEbbinghausRecency(
    lastActive,
    mentions,
    nowMs,
    affect.arousal,
    recallCount
  );

  // Salience grows logarithmically with connections + mentions + recall LTP + emotional intensity
  const degreeBoost = Math.min(0.42, Math.log1p(degree) * 0.19);
  const mentionBoost = Math.min(0.26, Math.log1p(mentions - 1) * 0.17);
  const recallBoost = Math.min(0.18, Math.log1p(recallCount) * 0.1);
  const typeBoost = ALWAYS_PROMOTE_TYPES.has(node.type) ? 0.13 : 0.04;
  const emotionBoost = affect.isFlashbulb ? 0.24 : affect.arousal * 0.12;
  const tensionBoost = node.isTension ? 0.2 : 0;
  const pinBoost = isPinned ? 0.35 : 0;

  const salience = Math.min(
    1.0,
    Math.max(
      0.18,
      0.2 + degreeBoost + mentionBoost + recallBoost + typeBoost + emotionBoost + tensionBoost + pinBoost
    )
  );
  const strength = Math.min(1.0, salience * 0.62 + recency * 0.38);

  const isEpisodicDetail =
    EPISODIC_TRIVIA_TYPES.has(node.type) &&
    mentions <= 1 &&
    recallCount === 0 &&
    degree <= 1 &&
    !node.isTension &&
    !isPinned &&
    !affect.isFlashbulb;

  return {
    salience: Number(salience.toFixed(3)),
    recency: Number(recency.toFixed(3)),
    strength: Number(strength.toFixed(3)),
    isEpisodicDetail,
    affect,
    recallCount,
    lastRecalledAt,
  };
}

// ---- 3. Salience Promotion Gate (Ingestion) ----

/**
 * Prevents one-off episodic trivia from creating dozens of permanent leaf nodes during
 * a single memory dump. Folds unpromoted trivia into facts on the parent event / 'me'.
 */
export function applySaliencePromotionGate<
  TEnt extends {
    temp_id: string;
    name: string;
    type: string;
    summary?: string | null;
    match?: { existing_id: string | null } | null;
    props?: Record<string, any>;
  },
  TEdge extends { src_temp_id: string; dst_temp_id: string; relation: string },
  TFact extends { entity_temp_id: string; key: string; value: string }
>(
  entities: TEnt[],
  edges: TEdge[],
  facts: TFact[],
  rawText: string
): { entities: TEnt[]; edges: TEdge[]; facts: TFact[]; foldedCount: number } {
  if (entities.length <= 6) {
    return { entities, edges, facts, foldedCount: 0 };
  }

  const lowerText = rawText.toLowerCase();
  const primaryEvent = entities.find((e) => e.type === 'event' && e.temp_id !== 'me');
  const foldTargetTempId = primaryEvent ? primaryEvent.temp_id : 'me';

  const edgeDegree = new Map<string, number>();
  for (const e of edges) {
    edgeDegree.set(e.src_temp_id, (edgeDegree.get(e.src_temp_id) || 0) + 1);
    edgeDegree.set(e.dst_temp_id, (edgeDegree.get(e.dst_temp_id) || 0) + 1);
  }

  const keptIds = new Set<string>();
  const keptEntities: TEnt[] = [];
  const addedFacts: TFact[] = [];
  let foldedCount = 0;

  for (const ent of entities) {
    if (ent.temp_id === 'me') {
      keptEntities.push(ent);
      keptIds.add(ent.temp_id);
      continue;
    }

    const alreadyInGraph = Boolean(ent.match?.existing_id);
    const isImportantType = ALWAYS_PROMOTE_TYPES.has(ent.type);
    const isHubOrCat = Boolean(ent.props?.is_domain_hub || ent.props?.is_category);
    const isPinned = Boolean(ent.props?.pinned);
    const degree = edgeDegree.get(ent.temp_id) || 0;

    const nameLower = ent.name.toLowerCase().trim();
    let occurrences = 0;
    if (nameLower.length >= 3) {
      let pos = lowerText.indexOf(nameLower);
      while (pos !== -1) {
        occurrences++;
        pos = lowerText.indexOf(nameLower, pos + nameLower.length);
      }
    }

    const shouldPromote =
      alreadyInGraph ||
      isImportantType ||
      isHubOrCat ||
      isPinned ||
      degree >= 2 ||
      occurrences >= 2;

    if (shouldPromote) {
      keptEntities.push(ent);
      keptIds.add(ent.temp_id);
    } else {
      foldedCount++;
      addedFacts.push({
        entity_temp_id: foldTargetTempId,
        key: ent.type === 'dish' ? 'food_detail' : 'episode_detail',
        value: ent.summary ? `${ent.name} (${ent.summary})` : ent.name,
      } as TFact);
    }
  }

  const keptEdges = edges.filter((e) => keptIds.has(e.src_temp_id) && keptIds.has(e.dst_temp_id));
  const remappedFacts = facts.map((f) =>
    keptIds.has(f.entity_temp_id) ? f : { ...f, entity_temp_id: foldTargetTempId }
  );

  return {
    entities: keptEntities,
    edges: keptEdges,
    facts: [...remappedFacts, ...addedFacts],
    foldedCount,
  };
}

// ---- 4. Spreading Activation (Collins & Loftus) ----

/**
 * Starts from seed nodes (activation = 1.0) and propagates outward up to maxHops,
 * decaying by hop and modulated by Hebbian edge weight + fanout damping.
 */
export function runSpreadingActivation(
  seedIds: string[],
  edges: Array<{ src: string; dst: string; weight?: number }>,
  maxHops = 2,
  decay = 0.52
): SpreadingActivationResult {
  const adj = new Map<string, Array<{ target: string; weight: number }>>();
  for (const e of edges) {
    const w = Math.max(0.2, Math.min(1.5, e.weight ?? 1.0));
    if (!adj.has(e.src)) adj.set(e.src, []);
    if (!adj.has(e.dst)) adj.set(e.dst, []);
    adj.get(e.src)!.push({ target: e.dst, weight: w });
    adj.get(e.dst)!.push({ target: e.src, weight: w });
  }

  const scores = new Map<string, { score: number; hop: number }>();
  let frontier: Array<{ id: string; score: number }> = [];

  for (const id of seedIds) {
    scores.set(id, { score: 1.0, hop: 0 });
    frontier.push({ id, score: 1.0 });
  }

  for (let hop = 1; hop <= maxHops; hop++) {
    const nextFrontier = new Map<string, number>();
    for (const curr of frontier) {
      const neighbors = adj.get(curr.id) || [];
      const fanoutDamping = 1 / Math.sqrt(Math.max(1, neighbors.length));
      for (const n of neighbors) {
        const propagated = curr.score * decay * n.weight * fanoutDamping;
        if (propagated < 0.08) continue;
        nextFrontier.set(n.target, Math.max(nextFrontier.get(n.target) || 0, propagated));
      }
    }

    frontier = [];
    for (const [id, score] of nextFrontier.entries()) {
      const existing = scores.get(id);
      if (!existing || score > existing.score) {
        scores.set(id, { score: Number(score.toFixed(3)), hop });
        frontier.push({ id, score });
      }
    }
  }

  const activated = Array.from(scores.entries())
    .map(([id, meta]) => ({ id, score: meta.score, hop: meta.hop }))
    .sort((a, b) => b.score - a.score);

  return { activated, seedIds };
}

// ---- 5. Prospective Memory — Open Loops ----

const OPEN_LOOP_PATTERNS: RegExp[] = [
  /\b(?:i\s+)?(?:need to|have to|must|should|want to|plan to|planning to|gotta|going to)\s+([^.!?\n]{4,110})/i,
  /\b(?:remind me to|don't forget to|remember to|todo:?)\s+([^.!?\n]{4,110})/i,
  /\b(?:haven't|still need to|pending|follow up with|call|message|visit)\s+([^.!?\n]{4,100})/i,
];

export function extractOpenLoopsFromEntries(
  entries: Array<{
    id: string;
    raw_text: string;
    event_date?: string | null;
    entered_at?: string | null;
    created_at?: string | null;
  }>,
  knownEntityNames: string[] = [],
  resolvedIds: Set<string> = new Set(),
  limit = 6
): OpenLoopItem[] {
  const loops: OpenLoopItem[] = [];
  const seenText = new Set<string>();
  const lowerEntities = knownEntityNames
    .filter((n) => n && n.length >= 3)
    .map((n) => ({ raw: n, lower: n.toLowerCase() }));

  for (const entry of entries) {
    if (!entry.raw_text) continue;
    const sentences = entry.raw_text.split(/(?<=[.!?\n])\s+/);

    for (const sentence of sentences) {
      const trimmed = sentence.trim();
      if (trimmed.length < 10 || trimmed.length > 260) continue;

      for (const pattern of OPEN_LOOP_PATTERNS) {
        const m = trimmed.match(pattern);
        if (!m) continue;

        const cleanTask = m[0].replace(/\s+/g, ' ').trim();
        const key = cleanTask.toLowerCase().slice(0, 60);
        const loopId = `${entry.id.slice(0, 8)}:${key.replace(/[^a-z0-9]/g, '').slice(0, 24)}`;

        if (resolvedIds.has(loopId) || seenText.has(key)) break;
        seenText.add(key);

        const lowerTask = cleanTask.toLowerCase();
        const matchedEntity = lowerEntities.find((e) => lowerTask.includes(e.lower))?.raw || null;

        loops.push({
          id: loopId,
          entryId: entry.id,
          text: cleanTask.charAt(0).toUpperCase() + cleanTask.slice(1),
          snippet: trimmed.slice(0, 140),
          triggerEntity: matchedEntity,
          detectedDate: entry.event_date || null,
          createdAt: entry.entered_at || entry.created_at || new Date().toISOString(),
        });
        break;
      }

      if (loops.length >= limit) return loops;
    }
  }

  return loops;
}

// ---- 6. Predictive Coding — Absence / Cadence Violations ----

const ABSENCE_CANDIDATE_TYPES = new Set([
  'person',
  'place',
  'org',
  'event',
  'period',
  'book',
  'other',
]);

/**
 * Detects Karl Friston-style prediction errors caused by *absences* — recurring people,
 * habits, or life anchors that went unexpectedly quiet past their personal baseline rhythm.
 */
export function detectPredictiveAbsences(params: {
  entities: Array<{
    id: string;
    name: string;
    type: string;
    created_at?: string | null;
    start_date?: string | null;
    props?: Record<string, any>;
    isDomainHub?: boolean;
    isCategory?: boolean;
  }>;
  entryLinks: Array<{ entity_id: string; entry_id: string }>;
  entries: Array<{ id: string; event_date?: string | null; entered_at?: string | null }>;
  degreeMap: Map<string, number>;
  meId: string;
  dismissedIds?: Set<string>;
  nowMs?: number;
  limit?: number;
}): PredictiveAbsenceItem[] {
  const {
    entities,
    entryLinks,
    entries,
    degreeMap,
    meId,
    dismissedIds = new Set(),
    nowMs = Date.now(),
    limit = 2,
  } = params;

  const entryTsById = new Map<string, number>();
  for (const e of entries) {
    const raw = e.event_date || e.entered_at;
    if (!raw) continue;
    const ms = new Date(raw).getTime();
    if (Number.isFinite(ms)) entryTsById.set(e.id, ms);
  }

  const timestampsByEntity = new Map<string, number[]>();
  for (const link of entryLinks) {
    const ms = entryTsById.get(link.entry_id);
    if (!ms) continue;
    if (!timestampsByEntity.has(link.entity_id)) {
      timestampsByEntity.set(link.entity_id, []);
    }
    timestampsByEntity.get(link.entity_id)!.push(ms);
  }

  const candidates: Array<PredictiveAbsenceItem & { score: number }> = [];

  for (const ent of entities) {
    if (ent.id === meId) continue;
    if (ent.isDomainHub || ent.isCategory || ent.props?.is_domain_hub || ent.props?.is_category) {
      continue;
    }
    if (!ABSENCE_CANDIDATE_TYPES.has(ent.type)) continue;

    const times = [...(timestampsByEntity.get(ent.id) || [])];
    // Include recall timestamps so actively revisited memories aren't flagged absent
    if (typeof ent.props?.last_recalled_at === 'string') {
      const rMs = new Date(ent.props.last_recalled_at).getTime();
      if (Number.isFinite(rMs)) times.push(rMs);
    }

    // Deduplicate to unique calendar days
    const uniqueDays = Array.from(
      new Set(times.map((ms) => Math.floor(ms / (1000 * 60 * 60 * 24))))
    ).sort((a, b) => a - b);

    const degree = degreeMap.get(ent.id) || 0;
    let baselineDays = 21;
    let lastMs = 0;

    if (uniqueDays.length >= 2) {
      let gapSum = 0;
      for (let i = 1; i < uniqueDays.length; i++) {
        gapSum += uniqueDays[i] - uniqueDays[i - 1];
      }
      const avgGap = gapSum / (uniqueDays.length - 1);
      baselineDays = Math.round(Math.max(7, Math.min(45, avgGap)));
      lastMs = uniqueDays[uniqueDays.length - 1] * 1000 * 60 * 60 * 24;
    } else if (degree >= 3) {
      const fallbackIso =
        (typeof ent.props?.last_recalled_at === 'string' && ent.props.last_recalled_at) ||
        (uniqueDays.length === 1
          ? new Date(uniqueDays[0] * 86400000).toISOString()
          : ent.start_date || ent.created_at);
      if (!fallbackIso) continue;
      lastMs = new Date(fallbackIso).getTime();
      if (!Number.isFinite(lastMs)) continue;
      baselineDays = 21;
    } else {
      continue;
    }

    const silentDays = Math.floor((nowMs - lastMs) / (1000 * 60 * 60 * 24));
    const thresholdDays = uniqueDays.length >= 2 ? Math.max(18, Math.round(baselineDays * 2.1)) : 28;
    if (silentDays < thresholdDays) continue;

    const absenceId = `abs:${ent.id.slice(0, 12)}:${Math.floor(silentDays / 14)}`;
    if (dismissedIds.has(absenceId) || dismissedIds.has(ent.id)) continue;

    const prompt =
      uniqueDays.length >= 2
        ? `You usually revisit ${ent.name} roughly every ${baselineDays} days — it's been ${silentDays} days. Did life get crowded, or did your focus shift?`
        : `${ent.name} is one of your core anchors (${degree} links), and it's been quiet for ${silentDays} days. Worth a quick check-in?`;

    const ratio = silentDays / Math.max(1, baselineDays);
    const score = ratio * (1 + Math.log1p(degree) * 0.4) * (ent.type === 'person' ? 1.2 : 1.0);

    candidates.push({
      id: absenceId,
      entityId: ent.id,
      entityName: ent.name,
      entityType: ent.type,
      baselineDays,
      silentDays,
      lastSeenIso: new Date(lastMs).toISOString(),
      prompt,
      score,
    });
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ score: _unused, ...item }) => item);
}

// ---- 7. Real Sleep Consolidation — Actionable Morning Proposals ----

export interface SavedHeuristic {
  id: string;
  text: string;
  domain: string;
  createdAt: string;
}

export type SleepProposalPayload =
  | {
      kind: 'heuristic';
      principle: string;
      domain: string;
      evidenceCount: number;
    }
  | {
      kind: 'bridge';
      srcId: string;
      srcName: string;
      srcLobe: string;
      dstId: string;
      dstName: string;
      dstLobe: string;
      relation: string;
      reason: string;
    }
  | {
      kind: 'merge';
      keepId: string;
      keepName: string;
      dropId: string;
      dropName: string;
      similarity: number;
    };

export interface SleepProposal {
  id: string;
  kind: 'heuristic' | 'bridge' | 'merge';
  title: string;
  description: string;
  confidence: number;
  payload: SleepProposalPayload;
}

const TOKEN_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'were', 'was',
  'about', 'into', 'your', 'their', 'been', 'they', 'will', 'would', 'there',
  'when', 'what', 'which', 'more', 'some', 'very', 'just', 'like', 'also',
  'around', 'over', 'after', 'before', 'really', 'going', 'went', 'today',
  'person', 'place', 'event', 'item', 'other', 'entity', 'memory', 'brain',
]);

function extractContentTokens(text: string): Set<string> {
  const tokens = new Set<string>();
  const matches = (text || '').toLowerCase().match(/[a-z]{4,}/g) || [];
  for (const t of matches) {
    if (!TOKEN_STOPWORDS.has(t)) tokens.add(t);
  }
  return tokens;
}

/**
 * Generates up to 3 concrete, 1-tap Sleep Consolidation proposals:
 * 1. Duplicate Merge (if near-duplicate entities exist)
 * 2. Cross-Lobe Bridge (links two unlinked memories in different brain lobes that share hidden context)
 * 3. Distilled Personal Principle / Heuristic (compresses recurring emotional or thematic patterns into wisdom)
 */
export function generateSleepProposals(params: {
  entities: Array<{
    id: string;
    name: string;
    type: string;
    summary?: string | null;
    lobeId?: string;
    lobeName?: string;
    props?: Record<string, any>;
    isDomainHub?: boolean;
    isCategory?: boolean;
  }>;
  edges: Array<{ src: string; dst: string; relation: string }>;
  entries: Array<{ id: string; raw_text: string; event_date?: string | null; entered_at?: string | null }>;
  duplicateCandidates: Array<{
    aId: string;
    aName: string;
    bId: string;
    bName: string;
    type: string;
    similarity: number;
  }>;
  degreeMap: Map<string, number>;
  meId: string;
  handledProposalIds?: Set<string>;
  existingHeuristics?: SavedHeuristic[];
  limit?: number;
}): SleepProposal[] {
  const {
    entities,
    edges,
    entries,
    duplicateCandidates,
    degreeMap,
    meId,
    handledProposalIds = new Set(),
    existingHeuristics = [],
    limit = 3,
  } = params;

  const proposals: SleepProposal[] = [];
  const entityById = new Map(entities.map((e) => [e.id, e]));
  const existingPrincipleTexts = new Set(
    existingHeuristics.map((h) => h.text.toLowerCase().trim())
  );

  // 1. 1-Click Duplicate Merge Proposal
  for (const dup of duplicateCandidates) {
    const aEnt = entityById.get(dup.aId);
    const bEnt = entityById.get(dup.bId);
    if (!aEnt || !bEnt) continue;
    const degA = degreeMap.get(dup.aId) || 0;
    const degB = degreeMap.get(dup.bId) || 0;
    const keepA = degA > degB || (degA === degB && dup.aName.length >= dup.bName.length);
    const keepId = keepA ? dup.aId : dup.bId;
    const keepName = keepA ? dup.aName : dup.bName;
    const dropId = keepA ? dup.bId : dup.aId;
    const dropName = keepA ? dup.bName : dup.aName;

    const id = `merge:${keepId.slice(0, 8)}:${dropId.slice(0, 8)}`;
    if (handledProposalIds.has(id)) continue;

    proposals.push({
      id,
      kind: 'merge',
      title: `Merge "${dropName}" into "${keepName}"`,
      description: `${Math.round(dup.similarity * 100)}% match (${dup.type}). Consolidates duplicate links and preserves "${dropName}" as an alias.`,
      confidence: dup.similarity,
      payload: {
        kind: 'merge',
        keepId,
        keepName,
        dropId,
        dropName,
        similarity: dup.similarity,
      },
    });
    break;
  }

  // Build adjacency & direct edge lookup
  const directPairs = new Set<string>();
  const neighbors = new Map<string, Set<string>>();
  for (const e of edges) {
    const key = e.src < e.dst ? `${e.src}|${e.dst}` : `${e.dst}|${e.src}`;
    directPairs.add(key);
    if (!neighbors.has(e.src)) neighbors.set(e.src, new Set());
    if (!neighbors.has(e.dst)) neighbors.set(e.dst, new Set());
    neighbors.get(e.src)!.add(e.dst);
    neighbors.get(e.dst)!.add(e.src);
  }

  const leafEntities = entities.filter(
    (e) =>
      e.id !== meId &&
      !e.isDomainHub &&
      !e.isCategory &&
      !e.props?.is_domain_hub &&
      !e.props?.is_category &&
      e.type !== 'dish' &&
      e.type !== 'item' &&
      !(e.type === 'other' && (degreeMap.get(e.id) || 0) <= 1)
  );

  // 2. Cross-Lobe Bridge Proposal (REM Recombination)
  const tokenMap = new Map<string, Set<string>>();
  for (const ent of leafEntities) {
    tokenMap.set(ent.id, extractContentTokens(`${ent.name} ${ent.summary || ''}`));
  }

  let bestBridge: {
    a: (typeof leafEntities)[number];
    b: (typeof leafEntities)[number];
    score: number;
    reason: string;
  } | null = null;

  const topLeaves = [...leafEntities]
    .sort((a, b) => (degreeMap.get(b.id) || 0) - (degreeMap.get(a.id) || 0))
    .slice(0, 45);

  for (let i = 0; i < topLeaves.length; i++) {
    for (let j = i + 1; j < topLeaves.length; j++) {
      const a = topLeaves[i];
      const b = topLeaves[j];
      if (!a.lobeId || !b.lobeId || a.lobeId === b.lobeId) continue;

      const pairKey = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
      if (directPairs.has(pairKey)) continue;

      const propId = `bridge:${pairKey.slice(0, 20)}`;
      if (handledProposalIds.has(propId)) continue;

      // Shared non-root neighbors
      const nA = neighbors.get(a.id) || new Set<string>();
      const nB = neighbors.get(b.id) || new Set<string>();
      const sharedNeighbors: string[] = [];
      for (const n of nA) {
        if (n !== meId && nB.has(n)) {
          const ne = entityById.get(n);
          if (ne && !ne.isDomainHub && !ne.isCategory) sharedNeighbors.push(ne.name);
        }
      }

      // Shared lexical tokens
      const tA = tokenMap.get(a.id) || new Set<string>();
      const tB = tokenMap.get(b.id) || new Set<string>();
      const sharedTokens: string[] = [];
      for (const t of tA) {
        if (tB.has(t)) sharedTokens.push(t);
      }

      // Shared entry co-mentions in raw text
      let sharedEntryCount = 0;
      const aLower = a.name.toLowerCase();
      const bLower = b.name.toLowerCase();
      if (aLower.length >= 3 && bLower.length >= 3) {
        for (const entry of entries.slice(0, 60)) {
          const raw = (entry.raw_text || '').toLowerCase();
          if (raw.includes(aLower) && raw.includes(bLower)) {
            sharedEntryCount++;
          }
        }
      }

      const score = sharedEntryCount * 3 + sharedNeighbors.length * 2 + sharedTokens.length * 1.4;
      if (score < 1.4) continue;

      let reason = '';
      if (sharedEntryCount > 0) {
        reason = `Both appear together in ${sharedEntryCount} of your memories across ${a.lobeName || a.lobeId} and ${b.lobeName || b.lobeId}.`;
      } else if (sharedNeighbors.length > 0) {
        reason = `Both connect indirectly through ${sharedNeighbors[0]} across different brain lobes.`;
      } else {
        reason = `Shared theme ("${sharedTokens.slice(0, 2).join('", "')}") across ${a.lobeName || a.lobeId} and ${b.lobeName || b.lobeId}.`;
      }

      if (!bestBridge || score > bestBridge.score) {
        bestBridge = { a, b, score, reason };
      }
    }
  }

  if (bestBridge) {
    const pairKey =
      bestBridge.a.id < bestBridge.b.id
        ? `${bestBridge.a.id}|${bestBridge.b.id}`
        : `${bestBridge.b.id}|${bestBridge.a.id}`;
    proposals.push({
      id: `bridge:${pairKey.slice(0, 20)}`,
      kind: 'bridge',
      title: `Link ${bestBridge.a.name} ↔ ${bestBridge.b.name}`,
      description: bestBridge.reason,
      confidence: Math.min(0.95, Number((0.6 + bestBridge.score * 0.08).toFixed(2))),
      payload: {
        kind: 'bridge',
        srcId: bestBridge.a.id,
        srcName: bestBridge.a.name,
        srcLobe: bestBridge.a.lobeName || bestBridge.a.lobeId || 'Cortex',
        dstId: bestBridge.b.id,
        dstName: bestBridge.b.name,
        dstLobe: bestBridge.b.lobeName || bestBridge.b.lobeId || 'Cortex',
        relation: 'echoes',
        reason: bestBridge.reason,
      },
    });
  }

  // 3. Distilled Personal Principle / Heuristic Proposals (Episodic -> Semantic Abstraction)
  const heuristicCandidates: Array<{
    id: string;
    domain: string;
    principle: string;
    evidenceCount: number;
    description: string;
  }> = [];

  // Pattern A: Energy-giving joy/awe/calm anchors
  const joyfulAnchors = leafEntities
    .map((e) => ({
      ent: e,
      affect:
        e.props?.affect && typeof e.props.affect.valence === 'number'
          ? (e.props.affect as AffectiveProfile)
          : analyzeEmotionalAffect(`${e.name} ${e.summary || ''}`),
    }))
    .filter((x) => x.affect.valence >= 0.35)
    .sort((a, b) => (degreeMap.get(b.ent.id) || 0) - (degreeMap.get(a.ent.id) || 0));

  if (joyfulAnchors.length >= 2) {
    const topNames = joyfulAnchors.slice(0, 3).map((x) => x.ent.name);
    heuristicCandidates.push({
      id: 'heuristic:energy_anchors_v1',
      domain: 'Energy & Fulfillment',
      principle: `Experiences anchored around ${topNames.join(', ')} consistently bring positive energy and clarity.`,
      evidenceCount: joyfulAnchors.length,
      description: `Synthesized from ${joyfulAnchors.length} high-valence memories in your graph.`,
    });
  }

  // Pattern B: Stress / delay / wait-time friction
  const stressEntries = entries.filter((e) => {
    const aff = analyzeEmotionalAffect(e.raw_text);
    return aff.emotion === 'stress' || /\b(wait time|delayed|blocked|3 hours|three hours|stuck)\b/i.test(e.raw_text || '');
  });
  if (stressEntries.length >= 1) {
    heuristicCandidates.push({
      id: 'heuristic:friction_timebox_v1',
      domain: 'Execution & Focus',
      principle:
        'Unplanned delays and long dependency waits reliably drain momentum — protect deep work with explicit timeboxes and async handoffs.',
      evidenceCount: stressEntries.length,
      description: `Distilled from ${stressEntries.length} high-friction work/schedule ${stressEntries.length === 1 ? 'entry' : 'entries'}.`,
    });
  }

  // Pattern C: Multi-domain reset / ambition pattern
  const resetEntries = entries.filter((e) =>
    /\b(reset|discipline|improve|income|career|fitness|habits|confidence)\b/i.test(e.raw_text || '')
  );
  if (resetEntries.length >= 1) {
    heuristicCandidates.push({
      id: 'heuristic:single_lever_reset_v1',
      domain: 'Growth & Habits',
      principle:
        'Trying to reset career, finances, fitness, and habits all at once creates cognitive friction; lasting change compounds fastest from one primary lever at a time.',
      evidenceCount: resetEntries.length,
      description: `Abstracted from ${resetEntries.length} self-reflection ${resetEntries.length === 1 ? 'entry' : 'entries'}.`,
    });
  }

  for (const hc of heuristicCandidates) {
    if (proposals.length >= limit) break;
    if (handledProposalIds.has(hc.id)) continue;
    if (existingPrincipleTexts.has(hc.principle.toLowerCase().trim())) continue;

    proposals.push({
      id: hc.id,
      kind: 'heuristic',
      title: `Save Principle · ${hc.domain}`,
      description: hc.principle,
      confidence: Math.min(0.92, Number((0.72 + hc.evidenceCount * 0.05).toFixed(2))),
      payload: {
        kind: 'heuristic',
        principle: hc.principle,
        domain: hc.domain,
        evidenceCount: hc.evidenceCount,
      },
    });
    // Cap at 1 heuristic per morning digest if we already have other proposals
    if (proposals.length >= 2) break;
  }

  return proposals.slice(0, limit);
}

// ---- 8. Living Self-Model / Cognitive Fingerprint ----

export interface CognitiveFingerprint {
  userName: string;
  coreValues: string[];
  energyGivers: string[];
  energyDrainers: string[];
  blindSpots: string[];
  personalPrinciples: string[];
  evolvedPerspectives: Array<{ entityName: string; text: string; date: string }>;
  voiceCadence: {
    avgWordsPerSentence: number;
    style: string;
    traits: string[];
  };
  promptBlock: string;
  updatedAt: string;
}

/**
 * Synthesizes a compact, grounded Cognitive Fingerprint ("how you think, feel, and decide")
 * from your real graph, Amygdala emotional history, Looking Back perspectives, and heuristics.
 */
export function buildCognitiveFingerprint(params: {
  userName: string;
  meId: string;
  entities: Array<{
    id: string;
    name: string;
    type: string;
    summary?: string | null;
    props?: Record<string, any>;
    isDomainHub?: boolean;
    isCategory?: boolean;
  }>;
  edges: Array<{ src: string; dst: string; relation: string }>;
  entries: Array<{ id: string; raw_text: string; event_date?: string | null; entered_at?: string | null }>;
  facts: Array<{ entity_id: string; key: string; value: string }>;
  savedHeuristics?: SavedHeuristic[];
  tensions?: Array<{ headline?: string; title?: string; description?: string; severity?: string }>;
}): CognitiveFingerprint {
  const {
    userName,
    meId,
    entities,
    edges,
    entries,
    facts,
    savedHeuristics = [],
    tensions = [],
  } = params;

  const degreeMap = new Map<string, number>();
  for (const e of edges) {
    degreeMap.set(e.src, (degreeMap.get(e.src) || 0) + 1);
    degreeMap.set(e.dst, (degreeMap.get(e.dst) || 0) + 1);
  }

  const leafEntities = entities.filter(
    (e) =>
      e.id !== meId &&
      !e.isDomainHub &&
      !e.isCategory &&
      !e.props?.is_domain_hub &&
      !e.props?.is_category
  );

  const GENERIC_CORE_NOISE = new Set([
    'database', 'others', 'other', 'karnataka', 'india', 'general', 'misc', 'notes', 'note',
    'platform', 'platforms', 'software', 'system', 'app', 'apps', 'data', 'items', 'food',
    'restaurants', 'restaurant', 'hotels', 'hotel', 'places', 'place', 'people', 'events',
  ]);

  const isMeaningfulLeaf = (e: (typeof leafEntities)[number]) =>
    e.type !== 'dish' &&
    e.type !== 'item' &&
    e.name.trim().length >= 3 &&
    !GENERIC_CORE_NOISE.has(e.name.trim().toLowerCase()) &&
    !(e.type === 'other' && (degreeMap.get(e.id) || 0) <= 1);

  // 1. Core Values & Enduring Pillars (highest degree + recall LTP)
  const coreValues = [...leafEntities]
    .filter(isMeaningfulLeaf)
    .sort((a, b) => {
      const scoreA = (degreeMap.get(a.id) || 0) * 1.4 + Number(a.props?.recall_count || 0) * 2;
      const scoreB = (degreeMap.get(b.id) || 0) * 1.4 + Number(b.props?.recall_count || 0) * 2;
      return scoreB - scoreA;
    })
    .slice(0, 5)
    .map((e) => e.name);

  // 2. Energy Givers vs. Energy Drainers (Amygdala valence across entities & entries)
  const scoredAffects = leafEntities
    .filter(isMeaningfulLeaf)
    .map((e) => ({
      name: e.name,
      degree: degreeMap.get(e.id) || 0,
      affect:
        e.props?.affect && typeof e.props.affect.valence === 'number'
          ? (e.props.affect as AffectiveProfile)
          : analyzeEmotionalAffect(`${e.name} ${e.summary || ''}`),
    }));

  const energyGivers = scoredAffects
    .filter((x) => x.affect.valence >= 0.25)
    .sort((a, b) => b.affect.valence + b.degree * 0.05 - (a.affect.valence + a.degree * 0.05))
    .slice(0, 4)
    .map((x) => `${x.name} (${x.affect.emotion})`);

  const drainerSet = new Set<string>();
  for (const x of scoredAffects.filter((x) => x.affect.valence <= -0.25).slice(0, 3)) {
    drainerSet.add(`${x.name} (${x.affect.emotion})`);
  }
  for (const entry of entries.slice(0, 25)) {
    const aff = analyzeEmotionalAffect(entry.raw_text);
    if (aff.emotion === 'stress' || aff.emotion === 'grief') {
      if (/\b(wait|delay|blocked|hours)\b/i.test(entry.raw_text || '')) {
        drainerSet.add('Unplanned delays & dependency waits');
      } else if (/\b(burnout|overwhelmed|deadline)\b/i.test(entry.raw_text || '')) {
        drainerSet.add('Overload & tight deadlines');
      }
    }
  }
  const energyDrainers = Array.from(drainerSet).slice(0, 3);

  // 3. Evolved Perspectives (Looking Back reconsolidation layers)
  const evolvedPerspectives: Array<{ entityName: string; text: string; date: string }> = [];
  for (const e of leafEntities) {
    const persp = Array.isArray(e.props?.perspectives) ? e.props.perspectives : [];
    if (persp.length > 0) {
      const latest = persp[0];
      if (latest?.text) {
        evolvedPerspectives.push({
          entityName: e.name,
          text: String(latest.text).slice(0, 160),
          date: latest.createdAt ? String(latest.createdAt).slice(0, 10) : '',
        });
      }
    }
  }
  evolvedPerspectives.sort((a, b) => b.date.localeCompare(a.date));

  // 4. Personal Principles (from accepted Sleep Consolidation heuristics + Me facts)
  const principleSet = new Set<string>();
  for (const h of savedHeuristics) {
    if (h.text) principleSet.add(h.text);
  }
  for (const f of facts) {
    if (f.entity_id === meId && f.key === 'personal_principle' && f.value) {
      principleSet.add(f.value);
    }
  }
  const personalPrinciples = Array.from(principleSet).slice(0, 5);

  // 5. Honest Blind Spots & Decision Patterns
  const blindSpots: string[] = [];
  for (const t of tensions.slice(0, 2)) {
    const headline = t.headline || t.title;
    if (headline) blindSpots.push(headline);
  }
  const hasResetPattern =
    leafEntities.some((e) => /reset/i.test(e.name)) ||
    entries.some((e) => /\b(broad reset|restart everything|overhaul)\b/i.test(e.raw_text || ''));
  if (hasResetPattern && blindSpots.length < 3) {
    blindSpots.push('Tendency to seek a broad multi-domain reset rather than isolating one small daily lever');
  }

  // 6. Voice Cadence from raw entries
  const sentences: string[] = [];
  let firstPersonHits = 0;
  let reflectiveHits = 0;
  for (const entry of entries.slice(0, 30)) {
    const raw = (entry.raw_text || '').trim();
    if (raw.length < 15) continue;
    const parts = raw.split(/[.!?\n]+/).map((s) => s.trim()).filter((s) => s.length >= 6);
    sentences.push(...parts);
    if (/\b(i |i'm|my |me )\b/i.test(raw)) firstPersonHits++;
    if (/\b(think|feel|want|realize|wonder|plan|remember|enjoyed|really)\b/i.test(raw)) {
      reflectiveHits++;
    }
  }

  const totalWords = sentences.reduce((sum, s) => sum + s.split(/\s+/).filter(Boolean).length, 0);
  const avgWordsPerSentence =
    sentences.length > 0 ? Math.round((totalWords / sentences.length) * 10) / 10 : 14;

  const traits: string[] = [];
  if (avgWordsPerSentence <= 13) traits.push('concise & direct');
  else if (avgWordsPerSentence <= 20) traits.push('conversational & grounded');
  else traits.push('detailed & narrative');

  if (reflectiveHits >= Math.max(2, Math.floor(entries.length * 0.2))) {
    traits.push('self-reflective');
  }
  if (firstPersonHits >= Math.max(2, Math.floor(entries.length * 0.2))) {
    traits.push('candid first-person observer');
  }
  if (traits.length < 2) traits.push('practical & observant');

  const style = traits.join(', ');

  // 7. Compact system-prompt block for Virtual Twin & Claude MCP
  const blockLines: string[] = [
    `COGNITIVE FINGERPRINT (${userName}):`,
    coreValues.length > 0 ? `- Core Anchors: ${coreValues.join(', ')}` : null,
    energyGivers.length > 0 ? `- Energy Givers: ${energyGivers.join(', ')}` : null,
    energyDrainers.length > 0 ? `- Known Energy Drainers: ${energyDrainers.join(', ')}` : null,
    personalPrinciples.length > 0
      ? `- Distilled Personal Principles: ${personalPrinciples.slice(0, 3).join(' | ')}`
      : null,
    blindSpots.length > 0 ? `- Active Blind Spots / Tensions: ${blindSpots.join(' | ')}` : null,
    evolvedPerspectives.length > 0
      ? `- Recent "Looking Back" Perspectives: ${evolvedPerspectives
          .slice(0, 2)
          .map((p) => `${p.entityName}: "${p.text}"`)
          .join(' | ')}`
      : null,
    `- Natural Voice Cadence: ${style} (~${avgWordsPerSentence} words/sentence). Match this candid, grounded rhythm without sounding clinical or robotic.`,
  ].filter((x): x is string => Boolean(x));

  return {
    userName,
    coreValues,
    energyGivers,
    energyDrainers,
    blindSpots,
    personalPrinciples,
    evolvedPerspectives: evolvedPerspectives.slice(0, 4),
    voiceCadence: {
      avgWordsPerSentence,
      style,
      traits,
    },
    promptBlock: blockLines.join('\n'),
    updatedAt: new Date().toISOString(),
  };
}
