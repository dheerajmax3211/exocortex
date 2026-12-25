import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isCronRequest } from '@/lib/server/cron-auth';
import { getMetricsSummary } from '@/lib/server/metrics';

export async function GET(request: Request) {
  const supabase = await createClient();
  if (!isCronRequest(request)) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  // Get counts
  const { count: entityCount } = await supabase.from('entities').select('*', { count: 'exact', head: true });
  const { count: edgeCount } = await supabase.from('edges').select('*', { count: 'exact', head: true });
  const { count: factCount } = await supabase.from('facts').select('*', { count: 'exact', head: true });
  const { count: entryCount } = await supabase.from('entries').select('*', { count: 'exact', head: true });

  const { data: lastEntry } = await supabase
    .from('entries')
    .select('entered_at')
    .order('entered_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const metrics = getMetricsSummary();

  return NextResponse.json({
    metrics,
    graph: {
      entity_count: entityCount || 0,
      edge_count: edgeCount || 0,
      fact_count: factCount || 0,
      entry_count: entryCount || 0,
    },
    system: {
      uptime: process.uptime(),
      last_extraction: lastEntry?.entered_at || null,
      migrations_applied: ['001', '002', '003'] // Hardcoded for now based on instructions
    }
  });
}
