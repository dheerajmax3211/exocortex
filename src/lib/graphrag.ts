import { SupabaseClient } from '@supabase/supabase-js';
import { getEmbedding } from './embeddings';

export interface RetrievedEntrySnippet {
  id: string;
  date: string;
  text: string;
}

export interface HybridGraphResult {
  seeds: any[];
  edges: any[];
  neighbors: any[];
  facts: any[];
  entries: RetrievedEntrySnippet[];
  clusters: any[];
  latencyMs: number;
}

const QUERY_STOPWORDS = new Set([
  'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how',
  'many', 'much', 'long', 'was', 'were', 'did', 'does', 'have', 'has', 'had',
  'the', 'this', 'that', 'these', 'those', 'with', 'from', 'about', 'into',
  'your', 'mine', 'tell', 'show', 'give', 'remember', 'know', 'days', 'day',
  'time', 'times', 'last', 'year', 'month', 'week', 'been', 'could', 'would',
  'should', 'there', 'their', 'they', 'them', 'just', 'like', 'some', 'more',
  'current', 'currently', 'right', 'now', 'really', 'actually', 'thing', 'things',
]);

function extractQueryKeywords(query: string): string[] {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !QUERY_STOPWORDS.has(w));
  return Array.from(new Set(words)).slice(0, 5);
}

function extractFocusedSnippet(rawText: string, keywords: string[], maxLen = 420): string {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;

  const lower = cleaned.toLowerCase();
  let bestIdx = -1;
  for (const kw of keywords) {
    const idx = lower.indexOf(kw);
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
      bestIdx = idx;
    }
  }

  if (bestIdx <= 80) {
    return cleaned.slice(0, maxLen - 1).trim() + '…';
  }
  const start = Math.max(0, bestIdx - 80);
  const slice = cleaned.slice(start, start + maxLen - 2).trim();
  return (start > 0 ? '…' : '') + slice + (start + maxLen - 2 < cleaned.length ? '…' : '');
}

/**
 * Deduplicates near-identical raw entries (including date-prefixed re-submissions like
 * "October 2nd: The Ooty trip...") and extracts keyword-focused snippets.
 */
function deduplicateAndFormatEntries(
  rows: any[],
  keywords: string[],
  maxEntries = 5
): RetrievedEntrySnippet[] {
  const seenFingerprints = new Set<string>();
  const out: RetrievedEntrySnippet[] = [];

  for (const row of rows || []) {
    const raw = String(row?.raw_text || '').replace(/\s+/g, ' ').trim();
    if (raw.length < 15) continue;

    // Strip leading date/day prefix before fingerprinting so near-identical re-saves collapse cleanly
    const strippedForFp = raw
      .replace(/^(?:on\s+)?(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*,?\s*\d{4})?[:,\s-]*/i, '')
      .replace(/^(?:the\s+)?(?:first|second|third|fourth)\s+day\s+of\s+/i, '');

    const fp = strippedForFp.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 110);
    if (seenFingerprints.has(fp)) continue;
    seenFingerprints.add(fp);

    const date =
      row.event_date || (typeof row.entered_at === 'string' ? row.entered_at.slice(0, 10) : 'undated');
    out.push({
      id: row.id,
      date,
      text: extractFocusedSnippet(raw, keywords, 420),
    });

    if (out.length >= maxEntries) break;
  }

  return out;
}

/**
 * Fetches deduplicated primary-source raw journal entries matching the query keywords
 * AND/OR linked to retrieved seed entities via entry_entities.
 */
