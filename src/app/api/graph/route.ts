import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import { analyzeKnowledgeGraphHybrid } from '@/lib/graph-analytics';
import { isDomainHubName, isCategoryName } from '@/lib/graph-hierarchy';
import { analyzeEmotionalAffect, computeNodeCognitiveMetrics } from '@/lib/cognitive-memory';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parentContextId = url.searchParams.get('parent');
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const me = await getOrCreateMeEntity(supabase, user.id);

    // Fetch ALL entities
    let entQuery = supabase
      .from('entities')
      .select('id, name, type, summary, props, created_at, start_date, end_date')
      .eq('user_id', user.id)
      .is('deleted_at', null);
      
    if (parentContextId) {
      entQuery = entQuery.eq('parent_context_id', parentContextId);
    } else {
      entQuery = entQuery.is('parent_context_id', null);
    }
    
    let entities = null;
    let entError = null;
    
    try {
      const result = await entQuery;
      entities = result.data;
      entError = result.error;
      
      if (entError && entError.code === '42703') {
        // Migration 008 missing, graceful fallback
        console.warn('Migration 008 missing, falling back to flat entity graph');
        const fallback = await supabase.from('entities').select('id, name, type, summary, props, created_at, start_date, end_date').eq('user_id', user.id).is('deleted_at', null);
        entities = fallback.data;
        entError = fallback.error;
      }
    } catch (e) {
      entError = e;
    }

    if (entError) throw entError;

    // Fetch edges
    let edgeQuery = supabase
      .from('edges')
      .select('src, dst, relation, created_at, occurred_on')
      .eq('user_id', user.id)
      .is('deleted_at', null);
      
    if (parentContextId) {
      edgeQuery = edgeQuery.eq('parent_context_id', parentContextId);
    } else {
      edgeQuery = edgeQuery.is('parent_context_id', null);
    }
    
    let edges = null;
    let edgesError = null;
    
    try {
      const result = await edgeQuery;
      edges = result.data;
      edgesError = result.error;
      
      if (edgesError && edgesError.code === '42703') {
        // Migration 008 missing, graceful fallback
        console.warn('Migration 008 missing, falling back to flat edge graph');
        const fallback = await supabase.from('edges').select('src, dst, relation, created_at, occurred_on').eq('user_id', user.id).is('deleted_at', null);
        edges = fallback.data;
        edgesError = fallback.error;
      }
    } catch (e) {
      edgesError = e;
    }



    if (edgesError) throw edgesError;

    // Fetch entry mentions for biological Ebbinghaus recency, Amygdala affect & Hebbian weighting
    const mentionCountMap = new Map<string, number>();
    const lastMentionMap = new Map<string, string>();
    const coOccurrenceMap = new Map<string, number>();
    const entityTextSamples = new Map<string, string[]>();

    try {
      const [{ data: entryLinks }, { data: userEntries }] = await Promise.all([
        supabase
          .from('entry_entities')
          .select('entity_id, entry_id')
          .limit(3000),
        supabase
          .from('entries')
          .select('id, raw_text, entered_at, event_date')
          .eq('user_id', user.id)
          .neq('status', 'archived')
          .order('entered_at', { ascending: false })
          .limit(500),
      ]);

      const entryTimeById = new Map<string, string>();
      const entryTextById = new Map<string, string>();
      const validEntryIds = new Set<string>();
      for (const entry of userEntries || []) {
        validEntryIds.add(entry.id);
        const ts = entry.event_date || entry.entered_at;
        if (ts) entryTimeById.set(entry.id, ts);
        if (entry.raw_text) entryTextById.set(entry.id, entry.raw_text.slice(0, 280));
      }

      const entitiesByEntry = new Map<string, string[]>();
      for (const link of entryLinks || []) {
        if (!validEntryIds.has(link.entry_id)) continue;
        mentionCountMap.set(link.entity_id, (mentionCountMap.get(link.entity_id) || 0) + 1);

        const ts = entryTimeById.get(link.entity_id);
        const entryTs = entryTimeById.get(link.entry_id);
        const activeTs = entryTs || ts;
        if (activeTs) {
          const prev = lastMentionMap.get(link.entity_id);
          if (!prev || new Date(activeTs).getTime() > new Date(prev).getTime()) {
            lastMentionMap.set(link.entity_id, activeTs);
          }
        }

        const snippet = entryTextById.get(link.entry_id);
        if (snippet) {
          const arr = entityTextSamples.get(link.entity_id) || [];
          if (arr.length < 3) {
            arr.push(snippet);
            entityTextSamples.set(link.entity_id, arr);
          }
        }

        if (!entitiesByEntry.has(link.entry_id)) {
          entitiesByEntry.set(link.entry_id, []);
        }
        entitiesByEntry.get(link.entry_id)!.push(link.entity_id);
      }

      // Hebbian co-occurrence ("neurons that fire together wire together")
      for (const entIds of entitiesByEntry.values()) {
        const capped = entIds.slice(0, 20);
        for (let i = 0; i < capped.length; i++) {
          for (let j = i + 1; j < capped.length; j++) {
            const a = capped[i];
            const b = capped[j];
            const pairKey = a < b ? `${a}|${b}` : `${b}|${a}`;
            coOccurrenceMap.set(pairKey, (coOccurrenceMap.get(pairKey) || 0) + 1);
          }
        }
      }
    } catch (memErr) {
      console.warn('Cognitive memory metrics fallback:', memErr);
    }

    // Run Graph Data Science Analytics: PageRank, Degree Centrality, and Bridge Detection
    const analyticsResult = await analyzeKnowledgeGraphHybrid(
      supabase,
      user.id,
      (entities || []).map(e => ({ id: e.id, name: e.name, type: e.type })),
      (edges || []).map(e => ({ src: e.src, dst: e.dst, relation: e.relation }))
    );

    const activeTensions = me.props?.mind_state?.active_tensions || me.props?.mind_state?.tensions || me.props?.active_tensions || [];

    // Format nodes for react-force-graph-3d
    const nodes = (entities || []).map((e: any) => {
      const isUser = e.id === me.id;
      const deg = analyticsResult.degreeCentrality.get(e.id) || 0;
      const normalizedScore = analyticsResult.normalizedScores.get(e.id) || 2.0;
      const isBridge = analyticsResult.bridgeNodes.has(e.id);

      let isTension = false;
      let tensionSeverity = undefined;
      let tensionHeadline = undefined;

      for (const t of activeTensions) {
        const related = t.related_entities || [];
        const keywords = t.keywords || [];
        
        const matchesEntity = related.some((r: any) => 
          (typeof r === 'string' && (r.toLowerCase() === e.name.toLowerCase() || r === e.id)) ||
          (r.id && r.id === e.id) ||
          (r.name && r.name.toLowerCase() === e.name.toLowerCase())
        );
        
        const matchesKeyword = keywords.some((k: string) => 
          typeof k === 'string' && e.name.toLowerCase().includes(k.toLowerCase())
        );

        if (matchesEntity || matchesKeyword) {
          isTension = true;
          tensionSeverity = t.severity;
          tensionHeadline = t.headline;
          break;
        }
      }

      const isDomainHub = Boolean(
        e.props?.is_domain_hub || isDomainHubName(e.name)
      );

      const isCategory = Boolean(
        e.props?.is_category || isCategoryName(e.name)
      );

      const mentionCount = mentionCountMap.get(e.id) || 1;
      const lastMentionAt = lastMentionMap.get(e.id) || e.start_date || e.created_at;
      const recallCount = Math.max(0, Number(e.props?.recall_count || 0) || 0);
      const lastRecalledAt =
        typeof e.props?.last_recalled_at === 'string' ? e.props.last_recalled_at : null;
      const perspectiveCount = Array.isArray(e.props?.perspectives)
        ? e.props.perspectives.length
        : 0;

      const sampleSnippets = entityTextSamples.get(e.id) || [];
      const derivedAffect =
        e.props?.affect && typeof e.props.affect.arousal === 'number'
          ? e.props.affect
          : analyzeEmotionalAffect(`${e.name || ''} ${e.summary || ''} ${sampleSnippets.join(' ')}`);

      const cognitive = computeNodeCognitiveMetrics({
        id: e.id,
        name: e.name,
        type: e.type,
        summary: e.summary,
        isUser,
        isDomainHub,
        isCategory,
        isTension,
        connectionCount: deg,
        mentionCount,
        recallCount,
        createdAt: e.created_at,
        startDate: e.start_date,
        lastMentionAt,
        lastRecalledAt,
        affect: derivedAffect,
        props: e.props || {},
      });

      return {
        id: e.id,
        name: e.name,
        type: e.type,
        summary: e.summary,
        val: isUser ? 10 : (isDomainHub ? 7.0 : (isCategory ? 5.0 : normalizedScore)), // Hierarchical visual scale
        connectionCount: deg,
        mentionCount,
        recallCount: cognitive.recallCount,
        lastMentionAt,
        lastRecalledAt: cognitive.lastRecalledAt,
        perspectiveCount,
        affect: cognitive.affect,
        salience: cognitive.salience,
        recency: cognitive.recency,
        strength: cognitive.strength,
        isEpisodicDetail: cognitive.isEpisodicDetail,
        isBridge,
        isUser,
        isDomainHub,
        isCategory,
        props: e.props || {},
        isTension,
        tensionSeverity,
        tensionHeadline,
        createdAt: e.created_at,
        startDate: e.start_date,
        endDate: e.end_date,
        // Pin root user entity exactly at origin (0, 0, 0)
        ...(isUser ? { fx: 0, fy: 0, fz: 0 } : {}),
      };
    });

    // Format links with Hebbian synaptic weight
    const links = (edges || []).map((e: any) => {
      const pairKey = e.src < e.dst ? `${e.src}|${e.dst}` : `${e.dst}|${e.src}`;
      const coCount = coOccurrenceMap.get(pairKey) || 0;
      const synapticWeight = Number(
        Math.min(1.5, 0.45 + Math.log1p(coCount) * 0.45).toFixed(3)
      );

      return {
        source: e.src,
        target: e.dst,
        relation: e.relation,
        createdAt: e.created_at,
        occurredOn: e.occurred_on,
        synapticWeight,
      };
    });

    // Fetch cognitive clusters
    const { data: clusters } = await supabase
      .from('clusters')
      .select('id, name, entity_ids')
      .eq('user_id', user.id);

    return NextResponse.json({
      nodes,
      links,
      clusters: clusters || [],
      nodeCount: nodes.length,
      edgeCount: links.length,
    });
  } catch (error: any) {
    console.error('Graph API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
