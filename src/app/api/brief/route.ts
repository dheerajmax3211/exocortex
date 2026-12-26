import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import { buildClientMeetingBriefs } from '@/lib/neuro-symbolic';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const pageSize = 1000;
    const allEntries: any[] = [];
    for (let offset = 0; offset < 5000; offset += pageSize) {
      const { data, error } = await supabase
        .from('entries')
        .select('id, raw_text, event_date, entered_at, source, status')
        .eq('user_id', user.id)
        .neq('status', 'archived')
        .order('entered_at', { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error || !data || data.length === 0) break;
      allEntries.push(...data);
      if (data.length < pageSize) break;
    }

    const [me, entitiesRes, factsRes] = await Promise.all([
      getOrCreateMeEntity(supabase, user.id).catch(() => null),
      supabase
        .from('entities')
        .select('id, name, type, summary, aliases, props')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .limit(2000),
      supabase
        .from('facts')
        .select('id, entity_id, key, value, valid_from, entry_id')
        .eq('user_id', user.id)
        .is('invalidated_at', null)
        .limit(4000),
    ]);

    const payload = buildClientMeetingBriefs({
      entries: allEntries.reverse(),
      entities: entitiesRes.data || [],
      facts: factsRes.data || [],
      userName: me?.name || 'Me',
    });

    return NextResponse.json(payload);
  } catch (err: any) {
    console.error('[api/brief GET] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to build pre-call briefs' },
      { status: 500 }
    );
  }
}
