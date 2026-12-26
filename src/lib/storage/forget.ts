import type { MemoryEdgeRecord, MemoryEntityRecord, MemoryEntryRecord, MemoryFactRecord } from '@/lib/neuro-symbolic/types';

interface Kept { entries: MemoryEntryRecord[]; entities: MemoryEntityRecord[]; edges: MemoryEdgeRecord[]; facts: MemoryFactRecord[] }

/** How many letters of a memory are kept as the description of someone in it. */
export const EXCERPT = 180;

/** Everything that was worked out from one memory and has to go, or change, when it goes. */
export function tracesOf(id: string, kept: Kept): { facts: string[]; entities: string[]; edges: string[]; rewrite: MemoryEntityRecord[] } {
  const gone = kept.entries.find((e) => e.id === id);
  const facts = kept.facts.filter((f) => f.entry_id === id && f.id).map((f) => f.id!);
  if (!gone) return { facts, entities: [], edges: [], rewrite: [] };

  const entities: string[] = [];
  const rewrite: MemoryEntityRecord[] = [];
  const excerpt = gone.raw_text.slice(0, EXCERPT);
  for (const e of kept.entities) {
    if (e.summary !== excerpt) continue;
    const other = kept.entries.find((o) => o.id !== id && o.raw_text.includes(e.name));
    if (!other && !e.props?.is_user && !e.props?.is_domain_hub && gone.raw_text.includes(e.name)) entities.push(e.id);
    else rewrite.push({ ...e, summary: other ? other.raw_text.slice(0, EXCERPT) : '' });
  }
  const out = new Set(entities);
  const edges = kept.edges.filter((e) => e.id && (out.has(e.src) || out.has(e.dst))).map((e) => e.id!);
  return { facts, entities, edges, rewrite };
}

/** Puts new words in place of old ones. If they cannot be kept, the old memory comes back. */
export async function swapWords(store: { forget(id: string): Promise<void>; upsertEntry(e: MemoryEntryRecord, o?: { recordSync?: boolean }): Promise<void> }, old: MemoryEntryRecord, write: () => Promise<unknown>): Promise<void> {
  await store.forget(old.id);
  try {
    await write();
  } catch (e) {
    await store.upsertEntry(old, { recordSync: true });
    throw e;
  }
}
