import { NextResponse } from 'next/server';
import {
  callAppleFoundationModels,
  getAppleIntelligenceStatus,
} from '@/lib/server/apple-intelligence';

export const runtime = 'nodejs';

export async function GET() {
  const status = await getAppleIntelligenceStatus();
  return NextResponse.json(status);
}

export async function POST(req: Request) {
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
