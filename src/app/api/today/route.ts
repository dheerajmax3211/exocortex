import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import { getOrRefreshMindState } from '@/lib/subconscious-engine';
import { stringSimilarity } from '@/lib/entity-resolution';
import { isDomainHubName, isCategoryName } from '@/lib/graph-hierarchy';
import { BRAIN_LOBES, mapEntityToBrainLobe, type BrainLobeId } from '@/lib/graph/neural-atlas';
import {
  computeNodeCognitiveMetrics,
  detectPredictiveAbsences,
  extractOpenLoopsFromEntries,
  generateSleepProposals,
  runSpreadingActivation,
  type SavedHeuristic,
  type SleepProposal,
} from '@/lib/cognitive-memory';
import { computeAndCacheFingerprint } from '@/lib/server/fingerprint';
import { extractUpcomingPlans } from '@/lib/neuro-symbolic';

interface DuplicateCandidate {
  aId: string;
  aName: string;
  bId: string;
  bName: string;
  type: string;
  similarity: number;
}

function findDuplicateCandidates(
  entities: Array<{ id: string; name: string; type: string; props?: Record<string, any> }>,
  meId: string
): DuplicateCandidate[] {
  const leafEntities = entities
    .filter(
      (e) =>
        e.id !== meId &&
        !e.props?.is_domain_hub &&
        !e.props?.is_category &&
        !isDomainHubName(e.name) &&
        !isCategoryName(e.name)
    )
    .slice(0, 140);

  const pairs: DuplicateCandidate[] = [];
  for (let i = 0; i < leafEntities.length; i++) {
    for (let j = i + 1; j < leafEntities.length; j++) {
      const a = leafEntities[i];
      const b = leafEntities[j];
      if (a.type !== b.type) continue;
      const sim = stringSimilarity(a.name, b.name);
      if (sim >= 0.86) {
        pairs.push({
          aId: a.id,
          aName: a.name,
          bId: b.id,
          bName: b.name,
          type: a.type,
          similarity: Number(sim.toFixed(2)),
        });
        if (pairs.length >= 5) return pairs;
      }
    }
  }
  return pairs;
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const me = await getOrCreateMeEntity(supabase, user.id);
    const props = (me.props || {}) as Record<string, any>;
    const resolvedLoops: string[] = Array.isArray(props.resolved_loops) ? props.resolved_loops : [];
    const resolvedSet = new Set<string>(resolvedLoops);
    const dismissedAbsences: string[] = Array.isArray(props.dismissed_absences)
      ? props.dismissed_absences
      : [];
    const dismissedAbsenceSet = new Set<string>(dismissedAbsences);

    const [{ data: entries }, { data: entities }, { data: edges }, { data: entryLinks }, mindState] =
      await Promise.all([
        supabase
          .from('entries')
          .select('id, raw_text, event_date, entered_at, source')
          .eq('user_id', user.id)
          .neq('status', 'archived')
          .order('entered_at', { ascending: false })
          .limit(120),
        supabase
          .from('entities')
          .select('id, name, type, summary, props, created_at, start_date')
          .eq('user_id', user.id)
          .is('deleted_at', null)
          .limit(300),
        supabase
          .from('edges')
          .select('src, dst, relation')
          .eq('user_id', user.id)
          .is('deleted_at', null)
          .limit(500),
        supabase.from('entry_entities').select('entity_id, entry_id').limit(2500),
        getOrRefreshMindState(supabase, user.id).catch(() => null),
      ]);

    const safeEntries = entries || [];
    const safeEntities = entities || [];
    const safeEdges = edges || [];
    const validEntryIds = new Set(safeEntries.map((e) => e.id));
    const safeEntryLinks = (entryLinks || []).filter((l) => validEntryIds.has(l.entry_id));

    // Degree map for salience & episodic trivia estimation
    const degreeMap = new Map<string, number>();
    for (const edge of safeEdges) {
      degreeMap.set(edge.src, (degreeMap.get(edge.src) || 0) + 1);
      degreeMap.set(edge.dst, (degreeMap.get(edge.dst) || 0) + 1);
    }

    const entityById = new Map(safeEntities.map((e) => [e.id, e]));
    const knownEntityNames = safeEntities
      .filter((e) => e.id !== me.id && !isDomainHubName(e.name) && !isCategoryName(e.name))
      .map((e) => e.name);

    // 1. Prospective Memory — Upcoming Plans (count down to TODAY) & Open Loops (Miller's Law: cap at 4)
    const openLoops = extractOpenLoopsFromEntries(safeEntries, knownEntityNames, resolvedSet, 4);
    const upcomingPlans = extractUpcomingPlans({
      entries: safeEntries,
      resolvedIds: resolvedSet,
      horizonDays: 60,
      includeYesterday: true,
      limit: 6,
    });

    // 2. Chronesthesia — Memory Echo ("On This Day" or resurfaced past memory) + Spreading Activation
    const now = new Date();
    const todayMonth = now.getMonth();
    const todayDate = now.getDate();
    const todayYear = now.getFullYear();

    let echoEntry = safeEntries.find((e) => {
      const ts = e.event_date || e.entered_at;
      if (!ts) return false;
      const d = new Date(ts);
      return (
        Number.isFinite(d.getTime()) &&
        d.getMonth() === todayMonth &&
        d.getDate() === todayDate &&
        d.getFullYear() < todayYear
      );
    });
    let echoReason = 'On this day in your life';

    if (!echoEntry) {
      const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
      const olderEntries = safeEntries.filter((e) => {
        const ts = e.event_date || e.entered_at;
        return ts && new Date(ts).getTime() < threeDaysAgo && (e.raw_text || '').length >= 30;
      });
      if (olderEntries.length > 0) {
        // Rotate deterministically by day-of-year so it stays calm and stable all day
        const dayIndex = Math.floor(Date.now() / (1000 * 60 * 60 * 24));
        echoEntry = olderEntries[dayIndex % olderEntries.length];
        echoReason = 'Resurfaced memory from your archive';
      } else if (safeEntries.length > 0) {
        echoEntry = safeEntries[safeEntries.length - 1];
        echoReason = 'Earliest logged memory';
      }
    }

    let memoryEcho: {
      entryId: string;
      reason: string;
      date: string;
      excerpt: string;
      activatedMemories: Array<{ id: string; name: string; type: string; score: number; hop: number }>;
    } | null = null;

    if (echoEntry) {
      const lowerEcho = (echoEntry.raw_text || '').toLowerCase();
      const seedIds: string[] = [];
      for (const ent of safeEntities) {
        if (ent.id === me.id || isDomainHubName(ent.name) || isCategoryName(ent.name)) continue;
        if (ent.name.length >= 3 && lowerEcho.includes(ent.name.toLowerCase())) {
          seedIds.push(ent.id);
          if (seedIds.length >= 3) break;
        }
      }
      if (seedIds.length === 0 && safeEntities.length > 1) {
        // Fallback to highest-degree non-hub entity
        const fallback = safeEntities
          .filter((e) => e.id !== me.id && !isDomainHubName(e.name) && !isCategoryName(e.name))
          .sort((a, b) => (degreeMap.get(b.id) || 0) - (degreeMap.get(a.id) || 0))[0];
        if (fallback) seedIds.push(fallback.id);
      }

      const spread = runSpreadingActivation(seedIds, safeEdges, 2, 0.52);
      const activatedMemories = spread.activated
        .filter((item) => item.id !== me.id)
        .map((item) => {
          const ent = entityById.get(item.id);
          if (!ent || isDomainHubName(ent.name) || isCategoryName(ent.name)) return null;
          return {
            id: ent.id,
            name: ent.name,
            type: ent.type,
            score: item.score,
            hop: item.hop,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 5);

      memoryEcho = {
        entryId: echoEntry.id,
        reason: echoReason,
        date: echoEntry.event_date || echoEntry.entered_at || new Date().toISOString(),
        excerpt: (echoEntry.raw_text || '').trim().slice(0, 260),
        activatedMemories,
      };
    }

    // 3. Subconscious Signal — Top 1 Active Tension + Predictive Absence Detection + Life Vectors
    const tensions = (mindState as any)?.active_tensions || (mindState as any)?.tensions || [];
    const topTension = tensions[0] || null;
    const lifeVectors = Array.isArray((mindState as any)?.life_vectors)
      ? (mindState as any).life_vectors.slice(0, 3)
      : [];

    const predictiveAbsences = detectPredictiveAbsences({
      entities: safeEntities.map((e) => ({
        ...e,
        isDomainHub: Boolean(e.props?.is_domain_hub || isDomainHubName(e.name)),
        isCategory: Boolean(e.props?.is_category || isCategoryName(e.name)),
      })),
      entryLinks: safeEntryLinks,
      entries: safeEntries,
      degreeMap,
      meId: me.id,
      dismissedIds: dismissedAbsenceSet,
      limit: 2,
    });

    // 4. Sleep Consolidation — Brain Hygiene & Last Digest
    let episodicDetailCount = 0;
    for (const e of safeEntities) {
      const m = computeNodeCognitiveMetrics({
        id: e.id,
        name: e.name,
        type: e.type,
        isUser: e.id === me.id,
        isDomainHub: Boolean(e.props?.is_domain_hub || isDomainHubName(e.name)),
        isCategory: Boolean(e.props?.is_category || isCategoryName(e.name)),
        connectionCount: degreeMap.get(e.id) || 0,
        createdAt: e.created_at,
        startDate: e.start_date,
        props: e.props || {},
      });
      if (m.isEpisodicDetail) episodicDetailCount++;
    }

    const duplicateCandidates = findDuplicateCandidates(safeEntities, me.id);
    const handledProposals: string[] = Array.isArray(props.handled_proposals)
      ? props.handled_proposals
      : [];
    const savedHeuristics: SavedHeuristic[] = Array.isArray(props.heuristics)
      ? props.heuristics
      : [];

    const entitiesWithLobes = safeEntities.map((e) => {
      const lobeId = mapEntityToBrainLobe({
        name: e.name,
        type: e.type,
        isDomainHub: Boolean(e.props?.is_domain_hub || isDomainHubName(e.name)),
        domainName: e.props?.domain,
      });
      return {
        ...e,
        lobeId,
        lobeName: BRAIN_LOBES[lobeId]?.name || lobeId,
        isDomainHub: Boolean(e.props?.is_domain_hub || isDomainHubName(e.name)),
        isCategory: Boolean(e.props?.is_category || isCategoryName(e.name)),
      };
    });

    const proposals = generateSleepProposals({
      entities: entitiesWithLobes,
      edges: safeEdges,
      entries: safeEntries,
      duplicateCandidates,
      degreeMap,
      meId: me.id,
      handledProposalIds: new Set(handledProposals),
      existingHeuristics: savedHeuristics,
      limit: 3,
    });

    return NextResponse.json({
      userName: me.name || 'You',
      greeting:
        (mindState as any)?.greeting ||
        'Your living memory is awake. Here are the 4 things worth holding in working memory today.',
      upcomingPlans,
      openLoops,
      resolvedLoopsCount: resolvedLoops.length,
      memoryEcho,
      topTension,
      predictiveAbsences,
      lifeVectors,
      consolidation: {
        totalNodes: safeEntities.length,
        totalSynapses: safeEdges.length,
        totalEntries: safeEntries.length,
        episodicDetailCount,
        duplicateCandidates,
        proposals,
        savedHeuristicsCount: savedHeuristics.length,
        lastRun: props.last_consolidation || null,
      },
    });
  } catch (error: any) {
    console.error('Today API GET error:', error);
    return NextResponse.json({ error: error.message || 'Failed to load Today digest' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const action = body?.action;

    const me = await getOrCreateMeEntity(supabase, user.id);
    const props = { ...((me.props || {}) as Record<string, any>) };

    if (action === 'resolve_loop') {
      const loopId = String(body?.loopId || '').trim();
      if (!loopId) {
        return NextResponse.json({ error: 'loopId is required' }, { status: 400 });
      }
      const existing: string[] = Array.isArray(props.resolved_loops) ? props.resolved_loops : [];
      const nextResolved = Array.from(new Set([loopId, ...existing])).slice(0, 200);
      props.resolved_loops = nextResolved;

      const { error } = await supabase
        .from('entities')
        .update({ props })
        .eq('id', me.id)
        .eq('user_id', user.id);

      if (error) throw error;

      return NextResponse.json({ ok: true, resolvedLoopsCount: nextResolved.length });
    }

    if (action === 'dismiss_absence') {
      const absenceId = String(body?.absenceId || '').trim();
      if (!absenceId) {
        return NextResponse.json({ error: 'absenceId is required' }, { status: 400 });
      }
      const existing: string[] = Array.isArray(props.dismissed_absences)
        ? props.dismissed_absences
        : [];
      const nextDismissed = Array.from(new Set([absenceId, ...existing])).slice(0, 150);
      props.dismissed_absences = nextDismissed;

      const { error } = await supabase
        .from('entities')
        .update({ props })
        .eq('id', me.id)
        .eq('user_id', user.id);

      if (error) throw error;

      return NextResponse.json({ ok: true });
    }

    if (action === 'dismiss_proposal') {
      const proposalId = String(body?.proposalId || '').trim();
      if (!proposalId) {
        return NextResponse.json({ error: 'proposalId is required' }, { status: 400 });
      }
      const existing: string[] = Array.isArray(props.handled_proposals)
        ? props.handled_proposals
        : [];
      props.handled_proposals = Array.from(new Set([proposalId, ...existing])).slice(0, 200);

      const { error } = await supabase
        .from('entities')
        .update({ props })
        .eq('id', me.id)
        .eq('user_id', user.id);

      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (action === 'accept_proposal') {
      const proposal = body?.proposal as SleepProposal | undefined;
      if (!proposal || !proposal.id || !proposal.payload) {
        return NextResponse.json({ error: 'Valid proposal is required' }, { status: 400 });
      }

      const existingHandled: string[] = Array.isArray(props.handled_proposals)
        ? props.handled_proposals
        : [];
      props.handled_proposals = Array.from(new Set([proposal.id, ...existingHandled])).slice(0, 200);

      let resultMessage = 'Proposal applied';

      if (proposal.payload.kind === 'heuristic') {
        const { principle, domain } = proposal.payload;
        const existingHeuristics: SavedHeuristic[] = Array.isArray(props.heuristics)
          ? props.heuristics
          : [];
        const newHeuristic: SavedHeuristic = {
          id: crypto.randomUUID(),
          text: principle,
          domain,
          createdAt: new Date().toISOString(),
        };
        props.heuristics = [newHeuristic, ...existingHeuristics].slice(0, 40);

        // Also store as a grounded fact on Me (using verified live columns only)
        await supabase.from('facts').insert({
          user_id: user.id,
          entity_id: me.id,
          key: 'personal_principle',
          value: principle,
          valid_from: new Date().toISOString().slice(0, 10),
        });

        resultMessage = `Saved personal principle under ${domain}.`;
      } else if (proposal.payload.kind === 'bridge') {
        const { srcId, dstId, srcName, dstName, relation, reason } = proposal.payload;
        const { error: edgeErr } = await supabase.from('edges').insert({
          user_id: user.id,
          src: srcId,
          dst: dstId,
          relation: relation || 'echoes',
          props: { source: 'sleep_consolidation', reason },
          valid_from: new Date().toISOString().slice(0, 10),
        });
        if (edgeErr) throw edgeErr;
        resultMessage = `Wired cross-lobe synapse between ${srcName} and ${dstName}.`;
      } else if (proposal.payload.kind === 'merge') {
        const { keepId, keepName, dropId, dropName } = proposal.payload;
        if (keepId !== dropId) {
          const { data: keepEnt } = await supabase
            .from('entities')
            .select('id, aliases')
            .eq('id', keepId)
            .eq('user_id', user.id)
            .maybeSingle();

          const mergedAliases = Array.from(
            new Set([...(keepEnt?.aliases || []), dropName].filter(Boolean))
          );

          await Promise.all([
            supabase
              .from('entities')
              .update({ aliases: mergedAliases })
              .eq('id', keepId)
              .eq('user_id', user.id),
            supabase
              .from('edges')
              .update({ src: keepId })
              .eq('src', dropId)
              .eq('user_id', user.id),
            supabase
              .from('edges')
              .update({ dst: keepId })
              .eq('dst', dropId)
              .eq('user_id', user.id),
            supabase
              .from('facts')
              .update({ entity_id: keepId })
              .eq('entity_id', dropId)
              .eq('user_id', user.id),
            supabase
              .from('entry_entities')
              .update({ entity_id: keepId })
              .eq('entity_id', dropId),
            supabase
              .from('entities')
              .update({ deleted_at: new Date().toISOString() })
              .eq('id', dropId)
              .eq('user_id', user.id),
          ]);
        }
        resultMessage = `Merged "${dropName}" cleanly into "${keepName}".`;
      }

      const { error: propErr } = await supabase
        .from('entities')
        .update({ props })
        .eq('id', me.id)
        .eq('user_id', user.id);

      if (propErr) throw propErr;

      // Refresh living Cognitive Fingerprint in the background after accepting wisdom/merges
      await computeAndCacheFingerprint(supabase, user.id, true).catch(() => null);

      return NextResponse.json({
        ok: true,
        message: resultMessage,
        savedHeuristicsCount: Array.isArray(props.heuristics) ? props.heuristics.length : 0,
      });
    }

    if (action === 'consolidate') {
      const [{ data: entities }, { data: edges }, { data: entries }] = await Promise.all([
        supabase
          .from('entities')
          .select('id, name, type, summary, props, created_at, start_date')
          .eq('user_id', user.id)
          .is('deleted_at', null)
          .limit(300),
        supabase
          .from('edges')
          .select('src, dst, relation')
          .eq('user_id', user.id)
          .is('deleted_at', null)
          .limit(500),
        supabase
          .from('entries')
          .select('id, raw_text, entered_at')
          .eq('user_id', user.id)
          .neq('status', 'archived')
          .order('entered_at', { ascending: false })
          .limit(60),
      ]);

      const safeEntities = entities || [];
      const safeEdges = edges || [];
      const safeEntries = entries || [];

      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const recentEntriesCount = safeEntries.filter(
        (e) => e.entered_at && new Date(e.entered_at).getTime() >= sevenDaysAgo
      ).length;

      // Count lobe distribution across memories
      const lobeCounts = new Map<BrainLobeId, number>();
      for (const e of safeEntities) {
        if (e.id === me.id) continue;
        const lobe = mapEntityToBrainLobe({
          name: e.name,
          type: e.type,
          isDomainHub: Boolean(e.props?.is_domain_hub || isDomainHubName(e.name)),
          domainName: e.props?.domain,
        });
        lobeCounts.set(lobe, (lobeCounts.get(lobe) || 0) + 1);
      }

      const topLobeEntry = Array.from(lobeCounts.entries()).sort((a, b) => b[1] - a[1])[0];
      const topLobeLabel = topLobeEntry
        ? BRAIN_LOBES[topLobeEntry[0]]?.name || topLobeEntry[0]
        : 'Frontal Cortex';

      const duplicateCandidates = findDuplicateCandidates(safeEntities, me.id);

      const digest = {
        ranAt: new Date().toISOString(),
        memoriesIndexed: safeEntities.length,
        synapsesVerified: safeEdges.length,
        recentEntries7d: recentEntriesCount,
        dominantLobe: topLobeLabel,
        duplicatesSpotted: duplicateCandidates.length,
        summary: `Consolidated ${safeEntities.length} memories across ${safeEdges.length} synaptic links. Strongest cortical activity sits in ${topLobeLabel}${duplicateCandidates.length > 0 ? `, with ${duplicateCandidates.length} near-duplicate candidate${duplicateCandidates.length > 1 ? 's' : ''} flagged for tidy-up.` : ', with zero duplicate drift detected.'}`,
      };

      props.last_consolidation = digest;

      const { error } = await supabase
        .from('entities')
        .update({ props })
        .eq('id', me.id)
        .eq('user_id', user.id);

      if (error) throw error;

      // Also refresh Cognitive Fingerprint during Sleep Consolidation
      await computeAndCacheFingerprint(supabase, user.id, true).catch(() => null);

      return NextResponse.json({ ok: true, digest });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (error: any) {
    console.error('Today API POST error:', error);
    return NextResponse.json({ error: error.message || 'Action failed' }, { status: 500 });
  }
}
