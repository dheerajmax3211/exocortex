import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import {
  deduplicateEntries,
  extractAtomicClaims,
  runConsolidationAnalysis,
} from '@/lib/neuro-symbolic';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [me, entriesRes, entitiesRes, factsRes] = await Promise.all([
      getOrCreateMeEntity(supabase, user.id),
      supabase
        .from('entries')
        .select('id, raw_text, event_date, entered_at, source, status')
        .eq('user_id', user.id)
        .order('entered_at', { ascending: true })
        .limit(1000),
      supabase
        .from('entities')
        .select('id, name, type, summary, props')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .limit(1000),
      supabase
        .from('facts')
        .select('id, entity_id, key, value, valid_from, entry_id')
        .eq('user_id', user.id)
        .is('invalidated_at', null)
        .limit(1500),
    ]);

    const entries = entriesRes.data || [];
    const { canonicalEntries } = deduplicateEntries(entries);
    const { claims, arcs } = extractAtomicClaims({
      entries: canonicalEntries,
      entities: entitiesRes.data || [],
      facts: factsRes.data || [],
      userName: me?.name || 'Me',
    });

    const report = runConsolidationAnalysis({
      entries,
      claims,
      arcsCount: arcs.length,
    });

    return NextResponse.json({
      report,
      arcs,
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
    if (body.action !== 'dedupe' || body.confirm !== true) {
      return NextResponse.json(
        { error: 'Pass { action: "dedupe", confirm: true } to execute duplicate consolidation.' },
        { status: 400 }
      );
    }

    const { data: entries } = await supabase
      .from('entries')
      .select('id, raw_text, event_date, entered_at')
      .eq('user_id', user.id)
      .order('entered_at', { ascending: true })
      .limit(1000);

    const { duplicateGroups } = deduplicateEntries(entries || []);
    let removedEntries = 0;

    for (const grp of duplicateGroups) {
      for (const dupId of grp.duplicateEntryIds) {
        // Re-point any facts, edges, or entity provenance safely to canonical entry before removing duplicate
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
          supabase.from('entry_entities').delete().eq('entry_id', dupId),
        ]);

        const { error: delErr } = await supabase
          .from('entries')
          .delete()
          .eq('id', dupId)
          .eq('user_id', user.id);

        if (!delErr) removedEntries++;
      }
    }

    return NextResponse.json({
      success: true,
      duplicateGroupsMerged: duplicateGroups.length,
      removedEntries,
    });
  } catch (err: any) {
    console.error('[api/consolidate POST] error:', err);
    return NextResponse.json({ error: err?.message || 'Deduplication failed' }, { status: 500 });
  }
}
