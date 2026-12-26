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
 * Conflict-safe deterministic Last-Write-Wins resolver for multi-device sync
 * (iPhone <-> iPad <-> Mac <-> Cloud). Prefers newer timestamp, and on ties keeps
 * the richer (longer) record so offline edits are never silently truncated.
 */
export function resolveEntryConflictLWW<
  T extends { raw_text?: string; entered_at?: string | null; event_date?: string | null }
>(localRecord: T | null, remoteRecord: T): { winner: 'local' | 'remote'; record: T } {
  if (!localRecord) return { winner: 'remote', record: remoteRecord };
  const localTs = Date.parse(localRecord.entered_at || localRecord.event_date || '') || 0;
  const remoteTs = Date.parse(remoteRecord.entered_at || remoteRecord.event_date || '') || 0;
  if (localTs > remoteTs) return { winner: 'local', record: localRecord };
  if (remoteTs > localTs) return { winner: 'remote', record: remoteRecord };
  const localLen = (localRecord.raw_text || '').length;
  const remoteLen = (remoteRecord.raw_text || '').length;
  return localLen > remoteLen
    ? { winner: 'local', record: localRecord }
    : { winner: 'remote', record: remoteRecord };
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
      .neq('status', 'archived')
      .order('entered_at', { ascending: true })
      .limit(5000),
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

  const existingEntries = await store.listEntries({ limit: 50000 });
  const localById = new Map(existingEntries.map((e) => [e.id, e]));

  for (const e of entries) {
    const { winner, record } = resolveEntryConflictLWW(localById.get(e.id) || null, e);
    if (winner === 'remote') {
      await store.upsertEntry(record);
      await store.saveEmbedding(record.id, computeCompactLocalEmbedding(record.raw_text || ''));
    }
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
