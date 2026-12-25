import type { SupabaseClient } from '@supabase/supabase-js';
import { computeCompactLocalEmbedding } from './local-embeddings';
import type { MemoryStore, SyncDeltaOp } from './memory-store';

export interface SyncRunResult {
  pushed: number;
  failed: number;
  pulledEntries: number;
  pulledEntities: number;
  pulledEdges: number;
  pulledFacts: number;
  syncedAt: string;
}

/**
 * Optional Cloud Sync Engine (Local MemoryStore <-> Supabase).
 * Keeps on-device SQLite/IndexedDB as the fast offline source of truth while
 * replaying queued deltas cleanly when cloud sync is enabled and online.
 */
export async function pushLocalDeltasToSupabase(
  store: MemoryStore,
  supabase: SupabaseClient,
  userId: string,
  limit = 100
): Promise<{ pushed: number; failed: number }> {
  const pending = await store.listPendingDeltas(limit);
  const succeededIds: string[] = [];
  let failed = 0;

  for (const op of pending) {
    try {
      await applyDeltaToSupabase(op, supabase, userId);
      succeededIds.push(op.id);
    } catch {
      failed++;
    }
  }

  if (succeededIds.length > 0) {
    await store.markDeltasSynced(succeededIds);
    await store.setMeta('last_push_at', new Date().toISOString());
  }

  return { pushed: succeededIds.length, failed };
}

async function applyDeltaToSupabase(
  op: SyncDeltaOp,
  supabase: SupabaseClient,
  userId: string
): Promise<void> {
  if (op.action === 'delete') {
    const { error } = await supabase
      .from(op.table)
      .delete()
      .eq('id', op.recordId)
      .eq('user_id', userId);
    if (error) throw error;
    return;
  }

  const row = { ...op.payload, user_id: userId };
  const { error } = await supabase.from(op.table).upsert(row, { onConflict: 'id' });
  if (error) throw error;
}

export async function pullSupabaseSnapshotToLocal(
  store: MemoryStore,
  supabase: SupabaseClient,
  userId: string
): Promise<{
  entries: number;
  entities: number;
  edges: number;
  facts: number;
}> {
  const [entriesRes, entitiesRes, edgesRes, factsRes] = await Promise.all([
    supabase
      .from('entries')
      .select('id, raw_text, event_date, entered_at, source, status')
      .eq('user_id', userId)
      .order('entered_at', { ascending: true })
      .limit(2000),
    supabase
      .from('entities')
      .select('id, name, type, summary, aliases, props')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .limit(2000),
    supabase
      .from('edges')
      .select('id, src, dst, relation, occurred_on, valid_from, props')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .limit(4000),
    supabase
      .from('facts')
      .select('id, entity_id, key, value, valid_from, entry_id')
      .eq('user_id', userId)
      .is('invalidated_at', null)
      .limit(4000),
  ]);

  const entries = entriesRes.data || [];
  const entities = entitiesRes.data || [];
  const edges = edgesRes.data || [];
  const facts = factsRes.data || [];

  for (const e of entries) {
    await store.upsertEntry(e);
    await store.saveEmbedding(e.id, computeCompactLocalEmbedding(e.raw_text || ''));
  }
  for (const ent of entities) await store.upsertEntity(ent);
  for (const ed of edges) await store.upsertEdge(ed);
  for (const f of facts) await store.upsertFact(f);

  await store.setMeta('last_pull_at', new Date().toISOString());

  return {
    entries: entries.length,
    entities: entities.length,
    edges: edges.length,
    facts: facts.length,
  };
}
