import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PAID_PRICE } from '../price';

export const FREE_CLOUD_NOTE_LIMIT = 50;
export const FREE_CLOUD_CLIENT_LIMIT = 5;

export interface BillingConfigStatus {
  configured: boolean;
  webhookConfigured: boolean;
  priceLabel: string;
  planName: string;
}

export interface PlanEntitlements {
  plan: 'free' | 'pro';
  maxCloudNotes: number | null;
  maxCloudClients: number | null;
  googleCalendarSync: boolean;
  preCallEmailDigests: boolean;
  obsidianExport: boolean;
  localVaultUnlimited: boolean;
}

export interface UserSubscriptionRecord {
  userId: string;
  plan: 'free' | 'pro';
  status: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodEnd: string | null;
  updatedAt: string | null;
}

export function getBillingConfig(): BillingConfigStatus {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  const priceId = (process.env.STRIPE_PRO_PRICE_ID || '').trim();
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  return {
    configured: Boolean(secretKey && priceId),
    webhookConfigured: Boolean(webhookSecret),
    priceLabel: PAID_PRICE,
    planName: 'Exocortex Pro',
  };
}

export function getPlanEntitlements(plan: 'free' | 'pro'): PlanEntitlements {
  if (plan === 'pro') {
    return {
      plan: 'pro',
      maxCloudNotes: null,
      maxCloudClients: null,
      googleCalendarSync: true,
      preCallEmailDigests: true,
      obsidianExport: true,
      localVaultUnlimited: true,
    };
  }
  return {
    plan: 'free',
    maxCloudNotes: FREE_CLOUD_NOTE_LIMIT,
    maxCloudClients: FREE_CLOUD_CLIENT_LIMIT,
    googleCalendarSync: false,
    preCallEmailDigests: false,
    obsidianExport: true,
    localVaultUnlimited: true,
  };
}

/**
 * Reads a user's subscription from the dedicated `user_subscriptions` table (Migration 029),
 * gracefully falling back to an exact JSONB containment query (`props @> {"is_user": true}`)
 * if Migration 029 has not yet been applied. Never uses an arbitrary `.limit(50)` scan!
 */
export async function getUserSubscription(
  supabase: SupabaseClient,
  userId: string
): Promise<UserSubscriptionRecord> {
  const fallback: UserSubscriptionRecord = {
    userId,
    plan: 'free',
    status: 'free',
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    currentPeriodEnd: null,
    updatedAt: null,
  };

  try {
    const { data, error } = await supabase
      .from('user_subscriptions')
      .select('user_id, plan, status, stripe_customer_id, stripe_subscription_id, current_period_end, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (!error && data) {
      const isPro = data.plan === 'pro' && (data.status === 'active' || data.status === 'trialing');
      return {
        userId,
        plan: isPro ? 'pro' : 'free',
        status: String(data.status || 'free'),
        stripeCustomerId: data.stripe_customer_id || null,
        stripeSubscriptionId: data.stripe_subscription_id || null,
        currentPeriodEnd: data.current_period_end || null,
        updatedAt: data.updated_at || null,
      };
    }
  } catch {
    // Table may not exist yet -> fall back to exact is_user lookup
  }

  try {
    const { data: meRow } = await supabase
      .from('entities')
      .select('id, props')
      .eq('user_id', userId)
      .contains('props', { is_user: true })
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();

    const billing = (meRow?.props as any)?.billing;
    if (billing && typeof billing === 'object') {
      const isPro = billing.plan === 'pro' && (billing.status === 'active' || billing.status === 'trialing');
      return {
        userId,
        plan: isPro ? 'pro' : 'free',
        status: String(billing.status || 'free'),
        stripeCustomerId: billing.stripeCustomerId || null,
        stripeSubscriptionId: billing.stripeSubscriptionId || null,
        currentPeriodEnd: billing.currentPeriodEnd || null,
        updatedAt: billing.updatedAt || null,
      };
    }
  } catch {
    // ignore
  }

  return fallback;
}

/**
 * Durably persists subscription state into `user_subscriptions` (works even when the user
 * has 0 entities or 10,000+ entities) and mirrors to `Me.props.billing` if Migration 029
 * isn't applied yet so a paid Stripe event is NEVER silently dropped.
 */
