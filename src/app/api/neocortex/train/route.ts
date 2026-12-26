import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  cancelCurrentTrainingJob,
  getCurrentJobStatus,
  startTrainingJob,
} from '@/lib/server/neocortex-manager';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ job: getCurrentJobStatus(user.id) });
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

    const body = await req.json().catch(() => ({}));
    const { job, dataset } = await startTrainingJob(supabase, user.id, {
      baseModel: typeof body.baseModel === 'string' ? body.baseModel : undefined,
      loraRank: body.loraRank,
      loraLayers: body.loraLayers,
      iters: body.iters,
      learningRate: body.learningRate,
      label: typeof body.label === 'string' ? body.label : undefined,
    });

    return NextResponse.json({
      success: true,
      job,
      datasetSummary: {
        datasetHash: dataset.datasetHash,
        trainCount: dataset.trainExamples.length,
        validCount: dataset.validExamples.length,
        estimatedTokens: dataset.estimatedTokens,
        qualityScore: dataset.qualityScore,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to launch MLX training job' },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const result = cancelCurrentTrainingJob(user.id);
  return NextResponse.json(result);
}
