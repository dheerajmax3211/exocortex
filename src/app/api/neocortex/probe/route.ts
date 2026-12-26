import * as fs from 'node:fs';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  callNeocortexChat,
  getNeocortexServerOwner,
  getServerStatus,
  getSnapshotById,
  isLocalNeocortexRuntimeAllowed,
  NEOCORTEX_DEFAULT_URL,
} from '@/lib/server/neocortex-manager';
import { getOrCreateMeEntity } from '@/lib/db';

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
    const snapshotId = url.searchParams.get('snapshotId') || '';
    const snap = getSnapshotById(snapshotId, user.id);
    if (!snap) {
      return NextResponse.json({ error: 'Snapshot not found' }, { status: 404 });
    }

    const buffer = fs.readFileSync(snap.adapterFilePath);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${snap.manifest.id}.safetensors"`,
        'Content-Length': String(buffer.length),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Download failed' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    if (!isLocalNeocortexRuntimeAllowed()) {
      return NextResponse.json(
        { error: 'Local MLX Neocortex runtime is disabled on shared hosted deployments.' },
        { status: 403 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const prompt = String(body.prompt || '').trim();
    if (!prompt) {
      return NextResponse.json({ error: 'prompt is required' }, { status: 400 });
    }

    const server = await getServerStatus(NEOCORTEX_DEFAULT_URL);
    if (!server.running || getNeocortexServerOwner() !== user.id) {
      return NextResponse.json(
        { error: 'Your personal Neocortex server is asleep. Wake your own snapshot first.' },
        { status: 503 }
      );
    }

    const me = await getOrCreateMeEntity(supabase, user.id);
    const userName = me?.name || 'Me';
    const systemPrompt = `You are ${userName}'s Exocortex Neocortex — locally trained neural weights representing ${userName}'s lived memories, voice, and reflections. Answer naturally in first person ("I", "my"), concise and grounded strictly in memory.`;

    const t0 = Date.now();
    const reply = await callNeocortexChat(
      NEOCORTEX_DEFAULT_URL,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt },
      ],
      { temperature: 0.5, maxTokens: 280 }
    );

    return NextResponse.json({
      success: true,
      reply,
      latencyMs: Date.now() - t0,
      snapshotId: server.activeSnapshotId,
      baseModel: server.baseModel,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Probe failed' }, { status: 500 });
  }
}
