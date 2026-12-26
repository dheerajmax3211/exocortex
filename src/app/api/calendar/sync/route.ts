import { PAID_PRICE } from '@/lib/price';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getCalendarStatusForUser,
  syncUserGoogleCalendar,
} from '@/lib/server/google-calendar';
import { getBillingConfig, getUserSubscription } from '@/lib/server/billing';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const status = await getCalendarStatusForUser(supabase, user.id);
  return NextResponse.json(status);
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

    if (getBillingConfig().configured) {
      const sub = await getUserSubscription(supabase, user.id);
      if (sub.plan !== 'pro') {
        return NextResponse.json(
          { error: `Google Calendar is part of the paid plan (${PAID_PRICE}).`, upgradeRequired: true },
          { status: 402 }
        );
      }
    }

    const body = await req.json().catch(() => ({}));
    const { data: conn, error: connErr } = await supabase
      .from('calendar_connections')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (connErr || !conn) {
      return NextResponse.json(
        { error: 'Google Calendar is not connected for this account.' },
        { status: 400 }
      );
    }

    if (typeof body?.digestEmail === 'string' || typeof body?.preCallAlerts === 'boolean') {
      await supabase
        .from('calendar_connections')
        .update({
          ...(typeof body.digestEmail === 'string' ? { digest_email: body.digestEmail.trim() } : {}),
          ...(typeof body.preCallAlerts === 'boolean' ? { pre_call_alerts: body.preCallAlerts } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', user.id);
    }

    const syncResult = await syncUserGoogleCalendar({
      supabase,
      userId: user.id,
      connection: conn,
    });

    return NextResponse.json({
      ok: true,
      ...syncResult,
    });
  } catch (err: any) {
    console.error('[api/calendar/sync POST] error:', err);
    return NextResponse.json({ error: err?.message || 'Calendar sync failed' }, { status: 500 });
  }
}

export async function DELETE() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await supabase.from('calendar_events').delete().eq('user_id', user.id);
  await supabase.from('calendar_connections').delete().eq('user_id', user.id);

  return NextResponse.json({ disconnected: true });
}
