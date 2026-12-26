import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import {
  extractAtomicClaims,
  findAssociativeResonance,
} from '@/lib/neuro-symbolic';

export async function POST(req: Request) {
  const t0 = Date.now();
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const text = String(body.text || '').trim();
    const limit = Math.max(1, Math.min(5, Number(body.limit || 3)));

    if (text.length < 12) {
      return NextResponse.json({ matches: [], latencyMs: Date.now() - t0 });
    }

    const [me, entriesRes] = await Promise.all([
      getOrCreateMeEntity(supabase, user.id).catch(() => null),
      supabase
        .from('entries')
        .select('id, raw_text, event_date, entered_at')
        .eq('user_id', user.id)
        .neq('status', 'archived')
        .order('entered_at', { ascending: false })
        .limit(250),
    ]);

    const entries = entriesRes.data || [];
    const { arcs } = extractAtomicClaims({
      entries,
      userName: me?.name || 'Me',
    });

    const matches = findAssociativeResonance({
      draftText: text,
      entries,
      arcs,
      limit,
    });

    return NextResponse.json({
      matches,
      latencyMs: Date.now() - t0,
    });
  } catch (err: any) {
    console.error('[api/resonate] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Resonance lookup failed' },
      { status: 500 }
    );
  }
}
