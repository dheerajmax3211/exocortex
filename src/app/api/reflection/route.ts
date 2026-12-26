import { theirZone } from '@/lib/server/their-zone';
import { nowIn } from '@/lib/their-time';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { chatJSON } from '@/lib/llm';
import { analyzeEmotionalAffect } from '@/lib/cognitive-memory';
import { isDomainHubName, isCategoryName } from '@/lib/graph-hierarchy';
import { z } from 'zod';

const reflectionSchema = z.object({
  title: z.string(),
  reflection: z.string(),
  highlights: z.array(z.string()),
  themes: z.array(z.string()),
});

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 1. Fetch entries from the past 7 days (or latest 10 if sparse)
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];

    let { data: entries } = await supabase
      .from('entries')
      .select('raw_text, event_date, source, entered_at')
      .eq('user_id', user.id)
      .gte('entered_at', sevenDaysAgo)
      .order('entered_at', { ascending: false });

    if (!entries || entries.length === 0) {
      const { data: latest } = await supabase
        .from('entries')
        .select('raw_text, event_date, source, entered_at')
        .eq('user_id', user.id)
        .order('entered_at', { ascending: false })
        .limit(10);
      entries = latest || [];
    }

    if (entries.length === 0) {
      return NextResponse.json({
        title: 'No Memories Recorded Yet',
        reflection:
          'You have not recorded any memories yet. Start typing your daily experiences, meals, and thoughts to generate your weekly reflection!',
        highlights: [],
        themes: [],
      });
    }

    // 2. Fetch recent entities created
    const { data: recentEntities } = await supabase
      .from('entities')
      .select('name, type, summary')
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(15);

    const prompt = `It is ${nowIn(await theirZone())} where they are.
Recent Memory Entries:
${entries.map((e) => `- [${e.event_date || e.entered_at.split('T')[0]}] ${e.raw_text}`).join('\n')}

Recent Entities Added:
${(recentEntities || []).map((e) => `- ${e.name} (${e.type})`).join('\n')}

Generate a warm, perceptive, second-person weekly digest reflecting on what happened, patterns noticed, people met, and experiences recorded.`;

    try {
      const result = await chatJSON({
        system: 'You are a thoughtful personal memory biographer crafting weekly reflections.',
        prompt,
        schema: reflectionSchema,
        temperature: 0.7,
      });
      return NextResponse.json(result);
    } catch {
      // Deterministic grounded reflection fallback (works keyless)
      const combined = entries.map((e) => e.raw_text || '').join(' ');
      const affect = analyzeEmotionalAffect(combined);
      const cleanEntities = (recentEntities || []).filter(
        (e) => !isDomainHubName(e.name) && !isCategoryName(e.name)
      );
      const themes = Array.from(
        new Set(cleanEntities.map((e) => e.type).filter(Boolean))
      ).slice(0, 4);
      const highlights = entries.slice(0, 3).map((e) => {
        const d = e.event_date || e.entered_at?.slice(0, 10) || 'Recent';
        const snippet = (e.raw_text || '').trim().slice(0, 120);
        return `[${d}] ${snippet}${(e.raw_text || '').length > 120 ? '…' : ''}`;
      });
      const anchorNames = cleanEntities.slice(0, 4).map((e) => e.name);

      return NextResponse.json({
        title: `Memory Digest (${entries.length} Recent ${entries.length === 1 ? 'Entry' : 'Entries'})`,
        reflection: `Across your latest ${entries.length} recorded memories, your emotional tone leaned ${affect.emotion}${anchorNames.length > 0 ? `, centering around ${anchorNames.join(', ')}` : ''}. Keep logging short daily snapshots so your long-term trajectories stay vivid.`,
        highlights,
        themes: themes.length > 0 ? themes : ['personal memory'],
      });
    }
  } catch (error: any) {
    console.error('Reflection error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
