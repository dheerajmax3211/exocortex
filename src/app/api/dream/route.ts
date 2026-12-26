import { theirZone } from '@/lib/server/their-zone';
import { nowIn } from '@/lib/their-time';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { chatJSON } from '@/lib/llm';
import { z } from 'zod';
import * as db from '@/lib/db';
import { updateCognitiveClusters } from '@/lib/community-clustering';
import { analyzeEmotionalAffect } from '@/lib/cognitive-memory';
import { isDomainHubName, isCategoryName } from '@/lib/graph-hierarchy';

const dreamSchema = z.object({
  dream_title: z.string(),
  subconscious_insight: z
    .string()
    .describe(
      'A deep, candid 2-3 sentence reflection connecting disparate memories, written in 1st person'
    ),
  connected_entity_names: z.array(z.string()).default([]),
});

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 1. Fetch user's memory timeline
    const { data: entries } = await supabase
      .from('entries')
      .select('id, raw_text, event_date, entered_at')
      .eq('user_id', user.id)
      .eq('status', 'committed')
      .order('entered_at', { ascending: false })
      .limit(35);

    if (!entries || entries.length < 2) {
      return NextResponse.json({
        message: 'Need at least 2 recorded memories for the brain to dream and discover patterns.',
      });
    }

    // 2. Fetch key entities
    const { data: entities } = await supabase
      .from('entities')
      .select('id, name, type, summary')
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .limit(40);


    const systemPrompt = `You are the Subconscious Consolidation Engine of Virtual Brain — the user's mind replaying memories during deep REM sleep.
It is ${nowIn(await theirZone())} where they are.
Your mission is to discover ONE unexpected pattern, emotional rhythm, or hidden synchronicity connecting past and recent events.
Speak strictly in the FIRST PERSON ("I noticed...", "My mind tends to...", "Looking across my life...").
Be psychologically sharp, observant, candid, and warm.`;

    const userPrompt = `Replaying my life memories during dream sleep:

RECENT & PAST MEMORIES:
${JSON.stringify(
  entries.map((e) => ({ date: e.event_date || e.entered_at, text: e.raw_text.slice(0, 160) })),
  null,
  2
)}

ACTIVE ENTITIES IN MY GRAPH:
${JSON.stringify((entities || []).map((e) => `${e.name} (${e.type})`), null, 2)}

Find an unstated synchronicity, recurring habit, or emotional rhythm. Synthesize it into a dream reflection.`;

    let dreamResult: z.infer<typeof dreamSchema>;
    try {
      dreamResult = await chatJSON({
        system: systemPrompt,
        prompt: userPrompt,
        schema: dreamSchema,
        temperature: 0.7,
      });
    } catch {
      // Deterministic REM Recombination fallback (works keyless)
      const cleanEntities = (entities || []).filter(
        (e) => !isDomainHubName(e.name) && !isCategoryName(e.name) && e.name !== 'Me'
      );
      const latest = entries[0];
      const older = entries[entries.length - 1];
      const latestAff = analyzeEmotionalAffect(latest.raw_text);
      const olderAff = analyzeEmotionalAffect(older.raw_text);
      const picks = cleanEntities.slice(0, 3).map((e) => e.name);

      dreamResult = {
        dream_title: picks.length >= 2 ? `Echoes Between ${picks[0]} & ${picks[1]}` : 'Cross-Chapter Synchronicity',
        subconscious_insight: `Looking across my memories from ${older.event_date || older.entered_at.slice(0, 10)} to ${latest.event_date || latest.entered_at.slice(0, 10)}, my emotional signal shifted from ${olderAff.emotion} toward ${latestAff.emotion}. Anchors like ${picks.join(', ') || 'my core relationships and goals'} keep resurfacing as the real compass underneath day-to-day noise.`,
        connected_entity_names: picks,
      };
    }

    const dreamEntryText = `[Dream Consolidation] ${dreamResult.dream_title}: ${dreamResult.subconscious_insight}`;

    // 4. Persist dream reflection into me.props.last_dream (avoids polluting raw entries if source CHECK rejects 'dream')
    const me = await db.getOrCreateMeEntity(supabase, user.id);
    const nextProps = {
      ...(me.props || {}),
      last_dream: {
        title: dreamResult.dream_title,
        insight: dreamResult.subconscious_insight,
        connected_entities: dreamResult.connected_entity_names,
        createdAt: new Date().toISOString(),
      },
    };
    await supabase
      .from('entities')
      .update({ props: nextProps })
      .eq('id', me.id)
      .eq('user_id', user.id);

    let createdEntryId: string | null = null;
    try {
      const newEntry = await db.createEntry(supabase, {
        user_id: user.id,
        raw_text: dreamEntryText,
        source: 'typed',
        status: 'committed',
        event_date: new Date().toISOString().split('T')[0],
      });
      createdEntryId = newEntry.id;
      await db
        .linkEntryEntity(supabase, {
          entry_id: newEntry.id,
          entity_id: me.id,
        })
        .catch(() => {});
    } catch (entryErr) {
      console.warn('Dream entry insert skipped:', entryErr);
    }

    // 5. Update cognitive clusters
    updateCognitiveClusters(supabase, user.id).catch((e) =>
      console.warn('Cluster update err:', e)
    );

    return NextResponse.json({
      success: true,
      dream: {
        title: dreamResult.dream_title,
        insight: dreamResult.subconscious_insight,
        connected_entities: dreamResult.connected_entity_names,
        entry_id: createdEntryId,
      },
    });
  } catch (error: any) {
    console.error('Dream synthesis error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
