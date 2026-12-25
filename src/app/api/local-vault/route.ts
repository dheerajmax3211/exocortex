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

function resolveLocalVaultPath(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'default';
  return path.join(process.cwd(), '.exocortex', `vault-${safeId}.sqlite`);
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
      const deltas = Array.isArray(body?.deltas) ? body.deltas : [];
      const syncedIds: string[] = [];

      await withUserSqliteStore(user.id, async (store) => {
        for (const op of deltas) {
          if (!op?.id || !op?.table || !op?.payload) continue;
          try {
            if (op.table === 'entries') {
              await store.upsertEntry(op.payload);
              const { error } = await supabase.from('entries').upsert(
                {
                  raw_text: op.payload.raw_text,
                  event_date: op.payload.event_date || null,
                  entered_at: op.payload.entered_at || new Date().toISOString(),
                  source: op.payload.source || 'local_offline',
                  status: 'committed',
                  user_id: user.id,
                }
              );
              if (!error) syncedIds.push(op.id);
            } else if (op.table === 'entities') {
              await store.upsertEntity(op.payload);
              syncedIds.push(op.id);
            } else if (op.table === 'edges') {
              await store.upsertEdge(op.payload);
              syncedIds.push(op.id);
            } else if (op.table === 'facts') {
              await store.upsertFact(op.payload);
              syncedIds.push(op.id);
            }
          } catch {
            // Keep failed delta queued for next retry
          }
        }
        await store.setMeta('last_push_at', new Date().toISOString());
      });

      return NextResponse.json({
        ok: true,
        action: 'ingest_deltas',
        syncedIds,
        syncedCount: syncedIds.length,
      });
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
