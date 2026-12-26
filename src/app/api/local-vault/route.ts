import { withDb } from '@/lib/server/one-memory';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import { SqliteMemoryStore } from '@/lib/storage/sqlite-store';
import {
  pullSupabaseSnapshotToLocal,
  pushLocalDeltasToSupabase,
} from '@/lib/storage/sync-engine';
import {
  deduplicateEntries,
  extractAtomicClaims,
  runConsolidationAnalysis,
} from '@/lib/neuro-symbolic';

export const runtime = 'nodejs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Ensures any local record ID is a valid, deterministic RFC 4122 UUID scoped to the user
 * so Supabase upserts are 100% idempotent on retries and foreign keys stay intact.
 */
function toStableUuid(rawId: string | null | undefined, userId: string): string | null {
  if (!rawId || typeof rawId !== 'string') return null;
  const trimmed = rawId.trim();
  if (!trimmed) return null;
  if (UUID_REGEX.test(trimmed)) return trimmed.toLowerCase();

  const hash = crypto.createHash('sha256').update(`${userId}::${trimmed}`).digest('hex');
  const v4 = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-${
    ((parseInt(hash.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, '0')
  }${hash.slice(18, 20)}-${hash.slice(20, 32)}`;
  return v4;
}

function resolveLocalVaultPath(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'default';
  const preferredDir = path.join(process.cwd(), '.exocortex');
  try {
    fs.mkdirSync(preferredDir, { recursive: true });
    fs.accessSync(preferredDir, fs.constants.W_OK);
    return path.join(preferredDir, `vault-${safeId}.sqlite`);
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'exocortex-vault');
    fs.mkdirSync(tmpDir, { recursive: true });
    return path.join(tmpDir, `vault-${safeId}.sqlite`);
  }
}

async function withUserSqliteStore<T>(
  userId: string,
  fn: (store: SqliteMemoryStore, filePath: string) => Promise<T>
): Promise<T> {
  const filePath = resolveLocalVaultPath(userId);
  const store = new SqliteMemoryStore(filePath);
  await store.init();
  try {
    return await fn(store, filePath);
  } finally {
    await store.close();
  }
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

    const data = await withUserSqliteStore(user.id, async (store, filePath) => {
      const [stats, lastPullAt, lastPushAt] = await Promise.all([
        store.getStats(),
        store.getMeta('last_pull_at'),
        store.getMeta('last_push_at'),
      ]);
      return {
        vaultPath: path.relative(process.cwd(), filePath),
        stats,
        lastPullAt,
        lastPushAt,
      };
    });

    return NextResponse.json(data);
  } catch (err: any) {
    console.error('[api/local-vault GET] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to inspect local SQLite vault' },
      { status: 500 }
    );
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
    const action = String(body?.action || 'pull');

    if (action === 'pull') {
      const result = await withUserSqliteStore(user.id, async (store, filePath) => {
        const pulled = await pullSupabaseSnapshotToLocal(store, supabase, user.id);
        const stats = await store.getStats();
        const entries = await store.listEntries({ limit: 2000 });
        const entities = await store.listEntities({ limit: 2000 });
        const facts = await store.listFacts({ limit: 4000 });
        const { canonicalEntries } = deduplicateEntries(entries);
        const { claims, arcs } = extractAtomicClaims({
          entries: canonicalEntries,
          entities,
          facts,
        });
        const consolidation = runConsolidationAnalysis({
          entries,
          claims,
          arcsCount: arcs.length,
        });

        return {
          ok: true,
          action: 'pull',
          vaultPath: path.relative(process.cwd(), filePath),
          pulled,
          stats,
          consolidationSummary: {
            duplicateGroups: consolidation.duplicateGroups.length,
            duplicateEntries: consolidation.duplicateCount,
            canonicalEpisodes: consolidation.episodes.length,
            claimsExtracted: consolidation.claimsCount,
            lifeArcs: consolidation.arcsCount,
          },
          lastPullAt: await store.getMeta('last_pull_at'),
        };
      });

      return NextResponse.json(result);
    }

    if (action === 'push') {
      const result = await withUserSqliteStore(user.id, async (store, filePath) => {
        const pushed = await pushLocalDeltasToSupabase(store, supabase, user.id);
        const stats = await store.getStats();
        return {
          ok: true,
          action: 'push',
          vaultPath: path.relative(process.cwd(), filePath),
          pushed,
          stats,
          lastPushAt: await store.getMeta('last_push_at'),
        };
      });
      return NextResponse.json(result);
    }

    if (action === 'ingest_deltas') {
      const rawDeltas = Array.isArray(body?.deltas) ? body.deltas : [];
      const hasEntryDeltas = rawDeltas.some((d: any) => d?.table === 'entries');
      if (hasEntryDeltas) {
        const { checkCloudNoteEntitlement } = await import('@/lib/server/billing');
        const ent = await checkCloudNoteEntitlement(supabase, user.id);
        if (!ent.allowed) {
          return NextResponse.json(
            {
              ok: false,
              upgradeRequired: true,
              error: ent.reason,
              syncedIds: [],
              syncedCount: 0,
              failedCount: rawDeltas.length,
            },
            { status: 402 }
          );
        }
      }
      // Order by foreign-key dependency so parent entries & entities exist before edges & facts
      const tableOrder: Record<string, number> = { entries: 0, entities: 1, edges: 2, facts: 3 };
      const deltas = [...rawDeltas].sort(
        (a, b) => (tableOrder[String(a?.table)] ?? 99) - (tableOrder[String(b?.table)] ?? 99)
      );

      // Remap any local root "Me" entity (`is_user: true` or `local:me`) onto the cloud account's
      // real Me entity UUID so Local->Cloud sync NEVER creates duplicate Me entities!
      const cloudMe = await getOrCreateMeEntity(supabase, user.id).catch(() => null);
      const entityIdRemap = new Map<string, string>();
      if (cloudMe?.id) {
        entityIdRemap.set('local:me', cloudMe.id);
        const defaultLocalMeUuid = toStableUuid('local:me', user.id);
        if (defaultLocalMeUuid) entityIdRemap.set(defaultLocalMeUuid, cloudMe.id);
        for (const op of deltas) {
          if (op?.table === 'entities' && op?.payload?.props?.is_user === true) {
            const rawEntId = String(op.payload.id || op.recordId || '');
            if (rawEntId) {
              entityIdRemap.set(rawEntId, cloudMe.id);
              const mapped = toStableUuid(rawEntId, user.id);
              if (mapped) entityIdRemap.set(mapped, cloudMe.id);
            }
          }
        }
      }

      const resolveEntityUuid = (rawId: string | null | undefined): string | null => {
        if (!rawId) return null;
        if (entityIdRemap.has(rawId)) return entityIdRemap.get(rawId)!;
        const stable = toStableUuid(rawId, user.id);
        if (stable && entityIdRemap.has(stable)) return entityIdRemap.get(stable)!;
        return stable;
      };

      const syncedIds: string[] = [];
      const failed: Array<{ id: string; table: string; error: string }> = [];

      await withUserSqliteStore(user.id, async (store) => {
        for (const op of deltas) {
          if (!op?.id || !op?.table || !op?.payload) continue;
          try {
            if (op.action === 'delete') {
              if (!['entries', 'entities', 'edges', 'facts'].includes(op.table)) continue;
              const rawId = op.payload.id || op.recordId;
              const goneId = op.table === 'entities' ? resolveEntityUuid(rawId) : toStableUuid(rawId, user.id);
              if (goneId && goneId !== cloudMe?.id) {
                await withDb(supabase).removeSynced(op.table, goneId, user.id);
                if (op.table === 'entries') await store.deleteEntry(goneId);
              }
              syncedIds.push(op.id);
            } else if (op.table === 'entries') {
              const stableId = toStableUuid(op.payload.id || op.recordId || op.id, user.id)!;
              const row = {
                id: stableId,
                user_id: user.id,
                raw_text: String(op.payload.raw_text || ''),
                event_date: op.payload.event_date || null,
                entered_at: op.payload.entered_at || new Date().toISOString(),
                source: op.payload.source || 'local_offline',
                status: op.payload.status === 'archived' ? 'archived' : 'committed',
              };
              const { error } = await supabase.from('entries').upsert(row, { onConflict: 'id' });
              if (error) {
                failed.push({ id: op.id, table: op.table, error: error.message });
              } else {
                await store.upsertEntry({ ...op.payload, id: stableId });
                syncedIds.push(op.id);
              }
            } else if (op.table === 'entities') {
              const rawEntId = op.payload.id || op.recordId || op.id;
              // If this is a local root "Me" entity and cloud already has one, skip creating a duplicate Me!
              if (cloudMe?.id && (op.payload.props?.is_user === true || rawEntId === 'local:me')) {
                await store.upsertEntity({ ...op.payload, id: cloudMe.id });
                syncedIds.push(op.id);
                continue;
              }
              const stableId = resolveEntityUuid(rawEntId)!;
              const row = {
                id: stableId,
                user_id: user.id,
                name: String(op.payload.name || 'Unnamed'),
                type: String(op.payload.type || 'other'),
                summary: op.payload.summary || null,
                aliases: Array.isArray(op.payload.aliases) ? op.payload.aliases : [],
                props: op.payload.props && typeof op.payload.props === 'object' ? op.payload.props : {},
              };
              const { error } = await supabase.from('entities').upsert(row, { onConflict: 'id' });
              if (error) {
                failed.push({ id: op.id, table: op.table, error: error.message });
              } else {
                await store.upsertEntity({ ...op.payload, id: stableId });
                syncedIds.push(op.id);
              }
            } else if (op.table === 'edges') {
              const stableId = toStableUuid(op.payload.id || op.recordId || op.id, user.id)!;
              const srcId = resolveEntityUuid(op.payload.src);
              const dstId = resolveEntityUuid(op.payload.dst);
              if (!srcId || !dstId) {
                failed.push({ id: op.id, table: op.table, error: 'Missing src or dst entity id' });
                continue;
              }
              const row = {
                id: stableId,
                user_id: user.id,
                src: srcId,
                dst: dstId,
                relation: String(op.payload.relation || 'related_to'),
                occurred_on: op.payload.occurred_on || null,
                valid_from: op.payload.valid_from || null,
                props: op.payload.props && typeof op.payload.props === 'object' ? op.payload.props : {},
              };
              const { error } = await supabase.from('edges').upsert(row, { onConflict: 'id' });
              if (error) {
                failed.push({ id: op.id, table: op.table, error: error.message });
              } else {
                await store.upsertEdge({ ...op.payload, id: stableId, src: srcId, dst: dstId });
                syncedIds.push(op.id);
              }
            } else if (op.table === 'facts') {
              const stableId = toStableUuid(op.payload.id || op.recordId || op.id, user.id)!;
              const entityId = resolveEntityUuid(op.payload.entity_id);
              const entryId = toStableUuid(op.payload.entry_id, user.id);
              if (!entityId) {
                failed.push({ id: op.id, table: op.table, error: 'Missing entity_id' });
                continue;
              }
              const row = {
                id: stableId,
                user_id: user.id,
                entity_id: entityId,
                key: String(op.payload.key || 'fact'),
                value: String(op.payload.value || ''),
                valid_from: op.payload.valid_from || null,
                entry_id: entryId,
              };
              const { error } = await supabase.from('facts').upsert(row, { onConflict: 'id' });
              if (error) {
                failed.push({ id: op.id, table: op.table, error: error.message });
              } else {
                await store.upsertFact({
                  ...op.payload,
                  id: stableId,
                  entity_id: entityId,
                  entry_id: entryId,
                });
                syncedIds.push(op.id);
              }
            }
          } catch (deltaErr: any) {
            // Keep failed delta queued for next retry — NEVER claim it synced!
            failed.push({
              id: op.id,
              table: String(op.table),
              error: deltaErr?.message || 'Unexpected sync error',
            });
          }
        }
        if (syncedIds.length > 0) {
          await store.setMeta('last_push_at', new Date().toISOString());
        }
      });

      return NextResponse.json(
        {
          ok: failed.length === 0,
          action: 'ingest_deltas',
          syncedIds,
          syncedCount: syncedIds.length,
          failedIds: failed.map((f) => f.id),
          failedCount: failed.length,
          failures: failed.slice(0, 20),
        },
        { status: failed.length > 0 && syncedIds.length === 0 ? 502 : 200 }
      );
    }

    if (action === 'export') {
      const me = await getOrCreateMeEntity(supabase, user.id).catch(() => null);
      const snapshot = await withUserSqliteStore(user.id, async (store) => {
        const stats = await store.getStats();
        if (stats.entries === 0) {
          await pullSupabaseSnapshotToLocal(store, supabase, user.id);
        }
        return store.exportPortableSnapshot(me?.name || 'Me');
      });

      return new NextResponse(JSON.stringify(snapshot, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Content-Disposition': `attachment; filename="exocortex-portable-vault-${new Date().toISOString().slice(0, 10)}.json"`,
        },
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    console.error('[api/local-vault POST] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Local vault operation failed' },
      { status: 500 }
    );
  }
}
