import type { SupabaseClient } from '@supabase/supabase-js';
import { getOrCreateMeEntity } from '@/lib/db';
import { isDomainHubName, isCategoryName } from '@/lib/graph-hierarchy';
import {
  buildCognitiveFingerprint,
  type CognitiveFingerprint,
  type SavedHeuristic,
} from '@/lib/cognitive-memory';

const CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes

export async function computeAndCacheFingerprint(
  supabase: SupabaseClient,
  userId: string,
  forceRefresh = false
): Promise<CognitiveFingerprint> {
  const me = await getOrCreateMeEntity(supabase, userId);
  const props = { ...((me.props || {}) as Record<string, any>) };

  const cached = props.cognitive_fingerprint as CognitiveFingerprint | undefined;
  if (
    !forceRefresh &&
    cached &&
    cached.updatedAt &&
    Date.now() - new Date(cached.updatedAt).getTime() < CACHE_TTL_MS
  ) {
    return cached;
  }

  const [{ data: entities }, { data: edges }, { data: entries }, { data: facts }] =
    await Promise.all([
      supabase
        .from('entities')
        .select('id, name, type, summary, props')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .limit(300),
      supabase
        .from('edges')
        .select('src, dst, relation')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .limit(600),
      supabase
        .from('entries')
        .select('id, raw_text, event_date, entered_at')
        .eq('user_id', userId)
        .order('entered_at', { ascending: false })
        .limit(80),
      supabase
        .from('facts')
        .select('entity_id, key, value')
        .eq('user_id', userId)
        .is('invalidated_at', null)
        .limit(150),
    ]);

  const savedHeuristics: SavedHeuristic[] = Array.isArray(props.heuristics)
    ? props.heuristics
    : [];
  const mindState = props.mind_state || {};
  const tensions = mindState.active_tensions || mindState.tensions || [];

  const fingerprint = buildCognitiveFingerprint({
    userName: me.name || 'You',
    meId: me.id,
    entities: (entities || []).map((e) => ({
      ...e,
      isDomainHub: Boolean(e.props?.is_domain_hub || isDomainHubName(e.name)),
      isCategory: Boolean(e.props?.is_category || isCategoryName(e.name)),
    })),
    edges: edges || [],
    entries: entries || [],
    facts: facts || [],
    savedHeuristics,
    tensions,
  });

  props.cognitive_fingerprint = fingerprint;
  await supabase
    .from('entities')
    .update({ props })
    .eq('id', me.id)
    .eq('user_id', userId);

  return fingerprint;
}
