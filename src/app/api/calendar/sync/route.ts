import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOrCreateMeEntity } from '@/lib/db';
import { buildClientMeetingBriefs } from '@/lib/neuro-symbolic';
import {
  fetchAllActiveEntities,
  fetchAllActiveEntries,
  fetchAllActiveFacts,
} from '@/lib/server/supabase-pagination';
import {
  fetchUpcomingGoogleCalendarEvents,
  getCalendarStatusForUser,
  matchCalendarEventsToBriefs,
  refreshGoogleAccessToken,
} from '@/lib/server/google-calendar';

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

    // Update email digest preferences if provided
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

    let accessToken = conn.access_token;
    const expiresMs = conn.token_expires_at ? Date.parse(conn.token_expires_at) : 0;
    if (conn.refresh_token && (!expiresMs || expiresMs - Date.now() < 120_000)) {
      const refreshed = await refreshGoogleAccessToken(conn.refresh_token);
      accessToken = refreshed.accessToken;
      await supabase
        .from('calendar_connections')
        .update({
          access_token: refreshed.accessToken,
          token_expires_at: refreshed.expiresAtIso,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', user.id);
    }

    const [rawEvents, me, entries, entities, facts] = await Promise.all([
      fetchUpcomingGoogleCalendarEvents(accessToken, 14),
      getOrCreateMeEntity(supabase, user.id).catch(() => null),
      fetchAllActiveEntries(supabase, user.id, 10000),
      fetchAllActiveEntities(supabase, user.id, 10000),
      fetchAllActiveFacts(supabase, user.id, 15000),
    ]);

    const briefsPayload = buildClientMeetingBriefs({
      entries,
      entities,
      facts,
      userName: me?.name || 'Me',
    });

    const matched = matchCalendarEventsToBriefs(rawEvents, briefsPayload.briefs);
    if (matched.length > 0) {
      await supabase.from('calendar_events').upsert(
        matched.map((ev) => ({
          user_id: user.id,
          external_id: ev.externalId,
          title: ev.title,
          start_at: ev.startAt,
          end_at: ev.endAt,
          attendees: ev.attendees,
          description: ev.description,
          matched_client_name: ev.matchedClientName,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'user_id,external_id' }
      );
    }

    await supabase
      .from('calendar_connections')
      .update({ last_synced_at: new Date().toISOString() })
      .eq('user_id', user.id);

    return NextResponse.json({
      ok: true,
      syncedEvents: matched.length,
      matchedClients: matched.filter((m) => m.matchedClientName).length,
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
