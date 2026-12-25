/**
 * Autonomous Cognitive Synthesis Engine ("Subconscious Dreaming")
 * Connects dots across career, wealth, fitness, execution, and social dynamics.
 * Computes live Life Vector Scores (0-100), Active Cognitive Tensions,
 * Prediction Error Alerts, Pattern Alerts, and Reconsolidation Diffs.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { chatJSON } from './llm';
import { getOrCreateMeEntity } from './db';
import { BrainLobeId, mapEntityToBrainLobe } from './graph/neural-atlas';
import { z } from 'zod';

export interface LifeVectors {
  career_score: number;      // 0-100
  finance_score: number;     // 0-100
  fitness_score: number;     // 0-100
  execution_score: number;   // 0-100
  mindset_score: number;     // 0-100
  daily_thought: string;
  updated_at: string;
}

export interface CognitiveTension {
  id: string;
  dimension: 'career_wealth' | 'execution_ambition' | 'finance_debt' | 'health_vitality' | 'social_dating';
  headline: string;
  analysis: string;
  actionable_directive: string;
  severity: 'critical' | 'moderate' | 'observation';
  related_entities: string[];
}

export interface PredictionErrorAlert {
  id: string;
  title: string;
  expected: string;
  observed: string;
  delta_severity: 'high' | 'medium' | 'low';
  related_entities: string[];
  detected_at: string;
}

export interface PatternAlert {
  id: string;
  pattern_name: string;
  signal_strength: string; // e.g. '3 entries · recurring'
  summary: string;
  lobe?: BrainLobeId;
  related_entities: string[];
}

export interface ReconsolidationDiff {
  id: string;
  entity_id: string;
  entity_name: string;
  key: string;
  previous_value: string;
  current_value: string;
  changed_at: string;
}

export interface MindState {
  vectors: LifeVectors;
  tensions: CognitiveTension[];
  prediction_errors?: PredictionErrorAlert[];
  pattern_alerts?: PatternAlert[];
  reconsolidation_diffs?: ReconsolidationDiff[];
  lastSynthesized: string;
}

const synthesisSchema = z.object({
  vectors: z.object({
    career_score: z.number().min(0).max(100).describe("Score representing alignment with career trajectory targets"),
    finance_score: z.number().min(0).max(100).describe("Score representing debt clearance and budget control"),
    fitness_score: z.number().min(0).max(100).describe("Score representing physical conditioning toward goals"),
    execution_score: z.number().min(0).max(100).describe("Score representing daily consistency vs over-planning"),
    mindset_score: z.number().min(0).max(100).describe("Score representing mental clarity and self-awareness")
  }),
  daily_thought: z.string().describe("First-person unfiltered subconscious reflection (2-3 punchy sentences) speaking directly to self"),
  tensions: z.array(z.object({
    dimension: z.enum(['career_wealth', 'execution_ambition', 'finance_debt', 'health_vitality', 'social_dating']),
    headline: z.string().describe("Sharp, incisive title of the internal conflict or challenge"),
    analysis: z.string().describe("Deep psychological and strategic breakdown connecting specific facts"),
    actionable_directive: z.string().describe("One high-leverage immediate move to resolve this tension"),
    severity: z.enum(['critical', 'moderate', 'observation']),
    related_entities: z.array(z.string()).default([])
  }))
});

interface GraphEntityRow {
  id: string;
  name: string;
  type: string;
  summary?: string | null;
  props?: Record<string, any> | null;
  start_date?: string | null;
  end_date?: string | null;
}

interface GraphFactRow {
  id?: string;
  key: string;
  value: string;
  entity_id: string;
  invalidated_at?: string | null;
  supersedes_fact_id?: string | null;
  learned_at?: string | null;
  as_of?: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
}

interface GraphEdgeRow {
  src: string;
  dst: string;
  relation: string;
  props?: Record<string, any> | null;
  occurred_on?: string | null;
  created_at?: string | null;
}

interface GraphEntryRow {
  raw_text: string;
  event_date?: string | null;
  entered_at?: string | null;
}

/**
 * Fetches active facts (`invalidated_at IS NULL`) with a graceful fallback
 * if the database schema predates bi-temporal fact columns.
 */
