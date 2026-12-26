import crypto from 'crypto';

export interface BillingConfigStatus {
  configured: boolean;
  webhookConfigured: boolean;
  priceLabel: string;
  planName: string;
}

export function getBillingConfig(): BillingConfigStatus {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  const priceId = (process.env.STRIPE_PRO_PRICE_ID || '').trim();
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  return {
    configured: Boolean(secretKey && priceId),
    webhookConfigured: Boolean(webhookSecret),
    priceLabel: '$29/mo',
    planName: 'Exocortex Pro',
  };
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

export async function createStripeCheckoutSession(params: {
  userId: string;
  email?: string | null;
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
  if (params.email) {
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
