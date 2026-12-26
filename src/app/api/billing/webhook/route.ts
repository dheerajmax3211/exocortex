import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyStripeWebhookSignature } from '@/lib/server/billing';

export const runtime = 'nodejs';

async function updateUserBillingState(
  userId: string,
  billingPatch: {
    plan: 'free' | 'pro';
    status: string;
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
  }
) {
  const admin = createAdminClient();
  const { data: entities } = await admin
    .from('entities')
    .select('id, props')
    .eq('user_id', userId)
    .is('deleted_at', null)
    .limit(50);

  const me = (entities || []).find((e: any) => e?.props?.is_user === true);
  if (!me) return;

  const nextProps = {
    ...((me.props || {}) as Record<string, any>),
    billing: {
      ...((me.props?.billing || {}) as Record<string, any>),
      ...billingPatch,
      updatedAt: new Date().toISOString(),
    },
  };

  await admin.from('entities').update({ props: nextProps }).eq('id', me.id).eq('user_id', userId);
}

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
    obj?.client_reference_id ||
    null;

  if (userId) {
    if (type === 'checkout.session.completed') {
      await updateUserBillingState(userId, {
        plan: 'pro',
        status: 'active',
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
        stripeSubscriptionId: typeof obj.subscription === 'string' ? obj.subscription : null,
      });
    } else if (type === 'customer.subscription.updated') {
      const active = obj.status === 'active' || obj.status === 'trialing';
      await updateUserBillingState(userId, {
        plan: active ? 'pro' : 'free',
        status: String(obj.status || 'inactive'),
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
        stripeSubscriptionId: typeof obj.id === 'string' ? obj.id : null,
      });
    } else if (type === 'customer.subscription.deleted') {
      await updateUserBillingState(userId, {
        plan: 'free',
        status: 'canceled',
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
        stripeSubscriptionId: typeof obj.id === 'string' ? obj.id : null,
      });
    }
  }

  return NextResponse.json({ received: true, type });
}