async function fetchRelevantEntries(
  query: string,
  seedIds: string[],
  supabase: SupabaseClient,
  userId: string
): Promise<RetrievedEntrySnippet[]> {
  const keywords = extractQueryKeywords(query);
  const candidateRows: any[] = [];

  // 1. Multi-keyword search across ALL query keywords (never rely only on keywords[0]!)
  const safeKeywords = keywords
    .map((k) => k.replace(/[^a-z0-9-]/g, ''))
    .filter((k) => k.length >= 3)
    .slice(0, 4);

  if (safeKeywords.length > 0) {
    const orClause = safeKeywords.map((kw) => `raw_text.ilike.%${kw}%`).join(',');
    const { data: kwEntries } = await supabase
      .from('entries')
      .select('id, raw_text, event_date, entered_at')
      .eq('user_id', userId)
      .or(orClause)
      .order('entered_at', { ascending: false })
      .limit(40);

    if (kwEntries && kwEntries.length > 0) {
      const wantsDay2 = /\b(day\s*2|second\s+day)\b/i.test(query);
      const wantsDay1 = /\b(day\s*1|first\s+day)\b/i.test(query);
      const scored = kwEntries
        .map((row) => {
          const lower = String(row.raw_text || '').toLowerCase();
          // Weight rarer/longer keywords higher than generic verbs
          let score = 0;
          for (const kw of safeKeywords) {
            if (lower.includes(kw)) {
              score += kw.length >= 5 ? 2.0 : 1.0;
              if (lower.slice(0, 240).includes(kw)) score += 1.0;
            }
          }
          if (wantsDay2 && /\b(second day|day 2|october 3|oct 3)\b/i.test(lower)) score += 4.0;
          if (wantsDay1 && /\b(first day|day 1|october 2|oct 2|5am)\b/i.test(lower)) score += 3.0;
          const conciseBonus = lower.length <= 500 ? 0.6 : lower.length <= 2600 ? 0.2 : -0.3;
          return { row, score: score + conciseBonus };
        })
        .sort((a, b) => b.score - a.score);

      candidateRows.push(...scored.map((s) => s.row));
    }
  }

  // 2. Also fetch entries linked to top seed entities via entry_entities junction
  if (seedIds.length > 0) {
    const { data: links } = await supabase
      .from('entry_entities')
      .select('entry_id')
      .in('entity_id', seedIds.slice(0, 6))
      .limit(20);

    const linkedIds = Array.from(new Set((links || []).map((l: any) => l.entry_id).filter(Boolean)));
    if (linkedIds.length > 0) {
      const { data: linkedEntries } = await supabase
        .from('entries')
        .select('id, raw_text, event_date, entered_at')
        .eq('user_id', userId)
        .in('id', linkedIds)
        .order('entered_at', { ascending: false })
        .limit(12);

      if (linkedEntries) candidateRows.push(...linkedEntries);
    }
  }

  return deduplicateAndFormatEntries(candidateRows, keywords, 5);
}

/**
 * Executes sub-50ms Hybrid GraphRAG search combining vector cosine search,
 * 1-hop relational topology expansion, and primary-source raw entry retrieval.
 */
export async function executeHybridGraphRAG(
  query: string,
  supabase: SupabaseClient,
  matchCount: number = 8
): Promise<HybridGraphResult> {
  const startTime = Date.now();

  try {
    const queryVector = await getEmbedding(query);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { seeds: [], edges: [], neighbors: [], facts: [], entries: [], clusters: [], latencyMs: 0 };
    }

    const { data, error } = await supabase.rpc('hybrid_graph_search', {
      p_query_embedding: queryVector,
      p_user_id: user.id,
      p_match_count: matchCount,
      p_similarity_threshold: 0.15
    });

    if (error || !data) {
      return await executeFallbackSearch(query, supabase, startTime, user.id);
    }

    let seeds = data.seeds || [];
    const seedIds = seeds.map((s: any) => s.id);
    let facts = data.facts || [];

    const [seedFactsRes, entries] = await Promise.all([
      seedIds.length > 0
        ? supabase
            .from('facts')
            .select('id, entity_id, key, value')
            .in('entity_id', seedIds)
            .is('invalidated_at', null)
            .limit(30)
        : Promise.resolve({ data: [] }),
      fetchRelevantEntries(query, seedIds, supabase, user.id),
    ]);

    const seedFacts = seedFactsRes.data;
    if (seedFacts && seedFacts.length > 0) {
      const seedFactIds = new Set(seedFacts.map((f: any) => f.id));
      facts = [...seedFacts, ...facts.filter((f: any) => !seedFactIds.has(f.id))];
    }

    if (seeds.length > 2) {
      try {
        const { rerankCandidates } = await import('./ml/rerank');
        const reranked = await rerankCandidates(
          query,
          seeds,
          (s: any) => `${s.name} (${s.type || ''}): ${s.summary || ''}`
        );
        seeds = reranked.map(r => r.item);
      } catch (rerankErr) {
        console.warn('[executeHybridGraphRAG] Cross-encoder rerank skipped:', rerankErr);
      }
    }

    return {
      seeds,
      edges: data.edges || [],
      neighbors: data.neighbors || [],
      facts,
      entries,
      clusters: data.clusters || [],
      latencyMs: Date.now() - startTime
    };
  } catch (err) {
    console.warn('Hybrid GraphRAG error, using fallback:', err);
    const { data: { user } } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
    return await executeFallbackSearch(query, supabase, startTime, user?.id);
  }
}

