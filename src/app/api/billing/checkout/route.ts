import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  createStripeCheckoutSession,
  getBillingConfig,
  getPlanEntitlements,
  getUserSubscription,
} from '@/lib/server/billing';
import { enforceRateLimitResponse } from '@/lib/server/rate-limit';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const cfg = getBillingConfig();
    const sub = await getUserSubscription(supabase, user.id);

    return NextResponse.json({
      configured: cfg.configured,
      priceLabel: cfg.priceLabel,
      planName: cfg.planName,
      plan: sub.plan,
      status: sub.status,
      hasStripeCustomer: Boolean(sub.stripeCustomerId),
      currentPeriodEnd: sub.currentPeriodEnd,
      entitlements: getPlanEntitlements(sub.plan),
      updatedAt: sub.updatedAt,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to read billing status' }, { status: 500 });
  }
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

    const limited = enforceRateLimitResponse({
      key: `billing:checkout:${user.id}`,
      limit: 10,
      windowMs: 60_000,
    });
    if (limited) return limited;

    const cfg = getBillingConfig();
    if (!cfg.configured) {
      return NextResponse.json(
        {
          configured: false,
          error:
            'Stripe checkout is not yet activated on this server. Set STRIPE_SECRET_KEY, STRIPE_PRO_PRICE_ID, and STRIPE_WEBHOOK_SECRET in your deployment environment variables.',
        },
        { status: 503 }
      );
    }

    const existingSub = await getUserSubscription(supabase, user.id);
    const { origin } = new URL(req.url);
    const session = await createStripeCheckoutSession({
      userId: user.id,
      email: user.email,
      existingCustomerId: existingSub.stripeCustomerId,
      successUrl: `${origin}/settings?billing=success`,
      cancelUrl: `${origin}/settings?billing=cancelled`,
    });

    return NextResponse.json({
      configured: true,
      sessionId: session.id,
      url: session.url,
    });
  } catch (err: any) {
    console.error('[api/billing/checkout POST] error:', err);
    return NextResponse.json({ error: err?.message || 'Checkout creation failed' }, { status: 500 });
  }
}