async function fetchActiveFacts(supabase: SupabaseClient, userId: string, limit = 150): Promise<GraphFactRow[]> {
  const { data, error } = await supabase
    .from('facts')
    .select('id, key, value, entity_id, learned_at, as_of, valid_from')
    .eq('user_id', userId)
    .is('invalidated_at', null)
    .limit(limit);

  if (!error && data) {
    return data as GraphFactRow[];
  }

  // Fallback for legacy schemas without invalidated_at / valid_from
  const fallback = await supabase
    .from('facts')
    .select('id, key, value, entity_id, as_of')
    .eq('user_id', userId)
    .limit(limit);

  return (fallback.data || []) as GraphFactRow[];
}

/**
 * Computes Reconsolidation Diffs by pairing invalidated historical facts
 * with their newer active replacement assertions (and optional entity_state_ledger transitions).
 */
export async function computeReconsolidationDiffs(
  supabase: SupabaseClient,
  userId: string
): Promise<ReconsolidationDiff[]> {
  const diffs: ReconsolidationDiff[] = [];
  const seenKeys = new Set<string>();

  try {
    const { data: invalidatedFacts, error: invError } = await supabase
      .from('facts')
      .select('id, entity_id, key, value, invalidated_at, valid_to, learned_at')
      .eq('user_id', userId)
      .not('invalidated_at', 'is', null)
      .order('invalidated_at', { ascending: false })
      .limit(25);

    if (!invError && invalidatedFacts && invalidatedFacts.length > 0) {
      const entityIds = Array.from(new Set(invalidatedFacts.map(f => f.entity_id).filter(Boolean)));
      let activeRes = await supabase
        .from('facts')
        .select('id, entity_id, key, value, supersedes_fact_id, learned_at, valid_from, as_of')
        .eq('user_id', userId)
        .in('entity_id', entityIds)
        .is('invalidated_at', null)
        .limit(100);

      if (activeRes.error && (activeRes.error.code === '42703' || activeRes.error.message?.includes('supersedes_fact_id'))) {
        activeRes = await supabase
          .from('facts')
          .select('id, entity_id, key, value, learned_at, valid_from, as_of')
          .eq('user_id', userId)
          .in('entity_id', entityIds)
          .is('invalidated_at', null)
          .limit(100) as any;
      }

      const entRes = await supabase
        .from('entities')
        .select('id, name')
        .eq('user_id', userId)
        .in('id', entityIds)
        .is('deleted_at', null);

      const entityNameMap = new Map<string, string>(
        (entRes.data || []).map((e: any) => [e.id, e.name])
      );
      const activeFacts = (activeRes.data || []) as GraphFactRow[];

      for (const oldFact of invalidatedFacts as GraphFactRow[]) {
        const replacement =
          activeFacts.find(f => f.supersedes_fact_id && f.supersedes_fact_id === oldFact.id) ||
          activeFacts.find(
            f =>
              f.entity_id === oldFact.entity_id &&
              f.key.toLowerCase() === oldFact.key.toLowerCase() &&
              String(f.value).trim() !== String(oldFact.value).trim()
          );

        if (!replacement) continue;

        const dedupeKey = `${oldFact.entity_id}:${oldFact.key.toLowerCase()}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);

        diffs.push({
          id: `diff-fact-${oldFact.id || dedupeKey}`,
          entity_id: oldFact.entity_id,
          entity_name: entityNameMap.get(oldFact.entity_id) || 'Memory Node',
          key: oldFact.key,
          previous_value: String(oldFact.value),
          current_value: String(replacement.value),
          changed_at:
            replacement.learned_at ||
            oldFact.invalidated_at ||
            replacement.valid_from ||
            replacement.as_of ||
            new Date().toISOString()
        });
      }
    }
  } catch (err) {
    console.warn('[subconscious] Fact reconsolidation diff query skipped:', err);
  }

  // Also check 4D entity_state_ledger transitions if available
  try {
    const { data: ledgerRows, error: ledgerErr } = await supabase
      .from('entity_state_ledger')
      .select('id, entity_id, props, valid_from, valid_to')
      .eq('user_id', userId)
      .order('valid_from', { ascending: false })
      .limit(30);

    if (!ledgerErr && ledgerRows && ledgerRows.length > 1) {
      const byEntity = new Map<string, any[]>();
      for (const row of ledgerRows) {
        if (!byEntity.has(row.entity_id)) byEntity.set(row.entity_id, []);
        byEntity.get(row.entity_id)!.push(row);
      }

      const ledgerEntIds = Array.from(byEntity.keys());
      const { data: entRows } = await supabase
        .from('entities')
        .select('id, name')
        .eq('user_id', userId)
        .in('id', ledgerEntIds);
      const entNames = new Map<string, string>((entRows || []).map((e: any) => [e.id, e.name]));

      for (const [entityId, states] of byEntity.entries()) {
        if (states.length < 2) continue;
        const latest = states[0];
        const previous = states[1];
        const latestProps = (latest.props || {}) as Record<string, any>;
        const prevProps = (previous.props || {}) as Record<string, any>;

        for (const key of Object.keys(latestProps)) {
          if (['mind_state', 'is_user', 'is_domain_hub', 'is_category', 'level', 'domain'].includes(key)) {
            continue;
          }
          const prevVal = prevProps[key];
          const currVal = latestProps[key];
          if (
            prevVal !== undefined &&
            currVal !== undefined &&
            typeof currVal !== 'object' &&
            typeof prevVal !== 'object' &&
            String(prevVal) !== String(currVal)
          ) {
            const dedupeKey = `${entityId}:${key.toLowerCase()}`;
            if (seenKeys.has(dedupeKey)) continue;
            seenKeys.add(dedupeKey);

            diffs.push({
              id: `diff-ledger-${latest.id}-${key}`,
              entity_id: entityId,
              entity_name: entNames.get(entityId) || 'Memory Node',
              key,
              previous_value: String(prevVal),
              current_value: String(currVal),
              changed_at: latest.valid_from || new Date().toISOString()
            });
          }
        }
      }
    }
  } catch {
    // Optional table entity_state_ledger not present — ignore cleanly
  }

  return diffs
    .sort((a, b) => new Date(b.changed_at).getTime() - new Date(a.changed_at).getTime())
    .slice(0, 10);
}

function resolveEntityLobe(
  entity: GraphEntityRow,
  parentHubByEntity: Map<string, string>
): BrainLobeId {
  const domainName =
    entity.props?.domain ||
    parentHubByEntity.get(entity.id) ||
    undefined;
  return mapEntityToBrainLobe({
    name: entity.name,
    type: entity.type,
    isUser: Boolean(entity.props?.is_user),
    isDomainHub: Boolean(entity.props?.is_domain_hub),
    domainName
  });
}

/**
 * Deterministic graph analyzer that surfaces Prediction Errors and Pattern Alerts
 * strictly grounded in existing entities, facts, edges, entries, and reconsolidation diffs.
 */
export function computeDeterministicPatternsAndErrors(
  entities: GraphEntityRow[],
  facts: GraphFactRow[],
  edges: GraphEdgeRow[],
  entries: GraphEntryRow[],
  diffs: ReconsolidationDiff[]
): {
  prediction_errors: PredictionErrorAlert[];
  pattern_alerts: PatternAlert[];
} {
  const nowIso = new Date().toISOString();
  const entMap = new Map<string, GraphEntityRow>(entities.map(e => [e.id, e]));
  const degreeMap = new Map<string, number>();
  const lastTouchMap = new Map<string, string>();
  const adjMap = new Map<string, Set<string>>();

  for (const e of entities) {
    degreeMap.set(e.id, 0);
    adjMap.set(e.id, new Set());
  }

  for (const edge of edges) {
    degreeMap.set(edge.src, (degreeMap.get(edge.src) || 0) + 1);
    degreeMap.set(edge.dst, (degreeMap.get(edge.dst) || 0) + 1);
    adjMap.get(edge.src)?.add(edge.dst);
    adjMap.get(edge.dst)?.add(edge.src);

    const ts = edge.occurred_on || edge.created_at;
    if (ts) {
      const prevSrc = lastTouchMap.get(edge.src);
      if (!prevSrc || ts > prevSrc) lastTouchMap.set(edge.src, ts);
      const prevDst = lastTouchMap.get(edge.dst);
      if (!prevDst || ts > prevDst) lastTouchMap.set(edge.dst, ts);
    }
  }

  // BFS from domain hubs to infer canonical domain for each entity
  const parentHubByEntity = new Map<string, string>();
  const queue: { id: string; domain: string }[] = [];
  for (const e of entities) {
    if (e.props?.is_domain_hub) {
      parentHubByEntity.set(e.id, e.name);
      queue.push({ id: e.id, domain: e.name });
    }
  }
  while (queue.length > 0) {
    const { id, domain } = queue.shift()!;
    for (const edge of edges) {
      if (edge.src === id && !parentHubByEntity.has(edge.dst)) {
        const target = entMap.get(edge.dst);
        if (target && !target.props?.is_user && !target.props?.is_domain_hub) {
          parentHubByEntity.set(edge.dst, domain);
          queue.push({ id: edge.dst, domain });
        }
      }
    }
  }

  const leafEntities = entities.filter(
    e => !e.props?.is_user && !e.props?.is_domain_hub && !e.props?.is_category
  );

  // --- 1. PREDICTION ERRORS ---
  const prediction_errors: PredictionErrorAlert[] = [];

  // A. Reconsolidation drift / belief update expectation mismatch
  for (const diff of diffs.slice(0, 2)) {
    prediction_errors.push({
      id: `pe-diff-${diff.id}`,
      title: `${diff.entity_name}: ${diff.key.replace(/_/g, ' ')} recalibration`,
      expected: `Prior recorded state: "${diff.previous_value}"`,
      observed: `Updated reality: "${diff.current_value}"`,
      delta_severity: /target|debt|goal|salary|workout|budget|status|relocation/i.test(diff.key) ? 'high' : 'medium',
      related_entities: [diff.entity_name],
      detected_at: diff.changed_at || nowIso
    });
  }

  // B. Sentiment / rating friction vs high expectation
  const frictionEdges = edges.filter(
    ed =>
      ed.props?.sentiment === 'bad' ||
      (typeof ed.props?.rating_10 === 'number' && ed.props.rating_10 <= 5.5)
  );
  if (frictionEdges.length > 0) {
    const edge = frictionEdges[0];
    const targetEnt = entMap.get(edge.dst) || entMap.get(edge.src);
    if (targetEnt && !targetEnt.props?.is_user) {
      const ratingStr = typeof edge.props?.rating_10 === 'number' ? `rated ${edge.props.rating_10}/10` : 'marked with negative sentiment';
      prediction_errors.push({
        id: `pe-friction-${targetEnt.id}`,
        title: `Friction signal around ${targetEnt.name}`,
        expected: 'Positive alignment or smooth progress',
        observed: `Recorded edge (${edge.relation}) ${ratingStr}${edge.props?.quote ? `: "${edge.props.quote}"` : ''}`,
        delta_severity: typeof edge.props?.rating_10 === 'number' && edge.props.rating_10 <= 4 ? 'high' : 'medium',
        related_entities: [targetEnt.name],
        detected_at: nowIso
      });
    }
  }

  // C. Target/Goal facts vs recent entry execution cadence
  const goalFacts = facts.filter(f =>
    /target|goal|habit|cadence|budget|streak|plan|workout/i.test(`${f.key} ${f.value}`)
  );
  const recentTexts = entries.slice(0, 8).map(e => e.raw_text.toLowerCase()).join(' ');
  for (const gf of goalFacts) {
    if (prediction_errors.length >= 4) break;
    const owner = entMap.get(gf.entity_id);
    if (!owner) continue;
    const ownerLower = owner.name.toLowerCase();
    const mentionedRecently =
      !owner.props?.is_user && recentTexts.includes(ownerLower);
    const keyWords = gf.value.toLowerCase().split(/\s+/).filter(w => w.length > 4);
    const hasRecentSignal = mentionedRecently || keyWords.some(w => recentTexts.includes(w));

    if (!hasRecentSignal && entries.length > 0) {
      prediction_errors.push({
        id: `pe-goal-${gf.entity_id}-${gf.key}`,
        title: `Unverified execution on ${owner.props?.is_user ? gf.key.replace(/_/g, ' ') : owner.name}`,
        expected: `${gf.key.replace(/_/g, ' ')}: ${gf.value}`,
        observed: `No matching progress signal in the last ${Math.min(entries.length, 8)} journal entries`,
        delta_severity: 'medium',
        related_entities: owner.props?.is_user ? [] : [owner.name],
        detected_at: nowIso
      });
    }
  }

  // D. Stale high-degree entities (> 45 days since last recorded touch)
  const cutoffMs = Date.now() - 45 * 24 * 60 * 60 * 1000;
  const staleHubs = leafEntities
    .filter(e => (degreeMap.get(e.id) || 0) >= 2)
    .filter(e => {
      const last = lastTouchMap.get(e.id);
      if (!last) return false;
      const ms = new Date(last).getTime();
      return Number.isFinite(ms) && ms < cutoffMs;
    })
    .slice(0, 2);

  for (const stale of staleHubs) {
    if (prediction_errors.length >= 4) break;
    const last = lastTouchMap.get(stale.id) || 'earlier';
    prediction_errors.push({
      id: `pe-stale-${stale.id}`,
      title: `Dormant high-degree node: ${stale.name}`,
      expected: `Active engagement (${degreeMap.get(stale.id)} connected pathways)`,
      observed: `Last recorded activity on ${last.slice(0, 10)} (>45 days ago)`,
      delta_severity: 'low',
      related_entities: [stale.name],
      detected_at: nowIso
    });
  }

  // --- 2. PATTERN ALERTS ---
  const pattern_alerts: PatternAlert[] = [];

  // A. Recurring entity mentions across entries
  const entryMentionCounts = new Map<string, number>();
  for (const ent of leafEntities) {
    if (ent.name.length < 3) continue;
    const lowerName = ent.name.toLowerCase();
    let count = 0;
    for (const entry of entries) {
      if (entry.raw_text.toLowerCase().includes(lowerName)) {
        count++;
      }
    }
    if (count >= 2) {
      entryMentionCounts.set(ent.id, count);
    }
  }

  const topRecurring = Array.from(entryMentionCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);

  for (const [entId, count] of topRecurring) {
    const ent = entMap.get(entId);
    if (!ent) continue;
    const lobe = resolveEntityLobe(ent, parentHubByEntity);
    pattern_alerts.push({
      id: `pat-rec-${ent.id}`,
      pattern_name: `Recurring Anchor: ${ent.name}`,
      signal_strength: `${count} entries · recurring`,
      summary: `${ent.name} (${ent.type}) surfaces repeatedly across your timeline, anchoring activity in the ${lobe} region.`,
      lobe,
      related_entities: [ent.name]
    });
  }

  // B. Cross-lobe bridge nodes
  const crossLobeNodes: { ent: GraphEntityRow; lobes: Set<BrainLobeId>; primaryLobe: BrainLobeId; related: string[] }[] = [];
  for (const ent of leafEntities) {
    const ownLobe = resolveEntityLobe(ent, parentHubByEntity);
    const neighborLobes = new Set<BrainLobeId>([ownLobe]);
    const relatedNames: string[] = [ent.name];

    for (const nId of adjMap.get(ent.id) || []) {
      const nEnt = entMap.get(nId);
      if (!nEnt || nEnt.props?.is_user) continue;
      const nLobe = resolveEntityLobe(nEnt, parentHubByEntity);
      if (nLobe !== ownLobe) {
        neighborLobes.add(nLobe);
        if (!nEnt.props?.is_category && !nEnt.props?.is_domain_hub && relatedNames.length < 4) {
          relatedNames.push(nEnt.name);
        }
      }
    }

    if (neighborLobes.size >= 2) {
      crossLobeNodes.push({ ent, lobes: neighborLobes, primaryLobe: ownLobe, related: relatedNames });
    }
  }

  crossLobeNodes.sort((a, b) => b.lobes.size - a.lobes.size);
  for (const bridge of crossLobeNodes.slice(0, 2)) {
    const lobeList = Array.from(bridge.lobes).join(' ↔ ');
    pattern_alerts.push({
      id: `pat-bridge-${bridge.ent.id}`,
      pattern_name: `Cross-Lobe Bridge: ${bridge.ent.name}`,
      signal_strength: `${bridge.lobes.size} brain lobes · bridge`,
      summary: `${bridge.ent.name} links neural pathways across ${lobeList}, acting as an interdisciplinary connector in your graph.`,
      lobe: bridge.primaryLobe,
      related_entities: bridge.related
    });
  }

  // C. Dominant lobe concentration
  const lobeCounts = new Map<BrainLobeId, GraphEntityRow[]>();
  for (const ent of leafEntities) {
    const lobe = resolveEntityLobe(ent, parentHubByEntity);
    if (!lobeCounts.has(lobe)) lobeCounts.set(lobe, []);
    lobeCounts.get(lobe)!.push(ent);
  }
  const sortedLobes = Array.from(lobeCounts.entries()).sort((a, b) => b[1].length - a[1].length);
  if (sortedLobes.length > 0 && sortedLobes[0][1].length >= 2) {
    const [topLobe, lobeEnts] = sortedLobes[0];
    pattern_alerts.push({
      id: `pat-lobe-${topLobe}`,
      pattern_name: `Cognitive Gravity in ${topLobe.charAt(0).toUpperCase() + topLobe.slice(1)} Lobe`,
      signal_strength: `${lobeEnts.length} active nodes · dominant`,
      summary: `Your highest density of active concepts (${lobeEnts.slice(0, 3).map(e => e.name).join(', ')}) clusters in the ${topLobe} lobe.`,
      lobe: topLobe,
      related_entities: lobeEnts.slice(0, 3).map(e => e.name)
    });
  }

  return {
    prediction_errors: prediction_errors.slice(0, 4),
    pattern_alerts: pattern_alerts.slice(0, 5)
  };
}

/**
 * Deterministic MindState fallback when external LLM synthesis is unavailable.
 */
function buildDeterministicMindState(
  entities: GraphEntityRow[],
  facts: GraphFactRow[],
  edges: GraphEdgeRow[],
  entries: GraphEntryRow[],
  prediction_errors: PredictionErrorAlert[],
  pattern_alerts: PatternAlert[],
  reconsolidation_diffs: ReconsolidationDiff[]
): MindState {
  const nowIso = new Date().toISOString();
  const leafCount = entities.filter(e => !e.props?.is_user && !e.props?.is_domain_hub && !e.props?.is_category).length;

  const hasDomain = (regex: RegExp) =>
    entities.some(e => regex.test(`${e.name} ${e.summary || ''} ${e.props?.domain || ''}`)) ||
    facts.some(f => regex.test(`${f.key} ${f.value}`));

  const careerScore = hasDomain(/career|engineer|software|tech|react|typescript|next|work|job/i) ? 74 : 55;
  const financeScore = hasDomain(/finance|wealth|invest|debt|budget|savings|mutual|sip|tax/i) ? 68 : 52;
  const fitnessScore = hasDomain(/fitness|gym|workout|deadlift|bench|squat|run|health|sleep|protein/i) ? 64 : 48;
  const executionScore = Math.min(88, 48 + Math.min(entries.length * 3, 28) + Math.min(leafCount, 12));
  const mindsetScore = Math.min(86, 54 + Math.min(facts.length * 2, 22) + (reconsolidation_diffs.length > 0 ? 6 : 0));

  const tensions: CognitiveTension[] = [];

  if (prediction_errors.length > 0) {
    const topPe = prediction_errors[0];
    tensions.push({
      id: `tension-det-0`,
      dimension: 'execution_ambition',
      headline: topPe.title,
      analysis: `${topPe.expected} vs ${topPe.observed}.`,
      actionable_directive: 'Review this discrepancy and log one concrete action today to close the gap.',
      severity: topPe.delta_severity === 'high' ? 'critical' : 'moderate',
      related_entities: topPe.related_entities
    });
  }

  if (pattern_alerts.length > 0) {
    const topPat = pattern_alerts[0];
    tensions.push({
      id: `tension-det-1`,
      dimension: 'career_wealth',
      headline: topPat.pattern_name,
      analysis: topPat.summary,
      actionable_directive: `Double down on your highest-signal pathway (${topPat.related_entities.slice(0, 2).join(', ') || 'core focus'}).`,
      severity: 'observation',
      related_entities: topPat.related_entities
    });
  }

  const topNames = entities
    .filter(e => !e.props?.is_user && !e.props?.is_domain_hub && !e.props?.is_category)
    .slice(0, 3)
    .map(e => e.name);

  const dailyThought = topNames.length > 0
    ? `Across ${leafCount} active memories and ${edges.length} synapses, my focus is gravitating toward ${topNames.join(', ')}. Consistency over intensity will compound these threads.`
    : 'I need to feed more daily experiences and execute consistently on the goals already recorded.';

  return {
    vectors: {
      career_score: careerScore,
      finance_score: financeScore,
      fitness_score: fitnessScore,
      execution_score: executionScore,
      mindset_score: mindsetScore,
      daily_thought: dailyThought,
      updated_at: nowIso
    },
    tensions,
    prediction_errors,
    pattern_alerts,
    reconsolidation_diffs,
    lastSynthesized: nowIso
  };
}

/**
 * Runs the Subconscious Synthesis pipeline across the entire knowledge graph.
 */
export async function runSubconsciousSynthesis(supabase: SupabaseClient, userId: string): Promise<MindState> {
  const me = await getOrCreateMeEntity(supabase, userId);

  // 1. Fetch comprehensive memory graph snapshot (filtering active facts!)
  const [entitiesRes, facts, edgesRes, entriesRes, reconsolidation_diffs] = await Promise.all([
    supabase.from('entities').select('id, name, type, summary, props, start_date, end_date').eq('user_id', userId).is('deleted_at', null).limit(120),
    fetchActiveFacts(supabase, userId, 150),
    supabase.from('edges').select('src, dst, relation, props, occurred_on, created_at').eq('user_id', userId).is('deleted_at', null).limit(150),
    supabase.from('entries').select('raw_text, event_date, entered_at').eq('user_id', userId).order('entered_at', { ascending: false }).limit(25),
    computeReconsolidationDiffs(supabase, userId)
  ]);

  const entities = (entitiesRes.data || []) as GraphEntityRow[];
  const edges = (edgesRes.data || []) as GraphEdgeRow[];
  const entries = (entriesRes.data || []) as GraphEntryRow[];

  if (entities.length <= 1 && facts.length === 0) {
    return {
      vectors: {
        career_score: 50,
        finance_score: 50,
        fitness_score: 50,
        execution_score: 50,
        mindset_score: 50,
        daily_thought: "Brain is fresh and ready for input. Load the Demo Brain or feed your career, financial, and personal memories to begin neural synthesis.",
        updated_at: new Date().toISOString()
      },
      tensions: [],
      prediction_errors: [],
      pattern_alerts: [],
      reconsolidation_diffs: [],
      lastSynthesized: new Date().toISOString()
    };
  }

  const { prediction_errors, pattern_alerts } = computeDeterministicPatternsAndErrors(
    entities,
    facts,
    edges,
    entries,
    reconsolidation_diffs
  );

  // 2. Synthesize cognitive prompt
  const factLines = facts.map(f => `${f.key}: ${f.value}`).join('\n');
  const entitySummaries = entities.map(e => `[${e.type}] ${e.name}: ${e.summary || JSON.stringify(e.props || {})}`).join('\n');
  const recentSnippets = entries.map(e => `(${e.event_date || 'date unknown'}): ${e.raw_text.slice(0, 150)}`).join('\n');

  const systemPrompt = `You are the Autonomous Cognitive Synthesis Engine ("The Subconscious Mind") of ${me.name || 'the user'}'s Virtual Brain.
You do NOT act as an external assistant. You are the deep subconscious layer of their own psyche.

YOUR MANDATE:
Analyze their entire knowledge graph across all life domains:
1. Career & Wealth: Current trajectory vs targets, modern skills vs legacy tech, and professional ambitions.
2. Finance & Debt: Cashflow management, debt payoff vs saving, budget constraints, and investment targets.
3. Fitness & Health: Current physical state vs goals, posture, habits, and workout consistency.
4. The Core Psychological Tension: Ambition vs daily execution, systems/planning vs actual boring routine.
5. Personal & Relationships: Family dynamics, friendships, dating, and connection criteria.

Compute realistic 0-100 vector alignment scores and identify 2-4 critical cognitive tensions where stated ambitions conflict with reality or behavior.
If specific facts are missing (e.g., brand-new user), gracefully synthesize based on whatever entities/facts they DO have, with sensible dynamic baselines.
Write a brutal, self-aware, highly motivating daily subconscious thought in first person ("I").`;

  const prompt = `CURRENT MEMORY GRAPH SNAPSHOT:

FACTS:
${factLines || 'No discrete facts yet'}

ENTITIES:
${entitySummaries || 'No entities yet'}

RECENT MEMORY SNIPPETS:
${recentSnippets || 'No recent entries'}

DETECTED PREDICTION ERRORS:
${prediction_errors.map(pe => `- ${pe.title}: expected "${pe.expected}", observed "${pe.observed}"`).join('\n') || 'None'}

RECONSOLIDATION DIFFS:
${reconsolidation_diffs.map(d => `- ${d.entity_name} (${d.key}): "${d.previous_value}" -> "${d.current_value}"`).join('\n') || 'None'}

Produce the Subconscious Mind Synthesis.`;

  try {
    const synthesis = await chatJSON({
      system: systemPrompt,
      prompt,
      schema: synthesisSchema,
      temperature: 0.35
    });

    const mindState: MindState = {
      vectors: {
        ...synthesis.vectors,
        daily_thought: synthesis.daily_thought,
        updated_at: new Date().toISOString()
      },
      tensions: (synthesis.tensions || []).map((t, idx) => ({
        id: `tension-${Date.now()}-${idx}`,
        ...t
      })),
      prediction_errors,
      pattern_alerts,
      reconsolidation_diffs,
      lastSynthesized: new Date().toISOString()
    };

    // Cache to DB under special root entity props
    await supabase.from('entities').update({
      props: {
        ...(me.props || {}),
        mind_state: mindState
      }
    }).eq('id', me.id);

    return mindState;
  } catch (err: any) {
    console.warn('Subconscious LLM synthesis failed, using deterministic graph synthesis:', err?.message || err);

    const cached = me.props?.mind_state as MindState | undefined;
    const deterministic = buildDeterministicMindState(
      entities,
      facts,
      edges,
      entries,
      prediction_errors,
      pattern_alerts,
      reconsolidation_diffs
    );

    const mergedFallback: MindState = cached && cached.vectors
      ? {
          ...cached,
          prediction_errors: cached.prediction_errors?.length ? cached.prediction_errors : prediction_errors,
          pattern_alerts: cached.pattern_alerts?.length ? cached.pattern_alerts : pattern_alerts,
          reconsolidation_diffs: cached.reconsolidation_diffs?.length ? cached.reconsolidation_diffs : reconsolidation_diffs,
          lastSynthesized: cached.lastSynthesized || deterministic.lastSynthesized
        }
      : deterministic;

    // Best-effort persist enriched fallback if cached lacked the new fields
    await supabase.from('entities').update({
      props: {
        ...(me.props || {}),
        mind_state: mergedFallback
      }
    }).eq('id', me.id);

    return mergedFallback;
  }
}

/**
 * Retrieves the current cached Mind State or runs fresh synthesis if stale (> 6 hours).
 */
export async function getOrRefreshMindState(supabase: SupabaseClient, userId: string, force = false): Promise<MindState> {
  const me = await getOrCreateMeEntity(supabase, userId);
  const cached: MindState | undefined = me.props?.mind_state;

  if (cached && !force) {
    const elapsedMs = Date.now() - new Date(cached.lastSynthesized).getTime();
    if (elapsedMs < 6 * 60 * 60 * 1000) {
      const hasAutonomousFields =
        Array.isArray(cached.prediction_errors) &&
        Array.isArray(cached.pattern_alerts) &&
        Array.isArray(cached.reconsolidation_diffs);

      if (hasAutonomousFields) {
        return cached;
      }

      // Enrich legacy cached MindState without requiring an LLM call
      const [entitiesRes, facts, edgesRes, entriesRes, reconsolidation_diffs] = await Promise.all([
        supabase.from('entities').select('id, name, type, summary, props').eq('user_id', userId).is('deleted_at', null).limit(120),
        fetchActiveFacts(supabase, userId, 150),
        supabase.from('edges').select('src, dst, relation, props, occurred_on, created_at').eq('user_id', userId).is('deleted_at', null).limit(150),
        supabase.from('entries').select('raw_text, event_date, entered_at').eq('user_id', userId).order('entered_at', { ascending: false }).limit(25),
        computeReconsolidationDiffs(supabase, userId)
      ]);
      const { prediction_errors, pattern_alerts } = computeDeterministicPatternsAndErrors(
        (entitiesRes.data || []) as GraphEntityRow[],
        facts,
        (edgesRes.data || []) as GraphEdgeRow[],
        (entriesRes.data || []) as GraphEntryRow[],
        reconsolidation_diffs
      );

      return {
        ...cached,
        prediction_errors,
        pattern_alerts,
        reconsolidation_diffs
      };
    }
  }

  return await runSubconsciousSynthesis(supabase, userId);
}
