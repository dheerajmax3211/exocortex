import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  createStripeBillingPortalSession,
  getBillingConfig,
  getUserSubscription,
} from '@/lib/server/billing';
import { enforceRateLimitResponse } from '@/lib/server/rate-limit';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const limited = enforceRateLimitResponse({
      key: `billing:portal:${user.id}`,
      limit: 10,
      windowMs: 60_000,
    });
    if (limited) return limited;

    const cfg = getBillingConfig();
    if (!cfg.configured) {
      return NextResponse.json(
        { error: 'Stripe billing portal is unavailable until STRIPE_SECRET_KEY is configured.' },
        { status: 503 }
      );
    }

    const sub = await getUserSubscription(supabase, user.id);
    if (!sub.stripeCustomerId) {
      return NextResponse.json(
        { error: 'No active Stripe billing profile found for this account.' },
        { status: 400 }
      );
    }

    const { origin } = new URL(req.url);
    const portal = await createStripeBillingPortalSession({
      customerId: sub.stripeCustomerId,
      returnUrl: `${origin}/settings`,
    });

    return NextResponse.json({ url: portal.url });
  } catch (err: any) {
    console.error('[api/billing/portal POST] error:', err);
    return NextResponse.json({ error: err?.message || 'Billing portal error' }, { status: 500 });
  }
}
