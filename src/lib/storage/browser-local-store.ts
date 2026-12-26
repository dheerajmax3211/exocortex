import { cosineSimilarity } from './local-embeddings';
import { tracesOf } from './forget';
import { newestWithin } from './newest';
import type {
  LocalStoreStats,
  MemoryStore,
  PortableBrainSnapshot,
  SyncDeltaOp,
  VectorSearchHit,
} from './memory-store';
import type {
  MemoryEdgeRecord,
  MemoryEntityRecord,
  MemoryEntryRecord,
  MemoryFactRecord,
} from '@/lib/neuro-symbolic/types';

const DB_NAME = 'exocortex_local_brain_v1';
const DB_VERSION = 1;
const STORES = ['entries', 'entities', 'edges', 'facts', 'embeddings', 'sync_outbox', 'meta'] as const;

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Browser / PWA / Capacitor WebView Local-First IndexedDB MemoryStore.
 * Runs 100% offline with zero Supabase account required, keeping instant on-device
 * persistence and delta sync queuing across Safari, Chrome, iOS WKWebView, and Android WebView.
 */
export class BrowserIndexedDbStore implements MemoryStore {
  readonly backend = 'indexeddb' as const;
  private db: IDBDatabase | null = null;

  private getDb(): IDBDatabase {
    if (!this.db) throw new Error('BrowserIndexedDbStore not initialized — call init() first.');
    return this.db;
  }

