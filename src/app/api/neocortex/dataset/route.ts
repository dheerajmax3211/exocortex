import { NextResponse } from 'next/server';
import JSZip from 'jszip';
import { createClient } from '@/lib/supabase/server';
import { loadAndCompileUserDataset } from '@/lib/server/neocortex-manager';
import { serializeExamplesToJsonl } from '@/lib/neocortex/dataset-compiler';

export async function GET(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(req.url);
    const format = url.searchParams.get('format') || 'json';
    const baseModel = url.searchParams.get('baseModel') || undefined;
    const dataset = await loadAndCompileUserDataset(supabase, user.id, { baseModel });

    if (format === 'zip') {
      const zip = new JSZip();
      zip.file('dataset/train.jsonl', serializeExamplesToJsonl(dataset.trainExamples));
      zip.file('dataset/valid.jsonl', serializeExamplesToJsonl(dataset.validExamples));
      zip.file('Modelfile', dataset.ollamaModelfile);
      zip.file(
        'train_mlx.sh',
        `#!/usr/bin/env bash\nset -euo pipefail\n${dataset.mlxTrainCommand}\n`
      );
      zip.file(
        'manifest.json',
        JSON.stringify(
          {
            userName: dataset.userName,
            generatedAt: dataset.generatedAt,
            datasetHash: dataset.datasetHash,
            totalExamples: dataset.totalExamples,
            trainCount: dataset.trainExamples.length,
            validCount: dataset.validExamples.length,
            estimatedTokens: dataset.estimatedTokens,
            qualityScore: dataset.qualityScore,
            axisCounts: dataset.axisCounts,
            sourceStats: dataset.sourceStats,
          },
          null,
          2
        )
      );

      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      const dateStr = new Date().toISOString().slice(0, 10);
      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="exocortex-neocortex-bundle-${dateStr}.zip"`,
        },
      });
    }

    return NextResponse.json({
      userName: dataset.userName,
      generatedAt: dataset.generatedAt,
      datasetHash: dataset.datasetHash,
      totalExamples: dataset.totalExamples,
      trainCount: dataset.trainExamples.length,
      validCount: dataset.validExamples.length,
      estimatedTokens: dataset.estimatedTokens,
      qualityScore: dataset.qualityScore,
      qualityNotes: dataset.qualityNotes,
      axisCounts: dataset.axisCounts,
      sourceStats: dataset.sourceStats,
      samplePreviews: dataset.samplePreviews,
      ollamaModelfile: dataset.ollamaModelfile,
      mlxTrainCommand: dataset.mlxTrainCommand,
    });
  } catch (err: any) {
    console.error('[neocortex/dataset] error:', err);
    return NextResponse.json({ error: err?.message || 'Dataset compilation failed' }, { status: 500 });
  }
}
