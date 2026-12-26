import { cookies } from 'next/headers';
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
  exchangeGoogleCodeForTokens,
  fetchGoogleUserEmail,
  fetchUpcomingGoogleCalendarEvents,
  matchCalendarEventsToBriefs,
  saveCalendarConnection,
} from '@/lib/server/google-calendar';

export async function GET(req: Request) {
  const { origin, searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const oauthError = searchParams.get('error');

  if (oauthError) {
    return NextResponse.redirect(`${origin}/brief?calendar=denied`);
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get('exocortex_gcal_state')?.value;
  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(`${origin}/brief?calendar=invalid_state`);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(`${origin}/auth/login`);
  }

  try {
    const redirectUri = (process.env.GOOGLE_REDIRECT_URI || `${origin}/api/calendar/callback`).trim();
    const tokens = await exchangeGoogleCodeForTokens(code, redirectUri);
    const email = (await fetchGoogleUserEmail(tokens.accessToken)) || user.email || null;

    await saveCalendarConnection(supabase, user.id, {
      email,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAtIso: tokens.expiresAtIso,
      digestEmail: user.email || email,
      preCallAlerts: true,
    });

    // Run immediate initial calendar sync & match against existing client briefs
    const [rawEvents, me, entries, entities, facts] = await Promise.all([
      fetchUpcomingGoogleCalendarEvents(tokens.accessToken, 14),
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

    const res = NextResponse.redirect(`${origin}/brief?calendar=connected`);
    res.cookies.delete('exocortex_gcal_state');
    return res;
  } catch (err: any) {
    console.error('[api/calendar/callback] error:', err);
    return NextResponse.redirect(
      `${origin}/brief?calendar=error&detail=${encodeURIComponent(err?.message || 'sync_failed')}`
    );
  }
}