export async function upsertUserSubscription(
  admin: SupabaseClient,
  userId: string,
  patch: {
    plan: 'free' | 'pro';
    status: string;
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
    currentPeriodEnd?: string | null;
  }
): Promise<{ persistedToTable: boolean; persistedToEntityFallback: boolean }> {
  const nowIso = new Date().toISOString();
  let persistedToTable = false;
  let persistedToEntityFallback = false;

  // 1. Primary durable store: dedicated `user_subscriptions` table
  try {
    const { error } = await admin.from('user_subscriptions').upsert(
      {
        user_id: userId,
        plan: patch.plan,
        status: patch.status,
        ...(patch.stripeCustomerId !== undefined ? { stripe_customer_id: patch.stripeCustomerId } : {}),
        ...(patch.stripeSubscriptionId !== undefined
          ? { stripe_subscription_id: patch.stripeSubscriptionId }
          : {}),
        ...(patch.currentPeriodEnd !== undefined ? { current_period_end: patch.currentPeriodEnd } : {}),
        updated_at: nowIso,
      },
      { onConflict: 'user_id' }
    );
    if (!error) persistedToTable = true;
  } catch {
    // Migration 029 may not be applied yet -> fallback below guarantees zero silent drops
  }

  // 2. Mirror / fallback into the exact `is_user` entity (creating it if missing!)
  try {
    const { data: meRow } = await admin
      .from('entities')
      .select('id, props')
      .eq('user_id', userId)
      .contains('props', { is_user: true })
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();

    const billingObj = {
      ...((meRow?.props?.billing || {}) as Record<string, any>),
      plan: patch.plan,
      status: patch.status,
      ...(patch.stripeCustomerId !== undefined ? { stripeCustomerId: patch.stripeCustomerId } : {}),
      ...(patch.stripeSubscriptionId !== undefined
        ? { stripeSubscriptionId: patch.stripeSubscriptionId }
        : {}),
      ...(patch.currentPeriodEnd !== undefined ? { currentPeriodEnd: patch.currentPeriodEnd } : {}),
      updatedAt: nowIso,
    };

    if (meRow) {
      const nextProps = { ...((meRow.props || {}) as Record<string, any>), billing: billingObj };
      const { error } = await admin
        .from('entities')
        .update({ props: nextProps })
        .eq('id', meRow.id)
        .eq('user_id', userId);
      if (!error) persistedToEntityFallback = true;
    } else if (!persistedToTable) {
      const { error } = await admin.from('entities').insert({
        user_id: userId,
        type: 'person',
        name: 'Me',
        summary: 'Account root profile.',
        aliases: ['Me', 'I'],
        props: { is_user: true, billing: billingObj },
      });
      if (!error) persistedToEntityFallback = true;
    }
  } catch {
    // ignore if already persisted to table
  }

  return { persistedToTable, persistedToEntityFallback };
}

/**
 * Checks whether a signed-in Cloud user can store another cloud note under Free vs. Pro.
 * Self-hosted / unconfigured Stripe servers never block users.
 */
export async function checkCloudNoteEntitlement(
  supabase: SupabaseClient,
  userId: string
): Promise<{ allowed: boolean; plan: 'free' | 'pro'; count?: number; limit: number | null; reason?: string }> {
  const cfg = getBillingConfig();
  if (!cfg.configured) {
    return { allowed: true, plan: 'pro', limit: null };
  }

  const sub = await getUserSubscription(supabase, userId);
  const ent = getPlanEntitlements(sub.plan);
  if (ent.maxCloudNotes === null) {
    return { allowed: true, plan: 'pro', limit: null };
  }

  const { count } = await supabase
    .from('entries')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .neq('status', 'archived');

  const currentCount = count || 0;
  if (currentCount >= ent.maxCloudNotes) {
    return {
      allowed: false,
      plan: 'free',
      count: currentCount,
      limit: ent.maxCloudNotes,
      reason: `The free plan keeps up to ${ent.maxCloudNotes} memories in your account. The paid plan (${PAID_PRICE}) has no limit, and keeping memories only on this device is always free. You can choose in Settings.`,
    };
  }

  return { allowed: true, plan: 'free', count: currentCount, limit: ent.maxCloudNotes };
}