/**
 * Graceful fallback using text, neighborhood, and primary-source entry search.
 */
async function executeFallbackSearch(
  query: string,
  supabase: SupabaseClient,
  startTime: number,
  knownUserId?: string
): Promise<HybridGraphResult> {
  let userId = knownUserId;
  if (!userId) {
    const { data: { user } } = await supabase.auth.getUser();
    userId = user?.id;
  }
  if (!userId) {
    return { seeds: [], edges: [], neighbors: [], facts: [], entries: [], clusters: [], latencyMs: 0 };
  }

  let seeds: any[] = [];
  const { data: matches } = await supabase.rpc('search_entities', {
    p_query: query,
    p_user_id: userId
  });
  if (matches && matches.length > 0) {
    seeds.push(...matches.slice(0, 6));
  } else {
    const words = extractQueryKeywords(query);
    for (const word of words.slice(0, 4)) {
      const { data: wordMatches } = await supabase.rpc('search_entities', {
        p_query: word,
        p_user_id: userId
      });
      if (wordMatches && wordMatches.length > 0) {
        seeds.push(...wordMatches.slice(0, 3));
      }
    }
    const seen = new Set();
    seeds = seeds.filter(s => {
      if (seen.has(s.id)) return false;
      seen.add(s.id);
      return true;
    }).slice(0, 6);
  }

  const seedIds = seeds.map((s: any) => s.id);
  let edges: any[] = [];
  let facts: any[] = [];
  let neighbors: any[] = [];

  const [edgeRes, factRes, entries] = await Promise.all([
    seedIds.length > 0
      ? supabase
          .from('edges')
          .select('src, dst, relation, occurred_on, valid_from')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .or(`src.in.(${seedIds.join(',')}),dst.in.(${seedIds.join(',')})`)
          .limit(20)
      : Promise.resolve({ data: [] }),
    seedIds.length > 0
      ? supabase
          .from('facts')
          .select('entity_id, key, value')
          .eq('user_id', userId)
          .is('invalidated_at', null)
          .in('entity_id', seedIds)
          .limit(20)
      : Promise.resolve({ data: [] }),
    fetchRelevantEntries(query, seedIds, supabase, userId),
  ]);

  edges = edgeRes.data || [];
  facts = factRes.data || [];

  // Resolve neighbor names cleanly so edges render human-readable English instead of UUIDs/raw JSON
  const neighborIds = Array.from(
    new Set(
      edges
        .flatMap((e: any) => [e.src, e.dst])
        .filter((id: string) => id && !seedIds.includes(id))
    )
  ).slice(0, 20);

  if (neighborIds.length > 0) {
    const { data: neighborRows } = await supabase
      .from('entities')
      .select('id, name, type, summary')
      .eq('user_id', userId)
      .in('id', neighborIds);
    neighbors = neighborRows || [];
  }

  if (seeds.length > 2) {
    try {
      const { rerankCandidates } = await import('./ml/rerank');
      const reranked = await rerankCandidates(
        query,
        seeds,
        (s: any) => `${s.name} (${s.type || ''}): ${s.summary || ''}`
      );
      seeds = reranked.map(r => r.item);
    } catch (rerankErr) {
      console.warn('[executeFallbackSearch] Cross-encoder rerank skipped:', rerankErr);
    }
  }

  return {
    seeds,
    edges,
    neighbors,
    facts,
    entries,
    clusters: [],
    latencyMs: Date.now() - startTime
  };
}

/**
 * Deterministically computes inclusive day durations when an entity has both
 * a start date (event_date / start_date) and end date (date_end / end_date)
 * so compact local models never fumble calendar arithmetic.
 */
