import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LONGEST = 50_000;
const say = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Changing and removing one memory in an account. Every step is limited to the signed-in person's own rows. */
export function withDb(db: SupabaseClient) {
  const owner = async (id: string): Promise<{ user: string } | { refused: NextResponse }> => {
    const { data: { user } } = await db.auth.getUser();
    if (!user) return { refused: say('Unauthorized', 401) };
    return ID.test(id) ? { user: user.id } : { refused: say('That is not a memory.', 400) };
  };
  /** Facts and links worked out from the old words would otherwise still be believed. */
  const forgetWorkings = async (id: string, user: string) => {
    for (const table of ['facts', 'edges']) {
      const { error } = await db.from(table).delete().eq('entry_id', id).eq('user_id', user);
      if (error) throw error;
    }
  };

  /** The people and places first met in this memory, unless another memory or link still needs them. */
  const metOnlyHere = async (id: string, user: string): Promise<string[]> => {
    const read = async (q: PromiseLike<{ data: unknown; error: unknown }>) => {
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Array<Record<string, string>>;
    };
    const met = (await read(db.from('entities').select('id').eq('created_from_entry', id).eq('user_id', user))).map((e) => e.id);
    if (!met.length) return [];
    const [mentions, facts, from, to] = await Promise.all([
      read(db.from('entry_entities').select('entity_id').in('entity_id', met).neq('entry_id', id)),
      read(db.from('facts').select('entity_id').in('entity_id', met).eq('user_id', user)),
      read(db.from('edges').select('src').in('src', met).eq('user_id', user)),
      read(db.from('edges').select('dst').in('dst', met).eq('user_id', user)),
    ]);
    const needed = new Set([...mentions.map((m) => m.entity_id), ...facts.map((f) => f.entity_id), ...from.map((e) => e.src), ...to.map((e) => e.dst)]);
    return met.filter((e) => !needed.has(e));
  };
  const removeRows = async (table: string, ids: string[], user: string) => {
    if (!ids.length) return;
    const { error } = await db.from(table).delete().in('id', ids).eq('user_id', user);
    if (error) throw error;
  };

  return {
    /** Something the person removed on a device that is now being sent to their account. */
    async removeSynced(table: 'entries' | 'entities' | 'edges' | 'facts', id: string, user: string): Promise<void> {
      if (table !== 'entries') return removeRows(table, [id], user);
      await forgetWorkings(id, user);
      const met = await metOnlyHere(id, user);
      await removeRows('entries', [id], user);
      await removeRows('entities', met, user);
    },

    async remove(id: string): Promise<NextResponse> {
      const who = await owner(id);
      if ('refused' in who) return who.refused;
      await forgetWorkings(id, who.user);
      const met = await metOnlyHere(id, who.user);
      const { data, error } = await db.from('entries').delete().eq('id', id).eq('user_id', who.user).select('id');
      if (error) throw error;
      await removeRows('entities', met, who.user);
      return data?.length ? NextResponse.json({ removed: id }) : say('That memory is not here any more.', 404);
    },

    async change(id: string, words: unknown): Promise<NextResponse> {
      const who = await owner(id);
      if ('refused' in who) return who.refused;
      const text = typeof words === 'string' ? words.trim() : '';
      if (!text) return say('Write something first, or remove the memory.', 400);
      if (text.length > LONGEST) return say('That is too long for one memory.', 400);
      const { data, error } = await db.from('entries').update({ raw_text: text }).eq('id', id).eq('user_id', who.user).select('id');
      if (error) throw error;
      if (!data?.length) return say('That memory is not here any more.', 404);
      await forgetWorkings(id, who.user);
      return NextResponse.json({ changed: id });
    },
  };
}
