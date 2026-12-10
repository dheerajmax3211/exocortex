import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { chatJSON } from '@/lib/llm';
import { z } from 'zod';

const insightsSchema = z.object({
  insights: z.array(z.string().describe("A gentle, accurate insight based strictly on the provided SQL statistics"))
});

function buildDeterministicStatisticalInsights(params: {
  entityCounts: Record<string, number>;
  restaurants: string[];
  people: string[];
  ratedDishes: { dish?: string; rating?: number }[];
  totalEntries: number;
}): string[] {
  const { entityCounts, restaurants, people, ratedDishes, totalEntries } = params;
  const insights: string[] = [];

  const totalEntities = Object.values(entityCounts).reduce((sum, n) => sum + n, 0);
  const sortedTypes = Object.entries(entityCounts).sort((a, b) => b[1] - a[1]);

  if (sortedTypes.length > 0) {
    const topBreakdown = sortedTypes
      .slice(0, 3)
      .map(([type, count]) => `${count} ${type}${count === 1 ? '' : 's'}`)
      .join(', ');
    insights.push(
      `Your knowledge graph currently holds ${totalEntities} recorded nodes across ${sortedTypes.length} categories, led by ${topBreakdown}.`
    );
  }

  if (people.length > 0 || restaurants.length > 0) {
    const parts: string[] = [];
    if (people.length > 0) {
      parts.push(`key people including ${people.slice(0, 3).join(', ')}`);
    }
    if (restaurants.length > 0) {
      parts.push(`dining spots like ${restaurants.slice(0, 3).join(', ')}`);
    }
    insights.push(`Your memory network actively connects ${parts.join(' alongside ')}.`);
  }

  const validRated = ratedDishes.filter(d => d.dish && typeof d.rating === 'number');
  if (validRated.length > 0) {
    const topDish = [...validRated].sort((a, b) => (b.rating || 0) - (a.rating || 0))[0];
    insights.push(
      `Among your ${validRated.length} rated culinary experiences, ${topDish.dish} stands out at ${topDish.rating}/10.`
    );
  } else {
    insights.push(
      `You have ${totalEntries} recent journal memor${totalEntries === 1 ? 'y' : 'ies'} anchoring your timeline.`
    );
  }

  return insights.slice(0, 3);
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { getOrCreateMeEntity } = await import('@/lib/db');
    const me = await getOrCreateMeEntity(supabase, user.id);

    // 1. Compute real statistical aggregates from Postgres
    const [countsRes, topRestaurantsRes, topPeopleRes, ratedDishesRes, recentMonthsRes] = await Promise.all([
      supabase.from('entities').select('type', { count: 'exact' }).eq('user_id', user.id).is('deleted_at', null),
      supabase.from('entities').select('name').eq('user_id', user.id).eq('type', 'restaurant').is('deleted_at', null).limit(10),
      supabase.from('entities').select('name').eq('user_id', user.id).eq('type', 'person').neq('id', me.id).is('deleted_at', null).limit(10),
      supabase.from('edges').select('props, dst:entities!edges_dst_fkey(name)').eq('user_id', user.id).eq('relation', 'tried').not('props->>rating_10', 'is', null).limit(10),
      supabase.from('entries').select('event_date, entered_at').eq('user_id', user.id).order('entered_at', { ascending: false }).limit(50)
    ]);

    const entityCounts: Record<string, number> = {};
    for (const row of countsRes.data || []) {
      entityCounts[row.type] = (entityCounts[row.type] || 0) + 1;
    }

    const restaurants = (topRestaurantsRes.data || []).map(r => r.name);
    const people = (topPeopleRes.data || []).map(p => p.name);
    const ratedDishes = (ratedDishesRes.data || []).map((d: any) => ({
      dish: d.dst?.name,
      rating: d.props?.rating_10
    }));
    const totalEntries = recentMonthsRes.data?.length || 0;

    if (Object.keys(entityCounts).length === 0) {
      return NextResponse.json({
        insights: [
          'Your brain is waiting for its first memories. Record what you did today to unlock personalized patterns!'
        ],
        rawStats: {
          entityCounts,
          totalEntries: 0
        }
      });
    }

    // 2. Have the LLM phrase gentle insights strictly using the computed statistics (with deterministic fallback)
    const prompt = `Real Memory Database Statistics:
- Entity Counts by Category: ${JSON.stringify(entityCounts)}
- Known Restaurants: ${JSON.stringify(restaurants)}
- Frequent Companions / People: ${JSON.stringify(people)}
- Sample Rated Dishes: ${JSON.stringify(ratedDishes)}
- Total Recent Memory Entries: ${totalEntries}

Rules:
- Formulate 3 gentle, warm observations or insights strictly derived from these real numbers.
- NEVER invent numbers, dates, or names not present in the data.`;

    let insights: string[];
    try {
      const result = await chatJSON({
        system: 'You are a warm, reflective memory biographer phrasing statistical patterns into gentle insights.',
        prompt,
        schema: insightsSchema
      });
      insights = result.insights?.length
        ? result.insights
        : buildDeterministicStatisticalInsights({ entityCounts, restaurants, people, ratedDishes, totalEntries });
    } catch (llmErr: any) {
      console.warn('[insights] LLM unavailable, returning deterministic statistical insights:', llmErr?.message || llmErr);
      insights = buildDeterministicStatisticalInsights({
        entityCounts,
        restaurants,
        people,
        ratedDishes,
        totalEntries
      });
    }

    return NextResponse.json({
      insights,
      rawStats: {
        entityCounts,
        totalEntries
      }
    });
  } catch (error: any) {
    console.error('Insights error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