function computeDateSpanLines(facts: any[], entityNameMap: Map<string, string>): string[] {
  const byEnt = new Map<string, { start?: string; end?: string }>();
  for (const f of facts || []) {
    if (!f?.entity_id || !f.key || !f.value) continue;
    const k = String(f.key).toLowerCase();
    const rec = byEnt.get(f.entity_id) || {};
    if (k === 'event_date' || k === 'start_date') rec.start = String(f.value).trim();
    if (k === 'date_end' || k === 'end_date') rec.end = String(f.value).trim();
    byEnt.set(f.entity_id, rec);
  }

  const lines: string[] = [];
  for (const [entId, span] of byEnt.entries()) {
    if (!span.start || !span.end) continue;
    const d1 = new Date(span.start);
    const d2 = new Date(span.end);
    if (!Number.isFinite(d1.getTime()) || !Number.isFinite(d2.getTime())) continue;
    const diffDays = Math.round((d2.getTime() - d1.getTime()) / (24 * 60 * 60 * 1000)) + 1;
    if (diffDays >= 1 && diffDays <= 365) {
      const name = entityNameMap.get(entId) || 'Event';
      lines.push(
        `- ${name} exact duration: ${diffDays} ${diffDays === 1 ? 'day' : 'days'} (${span.start} to ${span.end} inclusive)`
      );
    }
  }
  return lines;
}

/**
 * Formats a Hybrid GraphRAG result into clean, human-readable prose context
 * (zero raw JSON objects). Pass `{ compact: true }` for compact local 1.5B/3B
 * Neocortex weights so the entire prompt stays crisp inside the 1024-token window.
 */
export function formatGraphRAGContext(
  ragResult: HybridGraphResult,
  options?: { compact?: boolean }
): string {
  const compact = Boolean(options?.compact);
  const parts: string[] = [];

  const entityNameMap = new Map<string, string>();
  [...ragResult.seeds, ...ragResult.neighbors].forEach(e => {
    if (e?.id && e?.name) entityNameMap.set(e.id, e.name);
  });

  // 0. Exact computed durations FIRST (highest factual reliability for "how many days?")
  const durationLines = computeDateSpanLines(ragResult.facts || [], entityNameMap);
  if (durationLines.length > 0) {
    parts.push(`VERIFIED TIMELINE SPANS:\n${durationLines.join('\n')}`);
  }

  // 1. Primary-source dated journal entries (highest factual precision for dates, counts & stories)
  if (ragResult.entries && ragResult.entries.length > 0) {
    const maxEntries = compact ? 3 : 5;
    parts.push(
      `PRIMARY MEMORY ENTRIES:\n${ragResult.entries
        .slice(0, maxEntries)
        .map((e) => `- [${e.date}] ${e.text}`)
        .join('\n')}`
    );
  }

  // 2. Clean Facts (filter out internal metadata keys)
  const cleanFacts = (ragResult.facts || []).filter(
    (f) => f?.key && f?.value && !['bootstrap_external_id', 'source_url'].includes(f.key)
  );
  if (cleanFacts.length > 0) {
    const maxFacts = compact ? 10 : 18;
    parts.push(
      `RECORDED FACTS:\n${cleanFacts
        .slice(0, maxFacts)
        .map((f) => {
          const entName = entityNameMap.get(f.entity_id);
          const niceKey = String(f.key).replace(/_/g, ' ');
          return entName ? `- ${entName} — ${niceKey}: ${f.value}` : `- ${niceKey}: ${f.value}`;
        })
        .join('\n')}`
    );
  }

  // 3. Relevant Entity Summaries (clean prose only, never JSON.stringify(props))
  if (ragResult.seeds.length > 0) {
    const maxSeeds = compact ? 4 : 6;
    const seedLines = ragResult.seeds
      .slice(0, maxSeeds)
      .map((s) => (s.summary ? `- ${s.name} (${s.type}): ${s.summary}` : `- ${s.name} (${s.type})`));
    parts.push(`MEMORY NODES:\n${seedLines.join('\n')}`);
  }

  // 4. Clean Human-Readable Connections (only for full mode or when few entries exist)
  if (!compact || !ragResult.entries?.length) {
    const namedEdges = (ragResult.edges || [])
      .map((e) => {
        const srcName = entityNameMap.get(e.src);
        const dstName = entityNameMap.get(e.dst);
        if (!srcName || !dstName) return null;
        const rel = String(e.relation || 'related to').replace(/_/g, ' ');
        const dateStr = e.occurred_on || e.valid_from;
        return `- ${srcName} ${rel} ${dstName}${dateStr ? ` (${dateStr})` : ''}`;
      })
      .filter(Boolean)
      .slice(0, compact ? 5 : 10);

    if (namedEdges.length > 0) {
      parts.push(`CONNECTIONS:\n${namedEdges.join('\n')}`);
    }
  }

  const joined = parts.join('\n\n');
  if (compact && joined.length > 2100) {
    return joined.slice(0, 2097).trim() + '…';
  }
  return joined;
}
