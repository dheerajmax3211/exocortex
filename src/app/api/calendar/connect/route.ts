import { PAID_PRICE } from '@/lib/price';
import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { buildGoogleOAuthUrl, getGoogleCalendarConfig } from '@/lib/server/google-calendar';
import { getBillingConfig, getUserSubscription } from '@/lib/server/billing';

export async function GET(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Enforce Pro entitlement when Stripe billing is enabled
  const billingCfg = getBillingConfig();
  if (billingCfg.configured) {
    const sub = await getUserSubscription(supabase, user.id);
    if (sub.plan !== 'pro') {
      return NextResponse.json(
        {
          error: `Google Calendar is part of the paid plan (${PAID_PRICE}). You can upgrade in Settings.`,
          upgradeRequired: true,
        },
        { status: 402 }
      );
    }
  }

  const cfg = getGoogleCalendarConfig();
  if (!cfg.configured) {
    return NextResponse.json(
      {
        configured: false,
        error:
          'Google Calendar OAuth is not configured on this server yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your environment variables.',
      },
      { status: 503 }
    );
  }

  const { origin } = new URL(req.url);
  const redirectUri = (process.env.GOOGLE_REDIRECT_URI || `${origin}/api/calendar/callback`).trim();
  const state = crypto.randomBytes(24).toString('hex');
  const authUrl = buildGoogleOAuthUrl(state, redirectUri);

  const res = NextResponse.redirect(authUrl);
  res.cookies.set('exocortex_gcal_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600,
  });
  return res;
}
