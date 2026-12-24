/**
 * Cognitive Memory Engine
 *
 * Implements biologically grounded memory mechanics without requiring external LLM calls
 * or unapplied database migrations:
 * 1. Salience & Promotion Gate (episodic trivia folds into parent events; meaningful/repeated
 *    entities promote to semantic graph nodes).
 * 2. Ebbinghaus Recency & Synaptic Weighting (nodes brighten with recency & salience;
 *    co-occurring edges strengthen via Hebbian learning).
 * 3. Spreading Activation Recall (2-hop decaying activation across the memory graph).
 * 4. Prospective Memory / Open Loop Extraction (detects promises, tasks, and intentions).
 */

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
  createdAt?: string | null;
  startDate?: string | null;
  lastMentionAt?: string | null;
  props?: Record<string, any>;
}

export interface CognitiveMetrics {
  salience: number; // [0.15, 1.0] — importance & structural weight
  recency: number;  // [0.22, 1.0] — Ebbinghaus retention brightness
  strength: number; // [0.15, 1.0] — combined synaptic persistence
  isEpisodicDetail: boolean;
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

export interface SpreadingActivationResult {
  activated: Array<{ id: string; score: number; hop: number }>;
  seedIds: string[];
}

const EPISODIC_TRIVIA_TYPES = new Set(['dish', 'item', 'other']);
const ALWAYS_PROMOTE_TYPES = new Set(['person', 'place', 'org', 'school', 'event', 'period', 'movie', 'show', 'book', 'restaurant']);

/**
 * Ebbinghaus retention curve R = exp(-t / S) with soft floor so memories never vanish completely
 * ("I can get old and forget, but this should not").
 */
export function computeEbbinghausRecency(
  lastActiveIso?: string | null,
  mentionCount = 1,
  nowMs: number = Date.now()
): number {
  if (!lastActiveIso) return 0.55;
  const ts = new Date(lastActiveIso).getTime();
  if (!Number.isFinite(ts)) return 0.55;

  const daysAgo = Math.max(0, (nowMs - ts) / (1000 * 60 * 60 * 24));
  // Stability S grows with repetitions (spaced repetition effect): 14 days base + 21 days per repeat
  const stabilityDays = 14 + Math.max(0, mentionCount - 1) * 21;
  const retention = Math.exp(-daysAgo / stabilityDays);
  // Floor at 0.25 so old memories stay softly visible and recoverable forever
  return Number((0.25 + 0.75 * retention).toFixed(3));
}

/**
 * Computes biological salience & synaptic persistence for a graph node.
 */
export function computeNodeCognitiveMetrics(
  node: CognitiveNodeInput,
  nowMs: number = Date.now()
): CognitiveMetrics {
  if (node.isUser) {
    return { salience: 1.0, recency: 1.0, strength: 1.0, isEpisodicDetail: false };
  }
  if (node.isDomainHub) {
    return { salience: 0.92, recency: 0.95, strength: 0.94, isEpisodicDetail: false };
  }
  if (node.isCategory) {
    return { salience: 0.72, recency: 0.85, strength: 0.78, isEpisodicDetail: false };
  }

  const mentions = Math.max(1, node.mentionCount || 1);
  const degree = Math.max(0, node.connectionCount || 0);
  const isPinned = Boolean(node.props?.pinned);

  const recency = computeEbbinghausRecency(
    node.lastMentionAt || node.startDate || node.createdAt,
    mentions,
    nowMs
  );

  // Salience grows logarithmically with connections + mentions + emotional/tension flags
  const degreeBoost = Math.min(0.45, Math.log1p(degree) * 0.2);
  const mentionBoost = Math.min(0.3, Math.log1p(mentions - 1) * 0.18);
  const typeBoost = ALWAYS_PROMOTE_TYPES.has(node.type) ? 0.14 : 0.04;
  const tensionBoost = node.isTension ? 0.22 : 0;
  const pinBoost = isPinned ? 0.35 : 0;

  const salience = Math.min(1.0, Math.max(0.18, 0.22 + degreeBoost + mentionBoost + typeBoost + tensionBoost + pinBoost));
  const strength = Math.min(1.0, salience * 0.65 + recency * 0.35);

  const isEpisodicDetail =
    EPISODIC_TRIVIA_TYPES.has(node.type) &&
    mentions <= 1 &&
    degree <= 1 &&
    !node.isTension &&
    !isPinned;

  return {
    salience: Number(salience.toFixed(3)),
    recency: Number(recency.toFixed(3)),
    strength: Number(strength.toFixed(3)),
    isEpisodicDetail,
  };
}

/**
 * Salience Promotion Gate for ingestion:
 * Prevents one-off episodic trivia (e.g. "boiled sweet corn", "tea", "cigarettes") from
 * creating dozens of permanent leaf nodes during a single memory dump.
 * Instead, folds unpromoted trivia into facts on the parent event (or 'me') while
 * keeping named people, places, orgs, media, events, existing graph nodes, and repeated items.
 */
export function applySaliencePromotionGate<
  TEnt extends { temp_id: string; name: string; type: string; summary?: string | null; match?: { existing_id: string | null } | null; props?: Record<string, any> },
  TEdge extends { src_temp_id: string; dst_temp_id: string; relation: string },
  TFact extends { entity_temp_id: string; key: string; value: string }
>(
  entities: TEnt[],
  edges: TEdge[],
  facts: TFact[],
  rawText: string
): { entities: TEnt[]; edges: TEdge[]; facts: TFact[]; foldedCount: number } {
  // Only apply folding when a single entry attempts to spawn many entities (>6)
  if (entities.length <= 6) {
    return { entities, edges, facts, foldedCount: 0 };
  }

  const lowerText = rawText.toLowerCase();
  const primaryEvent = entities.find(e => e.type === 'event' && e.temp_id !== 'me');
  const foldTargetTempId = primaryEvent ? primaryEvent.temp_id : 'me';

  // Count how many edges touch each entity inside this extraction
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

    // Count verbatim mentions in the raw entry (repeated items in the same story are salient)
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
      // Fold episodic detail into a grounded fact on the parent event / 'me'
      foldedCount++;
      addedFacts.push({
        entity_temp_id: foldTargetTempId,
        key: ent.type === 'dish' ? 'food_detail' : 'episode_detail',
        value: ent.summary ? `${ent.name} (${ent.summary})` : ent.name,
      } as TFact);
    }
  }

  const keptEdges = edges.filter(e => keptIds.has(e.src_temp_id) && keptIds.has(e.dst_temp_id));
  const remappedFacts = facts.map(f =>
    keptIds.has(f.entity_temp_id) ? f : { ...f, entity_temp_id: foldTargetTempId }
  );

  return {
    entities: keptEntities,
    edges: keptEdges,
    facts: [...remappedFacts, ...addedFacts],
    foldedCount,
  };
}

