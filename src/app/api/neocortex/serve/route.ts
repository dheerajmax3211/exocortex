import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getSnapshotById,
  NEOCORTEX_DEFAULT_URL,
  saveNeocortexPrefs,
  startOrSwitchNeocortexServer,
  stopNeocortexServer,
} from '@/lib/server/neocortex-manager';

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
    const action = String(body.action || 'start');

    if (action === 'stop') {
      const stopped = await stopNeocortexServer();
      const prefs = await saveNeocortexPrefs(supabase, user.id, { enabled: false });
      return NextResponse.json({ success: true, stopped: stopped.stopped, preferences: prefs });
    }

    if (action === 'toggle') {
      const enabled = Boolean(body.enabled);
      const prefs = await saveNeocortexPrefs(supabase, user.id, { enabled });
      return NextResponse.json({ success: true, preferences: prefs });
    }

    const snapshotId = String(body.snapshotId || '');
    const snap = getSnapshotById(snapshotId, user.id);
    if (!snap) {
      return NextResponse.json({ error: 'Valid snapshotId owned by this account is required.' }, { status: 400 });
    }

    const server = await startOrSwitchNeocortexServer(snapshotId, user.id);
    const prefs = await saveNeocortexPrefs(supabase, user.id, {
      enabled: true,
      activeSnapshotId: snapshotId,
      serverUrl: NEOCORTEX_DEFAULT_URL,
      baseModel: snap.manifest.baseModel,
    });

    return NextResponse.json({
      success: true,
      server,
      preferences: prefs,
    });
  } catch (err: any) {
    console.error('[neocortex/serve] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to control Neocortex local server' },
      { status: 500 }
    );
  }
}