/**
 * Verifies a Stripe webhook `stripe-signature` header using HMAC-SHA256 and
 * timing-safe comparison without requiring the Stripe Node SDK.
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  toleranceSeconds = 300,
  nowEpochSeconds = Math.floor(Date.now() / 1000)
): { valid: boolean; reason?: string } {
  if (!signatureHeader || !webhookSecret) {
    return { valid: false, reason: 'Missing signature header or webhook secret' };
  }

  const parts = signatureHeader.split(',').map((p) => p.trim());
  let timestamp = 0;
  const v1Sigs: string[] = [];

  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq);
    const val = part.slice(eq + 1);
    if (key === 't') timestamp = Number(val);
    else if (key === 'v1' && val) v1Sigs.push(val);
  }

  if (!timestamp || !Number.isFinite(timestamp) || v1Sigs.length === 0) {
    return { valid: false, reason: 'Malformed stripe-signature header' };
  }

  if (Math.abs(nowEpochSeconds - timestamp) > toleranceSeconds) {
    return { valid: false, reason: 'Webhook timestamp outside replay tolerance window' };
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  for (const sig of v1Sigs) {
    if (!/^[0-9a-f]+$/i.test(sig) || sig.length !== expectedHex.length) continue;
    const providedBuf = Buffer.from(sig, 'hex');
    if (
      providedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return { valid: true };
    }
  }

  return { valid: false, reason: 'HMAC signature mismatch' };
}

/**
 * Resolves a Supabase user_id from a Stripe webhook event object — checking metadata,
 * client_reference_id, AND falling back to `user_subscriptions` lookup by stripe_customer_id
 * or stripe_subscription_id so events like `invoice.payment_failed` are NEVER silently dropped!
 */
export async function resolveUserIdFromStripeEventObject(
  admin: SupabaseClient,
  obj: Record<string, any>
): Promise<string | null> {
  const direct =
    obj?.metadata?.user_id ||
    obj?.subscription_details?.metadata?.user_id ||
    obj?.parent?.subscription_details?.metadata?.user_id ||
    obj?.client_reference_id;
  if (typeof direct === 'string' && direct.length > 0) {
    return direct;
  }

  const subId = typeof obj?.subscription === 'string' ? obj.subscription : typeof obj?.id === 'string' && obj.id.startsWith('sub_') ? obj.id : null;
  if (subId) {
    const { data } = await admin
      .from('user_subscriptions')
      .select('user_id')
      .eq('stripe_subscription_id', subId)
      .maybeSingle();
    if (data?.user_id) return String(data.user_id);
  }

  const custId = typeof obj?.customer === 'string' ? obj.customer : null;
  if (custId) {
    const { data } = await admin
      .from('user_subscriptions')
      .select('user_id')
      .eq('stripe_customer_id', custId)
      .maybeSingle();
    if (data?.user_id) return String(data.user_id);
  }

  return null;
}

export async function createStripeCheckoutSession(params: {
  userId: string;
  email?: string | null;
  existingCustomerId?: string | null;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ id: string; url: string }> {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  const priceId = (process.env.STRIPE_PRO_PRICE_ID || '').trim();
  if (!secretKey || !priceId) {
    throw new Error('Stripe is not configured on this server.');
  }

  const form = new URLSearchParams();
  form.set('mode', 'subscription');
  form.set('line_items[0][price]', priceId);
  form.set('line_items[0][quantity]', '1');
  form.set('success_url', params.successUrl);
  form.set('cancel_url', params.cancelUrl);
  form.set('client_reference_id', params.userId);
  form.set('metadata[user_id]', params.userId);
  form.set('subscription_data[metadata][user_id]', params.userId);
  if (params.existingCustomerId) {
    form.set('customer', params.existingCustomerId);
  } else if (params.email) {
    form.set('customer_email', params.email);
  }

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(data?.error?.message || `Stripe checkout failed (${res.status})`);
  }

  return { id: String(data.id), url: String(data.url) };
}

export async function createStripeBillingPortalSession(params: {
  customerId: string;
  returnUrl: string;
}): Promise<{ url: string }> {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('Stripe is not configured on this server.');
  }
  const form = new URLSearchParams();
  form.set('customer', params.customerId);
  form.set('return_url', params.returnUrl);

  const res = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(data?.error?.message || `Stripe billing portal failed (${res.status})`);
  }
  return { url: String(data.url) };
}

export async function cancelStripeSubscription(
  subscriptionId: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ canceled: boolean; status?: string }> {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secretKey || !subscriptionId) {
    return { canceled: false };
  }

  const res = await fetchImpl(
    `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
    }
  );

  // 404 means already deleted/canceled in Stripe
  if (res.status === 404) {
    return { canceled: true, status: 'already_canceled' };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Failed to cancel Stripe subscription (${res.status})`);
  }
  return { canceled: true, status: String(data?.status || 'canceled') };
}
