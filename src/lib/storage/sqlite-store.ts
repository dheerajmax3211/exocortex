import fs from 'fs';
import path from 'path';
import { cosineSimilarity } from './local-embeddings';

interface SqliteStatementLike {
  run: (...params: unknown[]) => unknown;
  get: (...params: unknown[]) => any;
  all: (...params: unknown[]) => any[];
}

interface SqliteDatabaseLike {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatementLike;
  close: () => void;
}

function loadNodeSqliteDatabaseSync(): new (filePath: string) => SqliteDatabaseLike {
  const proc = process as unknown as {
    getBuiltinModule?: (id: string) => { DatabaseSync?: new (filePath: string) => SqliteDatabaseLike };
  };
  const builtin = proc.getBuiltinModule?.('node:sqlite');
  if (builtin?.DatabaseSync) {
    return builtin.DatabaseSync;
  }
  // Fallback for Node runtimes without getBuiltinModule (bypass static webpack resolution)
  const req = Function('return require')() as (id: string) => {
    DatabaseSync?: new (filePath: string) => SqliteDatabaseLike;
  };
  const mod = req('node:sqlite');
  if (!mod?.DatabaseSync) {
    throw new Error('Node built-in SQLite (node:sqlite) is unavailable in this runtime.');
  }
  return mod.DatabaseSync;
}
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

export const SQLITE_SCHEMA_DDL = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  raw_text TEXT NOT NULL,
  event_date TEXT,
  entered_at TEXT NOT NULL,
  source TEXT DEFAULT 'typed',
  status TEXT DEFAULT 'committed'
);

CREATE VIRTUAL TABLE IF NOT EXISTS entries_fts USING fts5(
  id UNINDEXED,
  raw_text,
  tokenize = 'porter unicode61'
);

CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  summary TEXT,
  aliases_json TEXT DEFAULT '[]',
  props_json TEXT DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS edges (
  id TEXT PRIMARY KEY,
  src TEXT NOT NULL,
  dst TEXT NOT NULL,
  relation TEXT NOT NULL,
  occurred_on TEXT,
  valid_from TEXT,
  props_json TEXT DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS facts (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  valid_from TEXT,
  entry_id TEXT
);

CREATE TABLE IF NOT EXISTS embeddings (
  entry_id TEXT PRIMARY KEY,
  dim INTEGER NOT NULL,
  vec_blob BLOB NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_outbox (
  id TEXT PRIMARY KEY,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  action TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  synced_at TEXT
);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entries_date ON entries(event_date, entered_at);
CREATE INDEX IF NOT EXISTS idx_facts_entity ON facts(entity_id, key);
CREATE INDEX IF NOT EXISTS idx_edges_src_dst ON edges(src, dst);
CREATE INDEX IF NOT EXISTS idx_sync_pending ON sync_outbox(synced_at);
`;

/**
 * On-Device SQLite Local-First MemoryStore (built on Node 24's built-in `node:sqlite`,
 * using the exact portable SQLite + FTS5 schema shared with Capacitor iOS/Android & Tauri macOS).
 */
export class SqliteMemoryStore implements MemoryStore {
  readonly backend = 'sqlite' as const;
  private db: SqliteDatabaseLike | null = null;
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private getDb(): SqliteDatabaseLike {
    if (!this.db) {
      throw new Error('SqliteMemoryStore not initialized — call init() first.');
    }
    return this.db;
  }

  async init(): Promise<void> {
    if (this.db) return;
    if (this.filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    }
    const DatabaseSyncCtor = loadNodeSqliteDatabaseSync();
    this.db = new DatabaseSyncCtor(this.filePath);
    this.db.exec(SQLITE_SCHEMA_DDL);
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  async upsertEntry(entry: MemoryEntryRecord, opts?: { recordSync?: boolean }): Promise<void> {
    const db = this.getDb();
    const enteredAt = entry.entered_at || new Date().toISOString();
    db.prepare(
      `INSERT INTO entries (id, raw_text, event_date, entered_at, source, status)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         raw_text = excluded.raw_text,
         event_date = excluded.event_date,
         entered_at = excluded.entered_at,
         source = excluded.source,
         status = excluded.status`
    ).run(
      entry.id,
      entry.raw_text,
      entry.event_date || null,
      enteredAt,
      entry.source || 'typed',
      entry.status || 'committed'
    );

    db.prepare(`DELETE FROM entries_fts WHERE id = ?`).run(entry.id);
    db.prepare(`INSERT INTO entries_fts (id, raw_text) VALUES (?, ?)`).run(entry.id, entry.raw_text);

    if (opts?.recordSync) {
      await this.enqueueSyncDelta({
        table: 'entries',
        recordId: entry.id,
        action: 'upsert',
        payload: { ...entry, entered_at: enteredAt },
      });
    }
  }

  async listEntries(opts?: { limit?: number; offset?: number }): Promise<MemoryEntryRecord[]> {
    const db = this.getDb();
    const limit = opts?.limit ?? -1;
    const offset = opts?.offset ?? 0;
    const rows = db
      .prepare(
        `SELECT id, raw_text, event_date, entered_at, source, status
         FROM entries
         ORDER BY COALESCE(event_date, entered_at) DESC
         LIMIT ? OFFSET ?`
      )
      .all(limit, offset) as any[];

    // Oldest first, but a limit leaves out the oldest and never the newest.
    return rows.reverse().map((r) => ({
      id: r.id,
      raw_text: r.raw_text,
      event_date: r.event_date,
      entered_at: r.entered_at,
      source: r.source,
      status: r.status,
    }));
  }

  async deleteEntry(id: string, opts?: { recordSync?: boolean }): Promise<void> {
    const db = this.getDb();
    db.prepare(`DELETE FROM entries WHERE id = ?`).run(id);
    db.prepare(`DELETE FROM entries_fts WHERE id = ?`).run(id);
    db.prepare(`DELETE FROM embeddings WHERE entry_id = ?`).run(id);
    if (opts?.recordSync) {
      await this.enqueueSyncDelta({
        table: 'entries',
        recordId: id,
        action: 'delete',
        payload: { id },
      });
    }
  }

  async upsertEntity(entity: MemoryEntityRecord, opts?: { recordSync?: boolean }): Promise<void> {
    const db = this.getDb();
    db.prepare(
      `INSERT INTO entities (id, name, type, summary, aliases_json, props_json)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         type = excluded.type,
         summary = excluded.summary,
         aliases_json = excluded.aliases_json,
         props_json = excluded.props_json`
    ).run(
      entity.id,
      entity.name,
      entity.type,
      entity.summary || null,
      JSON.stringify(entity.aliases || []),
      JSON.stringify(entity.props || {})
    );

    if (opts?.recordSync) {
      await this.enqueueSyncDelta({
        table: 'entities',
        recordId: entity.id,
        action: 'upsert',
        payload: entity,
      });
    }
  }

  async listEntities(opts?: { limit?: number }): Promise<MemoryEntityRecord[]> {
    const db = this.getDb();
    const limit = opts?.limit ?? -1;
    const rows = db
      .prepare(`SELECT id, name, type, summary, aliases_json, props_json FROM entities LIMIT ?`)
      .all(limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      summary: r.summary,
      aliases: JSON.parse(r.aliases_json || '[]'),
      props: JSON.parse(r.props_json || '{}'),
    }));
  }

  async upsertEdge(edge: MemoryEdgeRecord, opts?: { recordSync?: boolean }): Promise<void> {
    const db = this.getDb();
    const id = edge.id || `${edge.src}:${edge.relation}:${edge.dst}`;
    db.prepare(
      `INSERT INTO edges (id, src, dst, relation, occurred_on, valid_from, props_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         relation = excluded.relation,
         occurred_on = excluded.occurred_on,
         valid_from = excluded.valid_from,
         props_json = excluded.props_json`
    ).run(
      id,
      edge.src,
      edge.dst,
      edge.relation,
      edge.occurred_on || null,
      edge.valid_from || null,
      JSON.stringify(edge.props || {})
    );

    if (opts?.recordSync) {
      await this.enqueueSyncDelta({
        table: 'edges',
        recordId: id,
        action: 'upsert',
        payload: { ...edge, id },
      });
    }
  }

  async listEdges(opts?: { limit?: number }): Promise<MemoryEdgeRecord[]> {
    const db = this.getDb();
    const limit = opts?.limit ?? -1;
    const rows = db
      .prepare(`SELECT id, src, dst, relation, occurred_on, valid_from, props_json FROM edges LIMIT ?`)
      .all(limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      src: r.src,
      dst: r.dst,
      relation: r.relation,
      occurred_on: r.occurred_on,
      valid_from: r.valid_from,
      props: JSON.parse(r.props_json || '{}'),
    }));
  }

  async upsertFact(fact: MemoryFactRecord, opts?: { recordSync?: boolean }): Promise<void> {
    const db = this.getDb();
    const id = fact.id || `${fact.entity_id}:${fact.key}:${fact.value.slice(0, 32)}`;
    db.prepare(
      `INSERT INTO facts (id, entity_id, key, value, valid_from, entry_id)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         value = excluded.value,
         valid_from = excluded.valid_from,
         entry_id = excluded.entry_id`
    ).run(
      id,
      fact.entity_id,
      fact.key,
      fact.value,
      fact.valid_from || null,
      fact.entry_id || null
    );

    if (opts?.recordSync) {
      await this.enqueueSyncDelta({
        table: 'facts',
        recordId: id,
        action: 'upsert',
        payload: { ...fact, id },
      });
    }
  }

  async listFacts(opts?: { limit?: number }): Promise<MemoryFactRecord[]> {
    const db = this.getDb();
    const limit = opts?.limit ?? -1;
    const rows = db
      .prepare(`SELECT id, entity_id, key, value, valid_from, entry_id FROM facts LIMIT ?`)
      .all(limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      entity_id: r.entity_id,
      key: r.key,
      value: r.value,
      valid_from: r.valid_from,
      entry_id: r.entry_id,
    }));
  }

  async saveEmbedding(entryId: string, vector: Float32Array | number[]): Promise<void> {
    const db = this.getDb();
    const f32 = vector instanceof Float32Array ? vector : new Float32Array(vector);
    const bytes = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
    db.prepare(
      `INSERT INTO embeddings (entry_id, dim, vec_blob)
       VALUES (?, ?, ?)
       ON CONFLICT(entry_id) DO UPDATE SET dim = excluded.dim, vec_blob = excluded.vec_blob`
    ).run(entryId, f32.length, bytes);
  }

  async searchByVector(queryVector: Float32Array | number[], topK = 8): Promise<VectorSearchHit[]> {
    const db = this.getDb();
    const qVec = queryVector instanceof Float32Array ? queryVector : new Float32Array(queryVector);
    const rows = db
      .prepare(
        `SELECT e.entry_id, e.dim, e.vec_blob, en.raw_text, en.event_date, en.entered_at, en.source, en.status
         FROM embeddings e
         JOIN entries en ON en.id = e.entry_id`
      )
      .all() as any[];

    const scored: VectorSearchHit[] = [];
    for (const r of rows) {
      const buf = r.vec_blob as Uint8Array;
      const vec = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
      const score = cosineSimilarity(qVec, vec);
      scored.push({
        entryId: r.entry_id,
        score: Number(score.toFixed(4)),
        entry: {
          id: r.entry_id,
          raw_text: r.raw_text,
          event_date: r.event_date,
          entered_at: r.entered_at,
          source: r.source,
          status: r.status,
        },
      });
    }

    return scored.sort((a, b) => b.score - a.score).slice(0, topK);
  }

  async searchEntriesFullText(query: string, limit = 10): Promise<MemoryEntryRecord[]> {
    const db = this.getDb();
    const tokens = query
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2)
      .slice(0, 6);

    if (tokens.length === 0) return [];
    const ftsQuery = tokens.map((t) => `"${t}"`).join(' OR ');

    try {
      const rows = db
        .prepare(
          `SELECT en.id, en.raw_text, en.event_date, en.entered_at, en.source, en.status
           FROM entries_fts f
           JOIN entries en ON en.id = f.id
           WHERE entries_fts MATCH ?
           ORDER BY bm25(entries_fts)
           LIMIT ?`
        )
        .all(ftsQuery, limit) as any[];
      return rows.map((r) => ({
        id: r.id,
        raw_text: r.raw_text,
        event_date: r.event_date,
        entered_at: r.entered_at,
        source: r.source,
        status: r.status,
      }));
    } catch {
      return [];
    }
  }

  async enqueueSyncDelta(op: Omit<SyncDeltaOp, 'id' | 'createdAt'>): Promise<SyncDeltaOp> {
    const db = this.getDb();
    const full: SyncDeltaOp = {
      ...op,
      id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      syncedAt: null,
    };
    db.prepare(
      `INSERT INTO sync_outbox (id, table_name, record_id, action, payload_json, created_at, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`
    ).run(
      full.id,
      full.table,
      full.recordId,
      full.action,
      JSON.stringify(full.payload),
      full.createdAt
    );
    return full;
  }

  async listPendingDeltas(limit = 100): Promise<SyncDeltaOp[]> {
    const db = this.getDb();
    const rows = db
      .prepare(
        `SELECT id, table_name, record_id, action, payload_json, created_at, synced_at
         FROM sync_outbox
         WHERE synced_at IS NULL
         ORDER BY created_at ASC
         LIMIT ?`
      )
      .all(limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      table: r.table_name,
      recordId: r.record_id,
      action: r.action,
      payload: JSON.parse(r.payload_json || '{}'),
      createdAt: r.created_at,
      syncedAt: r.synced_at,
    }));
  }

  async markDeltasSynced(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const db = this.getDb();
    const now = new Date().toISOString();
    const stmt = db.prepare(`UPDATE sync_outbox SET synced_at = ? WHERE id = ?`);
    for (const id of ids) {
      stmt.run(now, id);
    }
  }

  async getMeta(key: string): Promise<string | null> {
    const db = this.getDb();
    const row = db.prepare(`SELECT value FROM meta WHERE key = ?`).get(key) as any;
    return row ? String(row.value) : null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    const db = this.getDb();
    db.prepare(
      `INSERT INTO meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run(key, value);
  }

  async getStats(): Promise<LocalStoreStats> {
    const db = this.getDb();
    const count = (sql: string) => Number((db.prepare(sql).get() as any)?.c || 0);
    let bytesOnDisk = 0;
    if (this.filePath !== ':memory:' && fs.existsSync(this.filePath)) {
      bytesOnDisk = fs.statSync(this.filePath).size;
      const wal = `${this.filePath}-wal`;
      if (fs.existsSync(wal)) bytesOnDisk += fs.statSync(wal).size;
    }

    return {
      backend: 'sqlite',
      entries: count(`SELECT COUNT(*) AS c FROM entries`),
      entities: count(`SELECT COUNT(*) AS c FROM entities`),
      edges: count(`SELECT COUNT(*) AS c FROM edges`),
      facts: count(`SELECT COUNT(*) AS c FROM facts`),
      embeddings: count(`SELECT COUNT(*) AS c FROM embeddings`),
      pendingSync: count(`SELECT COUNT(*) AS c FROM sync_outbox WHERE synced_at IS NULL`),
      bytesOnDisk,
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