  async init(): Promise<void> {
    if (this.db) return;
    if (typeof indexedDB === 'undefined') {
      throw new Error('IndexedDB is not available in this runtime.');
    }
    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const openReq = indexedDB.open(DB_NAME, DB_VERSION);
      openReq.onupgradeneeded = () => {
        const db = openReq.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: name === 'embeddings' ? 'entryId' : name === 'meta' ? 'key' : 'id' });
          }
        }
      };
      openReq.onsuccess = () => resolve(openReq.result);
      openReq.onerror = () => reject(openReq.error);
    });
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  private async put(storeName: (typeof STORES)[number], value: any): Promise<void> {
    const tx = this.getDb().transaction(storeName, 'readwrite');
    await reqToPromise(tx.objectStore(storeName).put(value));
  }

  private async getAll<T>(storeName: (typeof STORES)[number]): Promise<T[]> {
    const tx = this.getDb().transaction(storeName, 'readonly');
    return await reqToPromise<T[]>(tx.objectStore(storeName).getAll());
  }

  async upsertEntry(entry: MemoryEntryRecord, opts?: { recordSync?: boolean }): Promise<void> {
    const rec = { ...entry, entered_at: entry.entered_at || new Date().toISOString() };
    await this.put('entries', rec);
    if (opts?.recordSync) {
      await this.enqueueSyncDelta({ table: 'entries', recordId: rec.id, action: 'upsert', payload: rec });
    }
  }

  async listEntries(opts?: { limit?: number; offset?: number }): Promise<MemoryEntryRecord[]> {
    const all = await this.getAll<MemoryEntryRecord>('entries');
    all.sort((a, b) =>
      String(a.event_date || a.entered_at || '').localeCompare(String(b.event_date || b.entered_at || ''))
    );
    return newestWithin(all, opts);
  }

  async deleteEntry(id: string, opts?: { recordSync?: boolean }): Promise<void> {
    const db = this.getDb();
    await reqToPromise(db.transaction('entries', 'readwrite').objectStore('entries').delete(id));
    await reqToPromise(db.transaction('embeddings', 'readwrite').objectStore('embeddings').delete(id));
    if (opts?.recordSync) {
      await this.enqueueSyncDelta({ table: 'entries', recordId: id, action: 'delete', payload: { id } });
    }
  }

  /** Removes one memory and everything worked out from it. */
  async forget(id: string): Promise<void> {
    const [entries, entities, edges, facts] = await Promise.all([this.listEntries(), this.listEntities(), this.listEdges(), this.listFacts()]);
    const traces = tracesOf(id, { entries, entities, edges, facts });
    for (const table of ['facts', 'edges', 'entities'] as const) {
      const tx = this.getDb().transaction(table, 'readwrite');
      await Promise.all(traces[table].map((gone) => reqToPromise(tx.objectStore(table).delete(gone))));
      for (const gone of traces[table]) await this.enqueueSyncDelta({ table, recordId: gone, action: 'delete', payload: { id: gone } });
    }
    for (const e of traces.rewrite) await this.upsertEntity(e, { recordSync: true });
    await this.deleteEntry(id, { recordSync: true });
  }

  async upsertEntity(entity: MemoryEntityRecord, opts?: { recordSync?: boolean }): Promise<void> {
    await this.put('entities', entity);
    if (opts?.recordSync) {
      await this.enqueueSyncDelta({ table: 'entities', recordId: entity.id, action: 'upsert', payload: entity });
    }
  }

  async listEntities(opts?: { limit?: number }): Promise<MemoryEntityRecord[]> {
    const all = await this.getAll<MemoryEntityRecord>('entities');
    return all.slice(0, opts?.limit);
  }

  async upsertEdge(edge: MemoryEdgeRecord, opts?: { recordSync?: boolean }): Promise<void> {
    const id = edge.id || `${edge.src}:${edge.relation}:${edge.dst}`;
    await this.put('edges', { ...edge, id });
    if (opts?.recordSync) {
      await this.enqueueSyncDelta({ table: 'edges', recordId: id, action: 'upsert', payload: { ...edge, id } });
    }
  }

  async listEdges(opts?: { limit?: number }): Promise<MemoryEdgeRecord[]> {
    const all = await this.getAll<MemoryEdgeRecord>('edges');
    return all.slice(0, opts?.limit);
  }

  async upsertFact(fact: MemoryFactRecord, opts?: { recordSync?: boolean }): Promise<void> {
    const id = fact.id || `${fact.entity_id}:${fact.key}:${fact.value.slice(0, 32)}`;
    await this.put('facts', { ...fact, id });
    if (opts?.recordSync) {
      await this.enqueueSyncDelta({ table: 'facts', recordId: id, action: 'upsert', payload: { ...fact, id } });
    }
  }

  async listFacts(opts?: { limit?: number }): Promise<MemoryFactRecord[]> {
    const all = await this.getAll<MemoryFactRecord>('facts');
    return all.slice(0, opts?.limit);
  }

  async saveEmbedding(entryId: string, vector: Float32Array | number[]): Promise<void> {
    await this.put('embeddings', { entryId, vector: Array.from(vector) });
  }

  async searchByVector(queryVector: Float32Array | number[], topK = 8): Promise<VectorSearchHit[]> {
    const [embRows, entries] = await Promise.all([
      this.getAll<{ entryId: string; vector: number[] }>('embeddings'),
      this.listEntries(),
    ]);
    const entryMap = new Map(entries.map((e) => [e.id, e]));
    const hits: VectorSearchHit[] = [];
    for (const row of embRows) {
      const entry = entryMap.get(row.entryId);
      if (!entry) continue;
      hits.push({
        entryId: row.entryId,
        score: Number(cosineSimilarity(queryVector, row.vector).toFixed(4)),
        entry,
      });
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, topK);
  }

  async searchEntriesFullText(query: string, limit = 10): Promise<MemoryEntryRecord[]> {
    const tokens = query
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (tokens.length === 0) return [];
    const entries = await this.listEntries();
    return entries
      .map((e) => {
        const lower = e.raw_text.toLowerCase();
        const score = tokens.reduce((acc, t) => acc + (lower.includes(t) ? 1 : 0), 0);
        return { e, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.e);
  }

  /** Keeps changes made in the same moment in order. */
  private queued = 0;
  async enqueueSyncDelta(op: Omit<SyncDeltaOp, 'id' | 'createdAt'>): Promise<SyncDeltaOp> {
    const full: SyncDeltaOp = {
      ...op,
      id: `sync-${Date.now()}-${String(++this.queued).padStart(8, '0')}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      syncedAt: null,
    };
    await this.put('sync_outbox', full);
    return full;
  }

  async listPendingDeltas(limit = 100): Promise<SyncDeltaOp[]> {
    const all = await this.getAll<SyncDeltaOp>('sync_outbox');
    return all
      .filter((d) => !d.syncedAt)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      .slice(0, limit);
  }

  async markDeltasSynced(ids: string[]): Promise<void> {
    const idSet = new Set(ids);
    const all = await this.getAll<SyncDeltaOp>('sync_outbox');
    const now = new Date().toISOString();
    for (const d of all) {
      if (idSet.has(d.id)) {
        await this.put('sync_outbox', { ...d, syncedAt: now });
      }
    }
  }

  async getMeta(key: string): Promise<string | null> {
    const tx = this.getDb().transaction('meta', 'readonly');
    const row = await reqToPromise<{ key: string; value: string } | undefined>(
      tx.objectStore('meta').get(key)
    );
    return row?.value ?? null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    await this.put('meta', { key, value });
  }

  async getStats(): Promise<LocalStoreStats> {
    const [entries, entities, edges, facts, embeddings, pending] = await Promise.all([
      this.getAll('entries'),
      this.getAll('entities'),
      this.getAll('edges'),
      this.getAll('facts'),
      this.getAll('embeddings'),
      this.listPendingDeltas(10000),
    ]);
    const approxBytes = JSON.stringify({ entries, entities, edges, facts }).length + embeddings.length * 1536;
    return {
      backend: 'indexeddb',
      entries: entries.length,
      entities: entities.length,
      edges: edges.length,
      facts: facts.length,
      embeddings: embeddings.length,
      pendingSync: pending.length,
      bytesOnDisk: approxBytes,
    };
  }

  async exportPortableSnapshot(userName = 'Me'): Promise<PortableBrainSnapshot> {
    const [entries, entities, edges, facts] = await Promise.all([
      this.listEntries(),
      this.listEntities(),
      this.listEdges(),
      this.listFacts(),
    ]);
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      userName,
      entries,
      entities,
      edges,
      facts,
    };
  }

  async importPortableSnapshot(snapshot: PortableBrainSnapshot) {
    for (const e of snapshot.entries || []) await this.upsertEntry(e);
    for (const ent of snapshot.entities || []) await this.upsertEntity(ent);
    for (const ed of snapshot.edges || []) await this.upsertEdge(ed);
    for (const f of snapshot.facts || []) await this.upsertFact(f);
    return {
      entries: snapshot.entries?.length || 0,
      entities: snapshot.entities?.length || 0,
      edges: snapshot.edges?.length || 0,
      facts: snapshot.facts?.length || 0,
    };
  }
}
