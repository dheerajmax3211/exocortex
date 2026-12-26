import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import {
  deduplicateEntries,
  extractAtomicClaims,
  runConsolidationAnalysis,
} from '@/lib/neuro-symbolic';
import {
  fetchAllActiveEntities,
  fetchAllActiveEntries,
  fetchAllActiveFacts,
} from '@/lib/server/supabase-pagination';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [me, activeEntries, archivedRes, entities, facts] = await Promise.all([
      getOrCreateMeEntity(supabase, user.id),
      fetchAllActiveEntries(supabase, user.id, 10000),
      supabase
        .from('entries')
        .select('id, raw_text, event_date, entered_at, source, status')
        .eq('user_id', user.id)
        .eq('status', 'archived')
        .order('entered_at', { ascending: false })
        .limit(500),
      fetchAllActiveEntities(supabase, user.id, 10000),
      fetchAllActiveFacts(supabase, user.id, 15000),
    ]);

    const archivedEntries = archivedRes.data || [];

    const { canonicalEntries } = deduplicateEntries(activeEntries);
    const { claims, arcs } = extractAtomicClaims({
      entries: canonicalEntries,
      entities,
      facts,
      userName: me?.name || 'Me',
    });

    const report = runConsolidationAnalysis({
      entries: activeEntries,
      claims,
      arcsCount: arcs.length,
    });

    return NextResponse.json({
      report,
      arcs,
      archivedCount: archivedEntries.length,
      archivedEntries: archivedEntries.slice(0, 50).map((e) => ({
        id: e.id,
        date: e.event_date || String(e.entered_at || '').slice(0, 10),
        snippet: String(e.raw_text || '').replace(/\s+/g, ' ').slice(0, 140),
      })),
    });
  } catch (err: any) {
    console.error('[api/consolidate GET] error:', err);
    return NextResponse.json({ error: err?.message || 'Consolidation audit failed' }, { status: 500 });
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

    // Reversible Undo / Restore for previously archived duplicate entries
    if (body.action === 'restore_archived') {
      const requestedIds: string[] = Array.isArray(body.entryIds)
        ? body.entryIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
        : [];

      let query = supabase
        .from('entries')
        .update({ status: 'committed' })
        .eq('user_id', user.id)
        .eq('status', 'archived');

      if (requestedIds.length > 0) {
        query = query.in('id', requestedIds);
      }

      const { data: restored, error } = await query.select('id');
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        action: 'restore_archived',
        restoredEntries: restored?.length || 0,
      });
    }

    if (body.action !== 'dedupe' || body.confirm !== true) {
      return NextResponse.json(
        {
          error:
            'Pass { action: "dedupe", confirm: true } to soft-archive duplicates, or { action: "restore_archived" } to undo.',
        },
        { status: 400 }
      );
    }

    const entries = await fetchAllActiveEntries(supabase, user.id, 10000);
    const { duplicateGroups } = deduplicateEntries(entries);
    let archivedEntries = 0;
    const archivedIds: string[] = [];

    for (const grp of duplicateGroups) {
      for (const dupId of grp.duplicateEntryIds) {
        // Re-point any facts, edges, or entity provenance safely to canonical entry
        // and SOFT-ARCHIVE (never permanently delete) the duplicate so Undo is always possible.
        await Promise.all([
          supabase
            .from('facts')
            .update({ entry_id: grp.canonicalEntryId })
            .eq('entry_id', dupId)
            .eq('user_id', user.id),
          supabase
            .from('edges')
            .update({ entry_id: grp.canonicalEntryId })
            .eq('entry_id', dupId)
            .eq('user_id', user.id),
          supabase
            .from('entities')
            .update({ created_from_entry: grp.canonicalEntryId })
            .eq('created_from_entry', dupId)
            .eq('user_id', user.id),
        ]);

        const { error: archiveErr } = await supabase
          .from('entries')
          .update({ status: 'archived' })
          .eq('id', dupId)
          .eq('user_id', user.id);

        if (!archiveErr) {
          archivedEntries++;
          archivedIds.push(dupId);
        }
      }
    }

    return NextResponse.json({
      success: true,
      reversible: true,
      duplicateGroupsMerged: duplicateGroups.length,
      archivedEntries,
      removedEntries: archivedEntries,
      archivedIds,
    });
  } catch (err: any) {
    console.error('[api/consolidate POST] error:', err);
    return NextResponse.json({ error: err?.message || 'Deduplication failed' }, { status: 500 });
  }
}
