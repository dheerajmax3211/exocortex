import { NextResponse } from 'next/server';
import { getBillingConfig } from '@/lib/server/billing';
import { getGoogleCalendarConfig } from '@/lib/server/google-calendar';
import { isEmailDeliveryConfigured } from '@/lib/server/pre-call-email';

/**
 * Public unauthenticated readiness & uptime health check.
 * Exposes ONLY boolean capability flags and zero secrets or user data.
 */
export async function GET() {
  const billing = getBillingConfig();
  const calendar = getGoogleCalendarConfig();

  return NextResponse.json(
    {
      status: 'ok',
      service: 'exocortex',
      timestamp: new Date().toISOString(),
      capabilities: {
        supabaseConfigured: Boolean(
          process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        ),
        stripeCheckoutConfigured: billing.configured,
        stripeWebhookConfigured: billing.webhookConfigured,
        googleCalendarConfigured: calendar.configured,
        preCallEmailConfigured: isEmailDeliveryConfigured(),
      },
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
