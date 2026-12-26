import { theirZone } from '@/lib/server/their-zone';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  analyzeEmotionalAffect,
  type EmotionTag,
  type MemoryPerspective,
} from '@/lib/cognitive-memory';

const VALID_MOODS = new Set<EmotionTag>([
  'joy',
  'pride',
  'awe',
  'calm',
  'stress',
  'grief',
  'longing',
  'neutral',
]);

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const url = new URL(req.url);
  const recordRecall = url.searchParams.get('recall') === '1';

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: entity, error } = await supabase
      .from('entities')
      .select('id, name, type, summary, props, created_at')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    if (error || !entity) {
      return NextResponse.json({ error: 'Entity not found' }, { status: 404 });
    }

    const currentProps = { ...((entity.props || {}) as Record<string, any>) };
    let recallCount = Math.max(0, Number(currentProps.recall_count || 0) || 0);
    let lastRecalledAt: string | null =
      typeof currentProps.last_recalled_at === 'string' ? currentProps.last_recalled_at : null;

    // Recall Long-Term Potentiation (LTP): revisiting a memory strengthens its synapse
    if (recordRecall) {
      recallCount += 1;
      lastRecalledAt = new Date().toISOString();
      currentProps.recall_count = recallCount;
      currentProps.last_recalled_at = lastRecalledAt;

      await supabase
        .from('entities')
        .update({ props: currentProps })
        .eq('id', id)
        .eq('user_id', user.id);
    }

    let factLine: string | null = null;

    // 1. Check for specific high-signal edges
    if (entity.type === 'restaurant') {
      const { data: dishEdges } = await supabase
        .from('edges')
        .select('relation, props, dst:entities!edges_dst_fkey(name)')
        .eq('src', id)
        .in('relation', ['served', 'tries', 'tried'])
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .limit(5);

      if (dishEdges && dishEdges.length > 0) {
        const rated = dishEdges.find((e: any) => e.props?.rating_10);
        if (rated) {
          const dishName = (rated.dst as any)?.name || 'Dish';
          factLine = `Top dish: ${dishName} (${rated.props.rating_10}/10)`;
        } else if (dishEdges[0].dst) {
          factLine = `Known for: ${(dishEdges[0].dst as any)?.name}`;
        }
      }
    } else if (entity.type === 'person') {
      const isUser = currentProps.is_user || entity.name === 'Me';
      if (isUser) {
        if (currentProps.birth_date) {
          factLine = `Born on ${currentProps.birth_date}`;
        } else if (entity.summary) {
          factLine = entity.summary;
        } else {
          factLine = 'Digital Twin (You)';
        }
      } else {
        const { data: relations } = await supabase
          .from('edges')
          .select('relation, props, occurred_on, dst:entities!edges_dst_fkey(name)')
          .or(`src.eq.${id},dst.eq.${id}`)
          .eq('user_id', user.id)
          .is('deleted_at', null)
          .limit(3);

        if (relations && relations.length > 0) {
          const rel = relations[0];
          if (rel.relation === 'taught' && rel.props?.subject) {
            factLine = `Taught ${rel.props.subject}`;
          } else if (rel.relation === 'classmate_of') {
            factLine = `Classmate in ${(rel.dst as any)?.name || 'school'}`;
          } else if (rel.occurred_on) {
            factLine = `Last seen on ${rel.occurred_on}`;
          } else {
            factLine = `Connected via: ${rel.relation.replace(/_/g, ' ')}`;
          }
        }
      }
    } else if (entity.type === 'movie' || entity.type === 'book') {
      if (currentProps.rating_10) {
        factLine = `Rating: ${currentProps.rating_10}/10`;
      }
    }

    // 2. Fallback to facts table
    if (!factLine) {
      const { data: facts } = await supabase
        .from('facts')
        .select('key, value')
        .eq('entity_id', id)
        .eq('user_id', user.id)
        .limit(1);

      if (facts && facts.length > 0) {
        factLine = `${facts[0].key}: ${facts[0].value}`;
      }
    }

    // 3. Fallback to entity summary or creation date
    if (!factLine && entity.summary) {
      factLine = entity.summary;
    }

    if (!factLine) {
      factLine = `Added to brain on ${new Date(entity.created_at).toLocaleDateString('en-GB', {
        timeZone: await theirZone(),
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}`;
    }

    const affect =
      currentProps.affect && typeof currentProps.affect.arousal === 'number'
        ? currentProps.affect
        : analyzeEmotionalAffect(`${entity.name || ''} ${entity.summary || ''} ${factLine || ''}`);

    const perspectives: MemoryPerspective[] = Array.isArray(currentProps.perspectives)
      ? currentProps.perspectives
      : [];

    return NextResponse.json({
      entity: { ...entity, props: currentProps },
      factLine,
      recallCount,
      lastRecalledAt,
      affect,
      perspectives,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const action = body?.action;

    const { data: entity, error } = await supabase
      .from('entities')
      .select('id, name, summary, props')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    if (error || !entity) {
      return NextResponse.json({ error: 'Entity not found' }, { status: 404 });
    }

    const props = { ...((entity.props || {}) as Record<string, any>) };
    const nowIso = new Date().toISOString();

    if (action === 'recall') {
      const nextCount = Math.max(0, Number(props.recall_count || 0) || 0) + 1;
      props.recall_count = nextCount;
      props.last_recalled_at = nowIso;

      const { error: updateErr } = await supabase
        .from('entities')
        .update({ props })
        .eq('id', id)
        .eq('user_id', user.id);

      if (updateErr) throw updateErr;

      return NextResponse.json({
        ok: true,
        recallCount: nextCount,
        lastRecalledAt: nowIso,
      });
    }

    if (action === 'reconsolidate') {
      const text = String(body?.text || '').trim();
      if (text.length < 3) {
        return NextResponse.json({ error: 'Reflection text is required' }, { status: 400 });
      }

      const detectedAffect = analyzeEmotionalAffect(text);
      const requestedMood = String(body?.mood || '').toLowerCase() as EmotionTag;
      const mood: EmotionTag = VALID_MOODS.has(requestedMood)
        ? requestedMood
        : detectedAffect.emotion;

      const perspective: MemoryPerspective = {
        id: crypto.randomUUID(),
        text: text.slice(0, 600),
        mood,
        createdAt: nowIso,
      };

      const existingPerspectives: MemoryPerspective[] = Array.isArray(props.perspectives)
        ? props.perspectives
        : [];
      const nextPerspectives = [perspective, ...existingPerspectives].slice(0, 25);

      const nextCount = Math.max(0, Number(props.recall_count || 0) || 0) + 1;
      props.perspectives = nextPerspectives;
      props.recall_count = nextCount;
      props.last_recalled_at = nowIso;

      // Blend emotional resonance if the new reflection is emotionally vivid
      if (detectedAffect.arousal >= 0.45) {
        const prevAffect = props.affect;
        props.affect = {
          ...detectedAffect,
          isFlashbulb: Boolean(prevAffect?.isFlashbulb || detectedAffect.isFlashbulb),
        };
      }

      const { error: updateErr } = await supabase
        .from('entities')
        .update({ props })
        .eq('id', id)
        .eq('user_id', user.id);

      if (updateErr) throw updateErr;

      return NextResponse.json({
        ok: true,
        perspective,
        perspectives: nextPerspectives,
        recallCount: nextCount,
        lastRecalledAt: nowIso,
        affect: props.affect || detectedAffect,
      });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to update memory' }, { status: 500 });
  }
}
