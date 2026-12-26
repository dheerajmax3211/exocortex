import { NextResponse } from 'next/server';
import { chatWithTools } from '@/lib/llm';
import { getBillingConfig, getUserSubscription } from '@/lib/server/billing';
import { answerCloudRead } from '@/lib/server/cloud-read';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { createClient } from '@/lib/supabase/server';

async function whoIsAsking() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // A server that takes no payments belongs to the person running it.
  const paid = async () => Boolean(user) && (!getBillingConfig().configured || (await getUserSubscription(supabase, user!.id)).plan === 'pro');
  return { userId: user?.id ?? null, paid };
}

/** Whether this person could turn cloud AI on. */
export async function GET() {
  const { userId, paid } = await whoIsAsking();
  return NextResponse.json({ signedIn: Boolean(userId), paid: await paid() });
}

export async function POST(req: Request) {
  const { userId, paid } = await whoIsAsking();
  const { status, body } = await answerCloudRead(await req.json().catch(() => null), {
    userId,
    paid,
    limited: () => !checkRateLimit({ key: `ask:read:${userId}`, limit: 20, windowMs: 60_000 }).allowed,
    complete: async (system, user) => (await chatWithTools({ system, messages: [{ role: 'user', content: user }], tools: [], maxSteps: 1, executeTool: async () => '' })).content,
  });
  return NextResponse.json(body, { status });
}
