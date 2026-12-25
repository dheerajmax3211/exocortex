import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { computeAndCacheFingerprint } from '@/lib/server/fingerprint';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const fingerprint = await computeAndCacheFingerprint(supabase, user.id, false);
    return NextResponse.json({ fingerprint });
  } catch (error: any) {
    console.error('Fingerprint GET error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to compute cognitive fingerprint' },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const fingerprint = await computeAndCacheFingerprint(supabase, user.id, true);
    return NextResponse.json({ ok: true, fingerprint });
  } catch (error: any) {
    console.error('Fingerprint POST error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to refresh cognitive fingerprint' },
      { status: 500 }
    );
  }
}
