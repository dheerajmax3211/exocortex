import type { SelfSnapshot } from '@/lib/brain/self-store';
import type {
  MemoryEdgeRecord,
  MemoryEntityRecord,
  MemoryEntryRecord,
  MemoryFactRecord,
} from '@/lib/neuro-symbolic/types';

export type SyncEntityTable = 'entries' | 'entities' | 'edges' | 'facts';

export interface SyncDeltaOp {
  id: string;
  table: SyncEntityTable;
  recordId: string;
  action: 'upsert' | 'delete';
  payload: Record<string, any>;
  createdAt: string;
  syncedAt?: string | null;
}

export interface VectorSearchHit {
  entryId: string;
  score: number;
  entry: MemoryEntryRecord;
}

export interface LocalStoreStats {
  backend: 'sqlite' | 'indexeddb' | 'memory';
  entries: number;
  entities: number;
  edges: number;
  facts: number;
  embeddings: number;
  pendingSync: number;
  bytesOnDisk: number;
}

export interface PortableBrainSnapshot {
  schemaVersion: 1;
  exportedAt: string;
  userName: string;
  entries: MemoryEntryRecord[];
  entities: MemoryEntityRecord[];
  edges: MemoryEdgeRecord[];
  facts: MemoryFactRecord[];
  /** What the brain learned about the person. Copies made before it existed have none. */
  self?: SelfSnapshot;
}

/**
 * Platform-agnostic local-first storage contract.
 * Implemented by:
 *   - SqliteMemoryStore (Node / macOS / Tauri / native SQLite + FTS5)
 *   - BrowserIndexedDbStore (Browser / PWA / iOS WKWebView / Android WebView)
 * Works 100% offline with zero Supabase account required; optional cloud sync
 * rides cleanly on top via SyncDeltaOp outbox queues.
 */
export interface MemoryStore {
  readonly backend: 'sqlite' | 'indexeddb' | 'memory';

  init(): Promise<void>;
  close(): Promise<void>;

  upsertEntry(entry: MemoryEntryRecord, opts?: { recordSync?: boolean }): Promise<void>;
  listEntries(opts?: { limit?: number; offset?: number }): Promise<MemoryEntryRecord[]>;
  deleteEntry(id: string, opts?: { recordSync?: boolean }): Promise<void>;

  upsertEntity(entity: MemoryEntityRecord, opts?: { recordSync?: boolean }): Promise<void>;
  listEntities(opts?: { limit?: number }): Promise<MemoryEntityRecord[]>;

  upsertEdge(edge: MemoryEdgeRecord, opts?: { recordSync?: boolean }): Promise<void>;
  listEdges(opts?: { limit?: number }): Promise<MemoryEdgeRecord[]>;

  upsertFact(fact: MemoryFactRecord, opts?: { recordSync?: boolean }): Promise<void>;
  listFacts(opts?: { limit?: number }): Promise<MemoryFactRecord[]>;

  saveEmbedding(entryId: string, vector: Float32Array | number[]): Promise<void>;
  searchByVector(queryVector: Float32Array | number[], topK?: number): Promise<VectorSearchHit[]>;
  searchEntriesFullText(query: string, limit?: number): Promise<MemoryEntryRecord[]>;

  enqueueSyncDelta(op: Omit<SyncDeltaOp, 'id' | 'createdAt'>): Promise<SyncDeltaOp>;
  listPendingDeltas(limit?: number): Promise<SyncDeltaOp[]>;
  markDeltasSynced(ids: string[]): Promise<void>;

  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;

  getStats(): Promise<LocalStoreStats>;
  exportPortableSnapshot(userName?: string): Promise<PortableBrainSnapshot>;
  importPortableSnapshot(snapshot: PortableBrainSnapshot): Promise<{
    entries: number;
    entities: number;
    edges: number;
    facts: number;
  }>;
}
