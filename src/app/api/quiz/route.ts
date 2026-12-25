import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { chatJSON } from '@/lib/llm';
import { isDomainHubName, isCategoryName } from '@/lib/graph-hierarchy';
import { z } from 'zod';

const quizGenerationSchema = z.object({
  question: z.string(),
  correct_answer: z.string(),
  hint: z.string().optional(),
});

function buildDeterministicQuiz(
  entity: any,
  facts: Array<{ key: string; value: string }>,
  edges: Array<{ relation: string; props?: any; dst?: any; src?: any }>
) {
  // 1. Prefer a concrete discrete fact
  const usableFact = facts.find(
    (f) => f.key && f.value && !['source_url', 'quantity_eaten'].includes(f.key)
  );
  if (usableFact) {
    const niceKey = usableFact.key.replace(/_/g, ' ');
    return {
      question: `In your memories of ${entity.name}, what is recorded as its "${niceKey}"?`,
      correct_answer: String(usableFact.value),
      hint: `Starts with "${String(usableFact.value).slice(0, 2)}..."`,
    };
  }

  // 2. Next prefer a meaningful relationship edge
  const usableEdge = edges.find((e) => {
    const other = e.dst?.name === entity.name ? e.src?.name : e.dst?.name;
    return other && !isDomainHubName(other) && !isCategoryName(other);
  });
  if (usableEdge) {
    const other =
      usableEdge.dst?.name === entity.name ? usableEdge.src?.name : usableEdge.dst?.name;
    const rel = String(usableEdge.relation || 'connected to').replace(/_/g, ' ');
    return {
      question: `Which memory in your brain is connected to "${other}" via "${rel}"?`,
      correct_answer: String(entity.name),
      hint: `Category: ${entity.type}`,
    };
  }

  // 3. Fallback to summary/type recall
  if (entity.summary) {
    return {
      question: `Which ${entity.type} in your memory graph matches this note: "${String(entity.summary).slice(0, 120)}"?`,
      correct_answer: String(entity.name),
      hint: `Starts with "${String(entity.name).slice(0, 2)}..."`,
    };
  }

  return {
    question: `What category/type is "${entity.name}" stored under in your brain?`,
    correct_answer: String(entity.type),
    hint: `Think about which lobe holds ${entity.name}`,
  };
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 1. Check if there are reviews due in reviews table
    const { data: dueReview } = await supabase
      .from('reviews')
      .select('*, entity:entities!reviews_entity_id_fkey(*)')
      .eq('user_id', user.id)
      .lte('next_review', new Date().toISOString())
      .limit(1)
      .maybeSingle();

    let targetEntityId: string;
    let questionType: string = 'fact_recall';

    if (
      dueReview &&
      dueReview.entity &&
      !isDomainHubName(dueReview.entity.name) &&
      !isCategoryName(dueReview.entity.name)
    ) {
      targetEntityId = dueReview.entity_id;
      questionType = dueReview.question_type;
    } else {
      const { getOrCreateMeEntity } = await import('@/lib/db');
      const me = await getOrCreateMeEntity(supabase, user.id);

      const { data: candidateEntities } = await supabase
        .from('entities')
        .select('id, name, type, summary, props')
        .eq('user_id', user.id)
        .is('deleted_at', null)
        .neq('id', me.id)
        .limit(60);

      const meaningful = (candidateEntities || []).filter(
        (e) =>
          !e.props?.is_domain_hub &&
          !e.props?.is_category &&
          !isDomainHubName(e.name) &&
          !isCategoryName(e.name)
      );

      if (meaningful.length === 0) {
        return NextResponse.json({
          message: 'No entities recorded in your brain yet. Add memories first to take a quiz!',
        });
      }

      // Prefer entities with a summary so questions are rich and grounded
      const rich = meaningful.filter((e) => Boolean(e.summary));
      const pool = rich.length > 0 ? rich : meaningful;
      const picked = pool[Math.floor(Math.random() * pool.length)];
      targetEntityId = picked.id;
    }

    const [entityRes, factsRes, edgesRes] = await Promise.all([
      supabase.from('entities').select('*').eq('id', targetEntityId).single(),
      supabase.from('facts').select('key, value').eq('entity_id', targetEntityId),
      supabase
        .from('edges')
        .select(
          'relation, props, dst:entities!edges_dst_fkey(name), src:entities!edges_src_fkey(name)'
        )
        .or(`src.eq.${targetEntityId},dst.eq.${targetEntityId}`)
        .limit(5),
    ]);

    const entity = entityRes.data;
    if (!entity) {
      return NextResponse.json({ message: 'Memory entity not found for quiz.' });
    }
    const facts = factsRes.data || [];
    const edges = edgesRes.data || [];

    const llmPrompt = `Generate a recall quiz question based on this entity from the user's personal memory graph:
Entity Name: "${entity.name}" (${entity.type})
Summary: "${entity.summary || 'None'}"
Discrete Facts: ${JSON.stringify(facts)}
Relationships: ${JSON.stringify(
      edges.map((e: any) => ({
        relation: e.relation,
        props: e.props,
        connected_to: e.dst?.name === entity.name ? e.src?.name : e.dst?.name,
      }))
    )}

Rules:
- The question must ask about a specific detail (e.g. who taught a subject, what food was tried, when an event happened, what someone's role was).
- The correct_answer must be precise and match the graph data.`;

    let generated;
    try {
      generated = await chatJSON({
        system: 'You are an educational quiz creator testing personal memory recall.',
        prompt: llmPrompt,
        schema: quizGenerationSchema,
      });
    } catch {
      generated = buildDeterministicQuiz(entity, facts, edges);
    }

    return NextResponse.json({
      entity_id: targetEntityId,
      entity_name: entity.name,
      question_type: questionType,
      question: generated.question,
      correct_answer: generated.correct_answer,
      hint: generated.hint || null,
    });
  } catch (error: any) {
    console.error('Quiz GET error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { entity_id, answer, correct_answer, question_type } = await req.json();

    if (!entity_id || typeof answer !== 'string') {
      return NextResponse.json({ error: 'entity_id and answer are required' }, { status: 400 });
    }

    const normUser = answer.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    const normCorrect = (correct_answer || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    const isCorrect =
      normUser.length > 2 &&
      (normCorrect.includes(normUser) || normUser.includes(normCorrect));

    const { data: existingReview } = await supabase
      .from('reviews')
      .select('*')
      .eq('user_id', user.id)
      .eq('entity_id', entity_id)
      .maybeSingle();

    let easeFactor = existingReview?.ease_factor || 2.5;
    let intervalDays = existingReview?.interval_days || 1;
    let repetitions = existingReview?.repetitions || 0;

    if (isCorrect) {
      repetitions += 1;
      if (repetitions === 1) intervalDays = 1;
      else if (repetitions === 2) intervalDays = 6;
      else intervalDays = Math.round(intervalDays * easeFactor);
      easeFactor = Math.max(1.3, easeFactor + 0.1);

      // Biological Testing Effect (Recall LTP): successful recall strengthens the synapse
      const { data: ent } = await supabase
        .from('entities')
        .select('props')
        .eq('id', entity_id)
        .eq('user_id', user.id)
        .maybeSingle();
      if (ent) {
        const nextProps = {
          ...(ent.props || {}),
          recall_count: Math.max(0, Number(ent.props?.recall_count || 0)) + 1,
          last_recalled_at: new Date().toISOString(),
        };
        await supabase
          .from('entities')
          .update({ props: nextProps })
          .eq('id', entity_id)
          .eq('user_id', user.id);
      }
    } else {
      repetitions = 0;
      intervalDays = 1;
      easeFactor = Math.max(1.3, easeFactor - 0.2);
    }

    const nextReview = new Date(Date.now() + intervalDays * 86400000).toISOString();

    await supabase.from('reviews').upsert(
      {
        user_id: user.id,
        entity_id,
        question_type: question_type || 'general',
        last_review: new Date().toISOString(),
        next_review: nextReview,
        ease_factor: easeFactor,
        interval_days: intervalDays,
        repetitions,
      },
      { onConflict: 'user_id,entity_id' }
    );

    return NextResponse.json({
      correct: isCorrect,
      correctAnswer: correct_answer,
      nextReview,
      intervalDays,
      message: isCorrect
        ? 'Great memory recall — synaptic strength reinforced!'
        : 'Keep reviewing to reinforce this memory.',
    });
  } catch (error: any) {
    console.error('Quiz POST error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
