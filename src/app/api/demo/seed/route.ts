import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import {
  DEMO_ENTITIES,
  DEMO_EDGES,
  DEMO_FACTS,
  DEMO_CLUSTER_SPECS,
  buildDemoEntries,
  buildDemoMindState
} from '@/lib/demo-brain';
import { updateCognitiveClusters } from '@/lib/community-clustering';

function normName(val: string): string {
  return val.toLowerCase().trim();
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let force = false;
    try {
      const body = await req.json();
      force = Boolean(body?.force);
    } catch {
      // Optional JSON body
    }

    // 1. Always reuse existing root identity (`Me`) to respect entities_single_root_identity_guard
    const me = await getOrCreateMeEntity(supabase, user.id);

    // 2. Check existing active graph state
    const [existingEntRes, existingEdgeRes] = await Promise.all([
      supabase
        .from('entities')
        .select('id, name, aliases, props')
        .eq('user_id', user.id)
        .is('deleted_at', null),
      supabase
        .from('edges')
        .select('id, src, dst, relation')
        .eq('user_id', user.id)
        .is('deleted_at', null)
    ]);

    const existingEntities = existingEntRes.data || [];
    const existingEdges = existingEdgeRes.data || [];

    if (!force && existingEntities.length >= 8) {
      return NextResponse.json({
        success: true,
        alreadySeeded: true,
        nodeCount: existingEntities.length,
        edgeCount: existingEdges.length,
        message: 'Knowledge graph is already populated.'
      });
    }

    // 3. Build deduplication lookup maps for entities & edges
    const existingByNormName = new Map<string, { id: string; name: string }>();
    for (const ent of existingEntities) {
      if (ent.name) {
        existingByNormName.set(normName(ent.name), { id: ent.id, name: ent.name });
      }
      if (Array.isArray(ent.aliases)) {
        for (const alias of ent.aliases) {
          if (typeof alias === 'string' && alias.trim()) {
            const key = normName(alias);
            if (!existingByNormName.has(key)) {
              existingByNormName.set(key, { id: ent.id, name: ent.name });
            }
          }
        }
      }
    }

    const entityIdByKey = new Map<string, string>();
    entityIdByKey.set('me', me.id);

    const entitiesToInsert: any[] = [];
    for (const spec of DEMO_ENTITIES) {
      const existing = existingByNormName.get(normName(spec.name));
      if (existing) {
        entityIdByKey.set(spec.key, existing.id);
      } else {
        entitiesToInsert.push({
          user_id: user.id,
          type: spec.type,
          name: spec.name,
          aliases: spec.aliases || [],
          summary: spec.summary,
          props: spec.props,
          start_date: spec.start_date || null,
          _demoKey: spec.key
        });
      }
    }

    if (entitiesToInsert.length > 0) {
      const insertPayload = entitiesToInsert.map(({ _demoKey: _omit, ...row }) => {
        void _omit;
        return row;
      });

      const { data: insertedEntities, error: entInsertErr } = await supabase
        .from('entities')
        .insert(insertPayload)
        .select('id, name');

      if (entInsertErr) {
        throw entInsertErr;
      }

      for (const inserted of insertedEntities || []) {
        const matchedSpec = DEMO_ENTITIES.find(s => normName(s.name) === normName(inserted.name));
        if (matchedSpec) {
          entityIdByKey.set(matchedSpec.key, inserted.id);
        }
        existingByNormName.set(normName(inserted.name), { id: inserted.id, name: inserted.name });
      }
    }

    // 4. Deduplicate and insert edges
    const existingEdgeKeys = new Set<string>();
    for (const ed of existingEdges) {
      existingEdgeKeys.add(`${ed.src}->${ed.dst}:${ed.relation}`);
    }

    const edgesToInsert: any[] = [];
    for (const edgeSpec of DEMO_EDGES) {
      const srcId = entityIdByKey.get(edgeSpec.srcKey);
      const dstId = entityIdByKey.get(edgeSpec.dstKey);
      if (!srcId || !dstId || srcId === dstId) continue;

      const edgeKey = `${srcId}->${dstId}:${edgeSpec.relation}`;
      if (existingEdgeKeys.has(edgeKey)) continue;
      existingEdgeKeys.add(edgeKey);

      edgesToInsert.push({
        user_id: user.id,
        src: srcId,
        dst: dstId,
        relation: edgeSpec.relation,
        occurred_on: edgeSpec.occurred_on || null,
        props: edgeSpec.props || {}
      });
    }

    if (edgesToInsert.length > 0) {
      const { error: edgeInsertErr } = await supabase.from('edges').insert(edgesToInsert);
      if (edgeInsertErr) {
        throw edgeInsertErr;
      }
    }

    // 5. Deduplicate and insert dated journal entries + entry_entities links
    const demoEntries = buildDemoEntries();
    const { data: existingEntries } = await supabase
      .from('entries')
      .select('id, raw_text')
      .eq('user_id', user.id)
      .limit(200);

    const existingEntryByText = new Map<string, string>(
      (existingEntries || []).map((e: any) => [normName(e.raw_text), e.id])
    );

    const entriesToInsert: any[] = [];
    const entryIdByKey = new Map<string, string>();

    for (const entrySpec of demoEntries) {
      const existingId = existingEntryByText.get(normName(entrySpec.raw_text));
      if (existingId) {
        entryIdByKey.set(entrySpec.key, existingId);
      } else {
        entriesToInsert.push({
          user_id: user.id,
          raw_text: entrySpec.raw_text,
          event_date: entrySpec.event_date,
          date_precision: 'day',
          source: entrySpec.source,
          status: 'committed'
        });
      }
    }

    if (entriesToInsert.length > 0) {
      const { data: insertedEntries, error: entryErr } = await supabase
        .from('entries')
        .insert(entriesToInsert)
        .select('id, raw_text');

      if (entryErr) {
        console.warn('[demo/seed] Entry insert warning:', entryErr.message);
      } else {
        for (const row of insertedEntries || []) {
          const spec = demoEntries.find(d => normName(d.raw_text) === normName(row.raw_text));
          if (spec) {
            entryIdByKey.set(spec.key, row.id);
          }
        }
      }
    }

    const entryEntityLinks: { entry_id: string; entity_id: string }[] = [];
    for (const entrySpec of demoEntries) {
      const entryId = entryIdByKey.get(entrySpec.key);
      if (!entryId) continue;
      const seenEnts = new Set<string>();
      for (const eKey of entrySpec.entityKeys) {
        const entId = entityIdByKey.get(eKey);
        if (entId && !seenEnts.has(entId)) {
          seenEnts.add(entId);
          entryEntityLinks.push({ entry_id: entryId, entity_id: entId });
        }
      }
    }

    if (entryEntityLinks.length > 0) {
      const { error: linkErr } = await supabase
        .from('entry_entities')
        .upsert(entryEntityLinks, { onConflict: 'entry_id, entity_id', ignoreDuplicates: true });
      if (linkErr) {
        console.warn('[demo/seed] entry_entities link warning:', linkErr.message);
      }
    }

    // 6. Deduplicate and insert facts (including historical superseded facts for Reconsolidation Diffs)
    const { data: existingFacts } = await supabase
      .from('facts')
      .select('id, entity_id, key, value')
      .eq('user_id', user.id)
      .limit(300);

    const existingFactByTriple = new Map<string, string>(
      (existingFacts || []).map((f: any) => [`${f.entity_id}:${normName(f.key)}:${normName(String(f.value))}`, f.id])
    );

    const invalidatedFactIdsByEntKey = new Map<string, string>();
    const firstPassHistorical: any[] = [];
    const secondPassActive: { row: any; entKeyPair: string; supersedesPrevious?: boolean }[] = [];

    for (const factSpec of DEMO_FACTS) {
      const entityId = entityIdByKey.get(factSpec.entityKey);
      if (!entityId) continue;

      const tripleKey = `${entityId}:${normName(factSpec.key)}:${normName(factSpec.value)}`;
      const existingFactId = existingFactByTriple.get(tripleKey);

      if (factSpec.invalidated_at) {
        if (existingFactId) {
          invalidatedFactIdsByEntKey.set(`${entityId}:${normName(factSpec.key)}`, existingFactId);
        } else {
          firstPassHistorical.push({
            user_id: user.id,
            entity_id: entityId,
            key: factSpec.key,
            value: factSpec.value,
            as_of: factSpec.as_of,
            valid_from: factSpec.valid_from || factSpec.as_of,
            valid_to: factSpec.valid_to || null,
            invalidated_at: factSpec.invalidated_at
          });
        }
      } else if (!existingFactId) {
        secondPassActive.push({
          row: {
            user_id: user.id,
            entity_id: entityId,
            key: factSpec.key,
            value: factSpec.value,
            as_of: factSpec.as_of,
            valid_from: factSpec.valid_from || factSpec.as_of
          },
          entKeyPair: `${entityId}:${normName(factSpec.key)}`,
          supersedesPrevious: factSpec.supersedesPrevious
        });
      }
    }

    if (firstPassHistorical.length > 0) {
      const { data: insertedHist, error: histErr } = await supabase
        .from('facts')
        .insert(firstPassHistorical)
        .select('id, entity_id, key');

      if (histErr) {
        // Graceful fallback if optional bi-temporal columns are absent on legacy schema
        const minimalHist = firstPassHistorical.map(f => ({
          user_id: f.user_id,
          entity_id: f.entity_id,
          key: f.key,
          value: f.value,
          as_of: f.as_of
        }));
        await supabase.from('facts').insert(minimalHist);
      } else {
        for (const h of insertedHist || []) {
          invalidatedFactIdsByEntKey.set(`${h.entity_id}:${normName(h.key)}`, h.id);
        }
      }
    }

    if (secondPassActive.length > 0) {
      const activePayload = secondPassActive.map(item => {
        const predecessorId = item.supersedesPrevious
          ? invalidatedFactIdsByEntKey.get(item.entKeyPair) || null
          : null;
        return predecessorId ? { ...item.row, supersedes_fact_id: predecessorId } : item.row;
      });

      const { error: activeFactErr } = await supabase.from('facts').insert(activePayload);
      if (activeFactErr) {
        const minimalActive = secondPassActive.map(({ row }) => ({
          user_id: row.user_id,
          entity_id: row.entity_id,
          key: row.key,
          value: row.value,
          as_of: row.as_of
        }));
        await supabase.from('facts').insert(minimalActive);
      }
    }

    // 7. Seed deterministic Cognitive Clusters if none exist yet (works with zero LLM key)
    try {
      const { data: existingClusters } = await supabase
        .from('clusters')
        .select('id')
        .eq('user_id', user.id)
        .limit(1);

      if (!existingClusters || existingClusters.length === 0) {
        const clusterRows = DEMO_CLUSTER_SPECS.map(c => ({
          user_id: user.id,
          name: c.name,
          summary: c.summary,
          entity_ids: c.entityKeys.map(k => entityIdByKey.get(k)).filter(Boolean)
        }));
        await supabase.from('clusters').insert(clusterRows);
      }
    } catch {
      // Optional clusters table
    }

    // 8. Persist rich MindState on Me.props.mind_state
    const mindState = buildDemoMindState(entityIdByKey);
    const { error: meUpdateErr } = await supabase
      .from('entities')
      .update({
        props: {
          ...(me.props || {}),
          mind_state: mindState
        }
      })
      .eq('id', me.id);

    if (meUpdateErr) {
      console.warn('[demo/seed] MindState update warning:', meUpdateErr.message);
    }

    // 9. Trigger updateCognitiveClusters best-effort without blocking response
    void updateCognitiveClusters(supabase, user.id).catch(() => {});

    // 10. Return accurate live node & edge counts
    const [finalEntCountRes, finalEdgeCountRes] = await Promise.all([
      supabase
        .from('entities')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .is('deleted_at', null),
      supabase
        .from('edges')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .is('deleted_at', null)
    ]);

    const nodeCount = finalEntCountRes.count ?? entityIdByKey.size;
    const edgeCount = finalEdgeCountRes.count ?? existingEdgeKeys.size;

    return NextResponse.json({
      success: true,
      alreadySeeded: false,
      nodeCount,
      edgeCount,
      message: `Loaded Demo Brain with ${nodeCount} neural nodes and ${edgeCount} synapses.`
    });
  } catch (error: any) {
    console.error('[demo/seed] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to seed demo brain' },
      { status: 500 }
    );
  }
}
