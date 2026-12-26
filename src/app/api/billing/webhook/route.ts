import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { upsertUserSubscription, verifyStripeWebhookSignature } from '@/lib/server/billing';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: 'STRIPE_WEBHOOK_SECRET is not configured on this server.' },
      { status: 503 }
    );
  }

  const rawBody = await req.text();
  const sigHeader = req.headers.get('stripe-signature');
  const check = verifyStripeWebhookSignature(rawBody, sigHeader, webhookSecret);
  if (!check.valid) {
    return NextResponse.json({ error: check.reason || 'Invalid webhook signature' }, { status: 400 });
  }

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const type = String(event?.type || '');
  const obj = event?.data?.object || {};
  const userId: string | null =
    obj?.metadata?.user_id ||
    obj?.subscription_details?.metadata?.user_id ||
    obj?.client_reference_id ||
    null;

  if (userId) {
    const admin = createAdminClient();
    const periodEndIso =
      typeof obj?.current_period_end === 'number'
        ? new Date(obj.current_period_end * 1000).toISOString()
        : undefined;

    if (type === 'checkout.session.completed') {
      await upsertUserSubscription(admin, userId, {
        plan: 'pro',
        status: 'active',
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
        stripeSubscriptionId: typeof obj.subscription === 'string' ? obj.subscription : null,
      });
    } else if (type === 'customer.subscription.updated') {
      const active = obj.status === 'active' || obj.status === 'trialing';
      await upsertUserSubscription(admin, userId, {
        plan: active ? 'pro' : 'free',
        status: String(obj.status || 'inactive'),
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
        stripeSubscriptionId: typeof obj.id === 'string' ? obj.id : null,
        currentPeriodEnd: periodEndIso ?? null,
      });
    } else if (type === 'customer.subscription.deleted') {
      await upsertUserSubscription(admin, userId, {
        plan: 'free',
        status: 'canceled',
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
        stripeSubscriptionId: typeof obj.id === 'string' ? obj.id : null,
        currentPeriodEnd: periodEndIso ?? null,
      });
    } else if (type === 'invoice.payment_failed') {
      await upsertUserSubscription(admin, userId, {
        plan: 'free',
        status: 'past_due',
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
        stripeSubscriptionId: typeof obj.subscription === 'string' ? obj.subscription : null,
      });
    }
  }

  return NextResponse.json({ received: true, type });
}
