import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isStrictLoopbackRequest } from '@/lib/server/local-host';
import {
  callAppleFoundationModels,
  getAppleIntelligenceStatus,
} from '@/lib/server/apple-intelligence';

export const runtime = 'nodejs';

async function requireLocalAuthenticatedUser(req: Request): Promise<NextResponse | null> {
  const isLocalEnabled =
    process.env.NODE_ENV === 'development' || process.env.EXOCORTEX_ENABLE_APPLE_AI === '1';
  if (!isLocalEnabled || !isStrictLoopbackRequest(req)) {
    return NextResponse.json(
      { error: 'Apple FoundationModels bridge is only available on a local desktop host.' },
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

  return null;
}

export async function GET(req: Request) {
  const denied = await requireLocalAuthenticatedUser(req);
  if (denied) return denied;

  const status = await getAppleIntelligenceStatus();
  return NextResponse.json(status);
}

export async function POST(req: Request) {
  const denied = await requireLocalAuthenticatedUser(req);
  if (denied) return denied;

  try {
    const body = await req.json().catch(() => ({}));
    const systemPrompt = String(body?.systemPrompt || 'You are Exocortex. Answer concisely.');
    const userPrompt = String(body?.userPrompt || '').trim();
    if (!userPrompt) {
      return NextResponse.json({ error: 'userPrompt is required' }, { status: 400 });
    }
    const res = await callAppleFoundationModels({ systemPrompt, userPrompt });
    return NextResponse.json(res, { status: res.ok ? 200 : 503 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Apple AI invocation failed' }, { status: 500 });
  }
}
