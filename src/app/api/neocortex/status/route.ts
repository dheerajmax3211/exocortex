import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  detectHardwareInfo,
  getCurrentJobStatus,
  getNeocortexPrefs,
  getNeocortexServerOwner,
  getServerStatus,
  isLocalNeocortexRuntimeAllowed,
  listSnapshots,
  loadAndCompileUserDataset,
} from '@/lib/server/neocortex-manager';
import { NEOCORTEX_BASE_MODELS } from '@/lib/neocortex/types';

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
    const includeDataset = url.searchParams.get('dataset') !== '0';

    const hardware = detectHardwareInfo();
    const snapshots = listSnapshots(user.id);
    const job = getCurrentJobStatus(user.id);
    const [prefs, rawServer, dataset] = await Promise.all([
      getNeocortexPrefs(supabase, user.id),
      isLocalNeocortexRuntimeAllowed() ? getServerStatus() : Promise.resolve(null),
      includeDataset ? loadAndCompileUserDataset(supabase, user.id).catch(() => null) : Promise.resolve(null),
    ]);

    const serverOwner = getNeocortexServerOwner();
    const server =
      rawServer && (!rawServer.running || serverOwner === user.id)
        ? rawServer
        : {
            running: false,
            url: rawServer?.url || '',
            pid: null,
            baseModel: null,
            activeSnapshotId: null,
            adapterLoaded: false,
            startedAt: null,
          };

    return NextResponse.json({
      hardware,
      server,
      preferences: prefs,
      job,
      snapshots,
      baseModels: NEOCORTEX_BASE_MODELS,
      dataset: dataset
        ? {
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
            mlxTrainCommand: dataset.mlxTrainCommand,
          }
        : null,
    });
  } catch (err: any) {
    console.error('[neocortex/status] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to read Neocortex status' }, { status: 500 });
  }
}
