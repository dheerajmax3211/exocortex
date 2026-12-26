import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Paginates Supabase PostgREST queries in 1,000-row chunks so Supabase's default
 * server-side `max_rows = 1000` cap never silently truncates active user data.
 */
export async function fetchAllActiveEntries(
  supabase: SupabaseClient,
  userId: string,
  maxRows = 10000
): Promise<Array<{ id: string; raw_text: string; event_date: string | null; entered_at: string | null; source?: string | null; status?: string | null }>> {
  const pageSize = 1000;
  const rows: any[] = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await supabase
      .from('entries')
      .select('id, raw_text, event_date, entered_at, source, status')
      .eq('user_id', userId)
      .neq('status', 'archived')
      .order('entered_at', { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error || !data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows.reverse();
}

export async function fetchAllActiveEntities(
  supabase: SupabaseClient,
  userId: string,
  maxRows = 10000
): Promise<any[]> {
  const pageSize = 1000;
  const rows: any[] = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await supabase
      .from('entities')
      .select('id, name, type, summary, aliases, props, created_at, start_date, end_date')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error || !data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

export async function fetchAllActiveEdges(
  supabase: SupabaseClient,
  userId: string,
  maxRows = 15000
): Promise<any[]> {
  const pageSize = 1000;
  const rows: any[] = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await supabase
      .from('edges')
      .select('id, src, dst, relation, occurred_on, valid_from, props')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error || !data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

export async function fetchAllActiveFacts(
  supabase: SupabaseClient,
  userId: string,
  maxRows = 15000
): Promise<any[]> {
  const pageSize = 1000;
  const rows: any[] = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await supabase
      .from('facts')
      .select('id, entity_id, key, value, valid_from, entry_id')
      .eq('user_id', userId)
      .is('invalidated_at', null)
      .range(offset, offset + pageSize - 1);
    if (error || !data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}