/**
 * Spreading Activation (Collins & Loftus):
 * Starts from seed nodes (activation = 1.0) and propagates outward 2 hops,
 * decaying by hop and modulated by Hebbian edge weight.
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

const OPEN_LOOP_PATTERNS: RegExp[] = [
  /\b(?:i\s+)?(?:need to|have to|must|should|want to|plan to|planning to|gotta|going to)\s+([^.!?\n]{4,110})/i,
  /\b(?:remind me to|don't forget to|remember to|todo:?)\s+([^.!?\n]{4,110})/i,
  /\b(?:haven't|still need to|pending|follow up with|call|message|visit)\s+([^.!?\n]{4,100})/i,
];

/**
 * Extracts prospective memory "open loops" (promises to yourself) deterministically
 * from raw journal entries.
 */
export function extractOpenLoopsFromEntries(
  entries: Array<{ id: string; raw_text: string; event_date?: string | null; entered_at?: string | null; created_at?: string | null }>,
  knownEntityNames: string[] = [],
  resolvedIds: Set<string> = new Set(),
  limit = 6
): OpenLoopItem[] {
  const loops: OpenLoopItem[] = [];
  const seenText = new Set<string>();
  const lowerEntities = knownEntityNames
    .filter(n => n && n.length >= 3)
    .map(n => ({ raw: n, lower: n.toLowerCase() }));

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
        const matchedEntity = lowerEntities.find(e => lowerTask.includes(e.lower))?.raw || null;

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
