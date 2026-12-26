import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { authorizeCronRequest, isCronRequest } from '@/lib/server/cron-auth';
import { getOrCreateMeEntity } from '@/lib/db';
import { buildClientMeetingBriefs } from '@/lib/neuro-symbolic';
import {
  fetchAllActiveEntities,
  fetchAllActiveEntries,
  fetchAllActiveFacts,
} from '@/lib/server/supabase-pagination';
import {
  buildPreCallDigestEmail,
  isEmailDeliveryConfigured,
  sendPreCallEmailViaResend,
} from '@/lib/server/pre-call-email';
import { getGoogleCalendarConfig, syncUserGoogleCalendar } from '@/lib/server/google-calendar';

export async function GET(req: Request) {
  const { origin, searchParams } = new URL(req.url);
  const isPreview = searchParams.get('preview') === '1';

  // Mode 1: Authenticated user requesting a live preview of their own Pre-Call Email Brief
  if (isPreview && !isCronRequest(req)) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [me, entries, entities, facts] = await Promise.all([
      getOrCreateMeEntity(supabase, user.id).catch(() => null),
      fetchAllActiveEntries(supabase, user.id, 10000),
      fetchAllActiveEntities(supabase, user.id, 10000),
      fetchAllActiveFacts(supabase, user.id, 15000),
    ]);

    const payload = buildClientMeetingBriefs({
      entries,
      entities,
      facts,
      userName: me?.name || 'Me',
    });

    const draft = buildPreCallDigestEmail({
      userName: me?.name || 'there',
      briefs: payload.briefs,
      appOrigin: origin,
      mode: 'morning',
    });

    return NextResponse.json({
      preview: true,
      emailConfigured: isEmailDeliveryConfigured(),
      recipient: user.email || null,
      ...draft,
    });
  }

  // Mode 2: Scheduled Vercel Cron (every 15 minutes) — strictly requires CRON_SECRET
  const denied = authorizeCronRequest(req);
  if (denied) return denied;

  try {
    const admin = createAdminClient();
    const now = new Date();

    // 1. LIVE REFRESH: Pull fresh upcoming meetings & prune canceled calls from Google Calendar
    //    for any connected account whose last_synced_at is > 10 minutes old!
    let refreshedConnections = 0;
    if (getGoogleCalendarConfig().configured) {
      const staleCutoff = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
      const { data: connections } = await admin
        .from('calendar_connections')
        .select('user_id, access_token, refresh_token, token_expires_at, last_synced_at')
        .eq('pre_call_alerts', true)
        .limit(50);

      for (const conn of connections || []) {
        if (conn.last_synced_at && conn.last_synced_at > staleCutoff) continue;
        try {
          await syncUserGoogleCalendar({
            supabase: admin,
            userId: conn.user_id,
            connection: conn,
          });
          refreshedConnections++;
        } catch (syncErr) {
          console.warn('[pre-call-digest] Calendar refresh failed for user:', conn.user_id, syncErr);
        }
      }
    }

    const windowEnd = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

    const { data: upcomingEvents, error } = await admin
      .from('calendar_events')
      .select('id, user_id, title, start_at, end_at, attendees, matched_client_name')
      .gte('start_at', now.toISOString())
      .lte('start_at', windowEnd)
      .is('pre_call_sent_at', null)
      .limit(50);

    if (error) {
      return NextResponse.json({
        ok: true,
        sent: 0,
        note: 'calendar_events table not migrated yet (run Migration 029 to activate automated pre-call emails).',
      });
    }

    let sentCount = 0;
    let skippedCount = 0;

    for (const ev of upcomingEvents || []) {
      const { data: conn } = await admin
        .from('calendar_connections')
        .select('digest_email, email, pre_call_alerts')
        .eq('user_id', ev.user_id)
        .maybeSingle();

      const recipient = conn?.digest_email || conn?.email;
      if (!conn || conn.pre_call_alerts === false || !recipient) {
        skippedCount++;
        continue;
      }

      const [me, entries, entities, facts] = await Promise.all([
        getOrCreateMeEntity(admin, ev.user_id).catch(() => null),
        fetchAllActiveEntries(admin, ev.user_id, 10000),
        fetchAllActiveEntities(admin, ev.user_id, 10000),
        fetchAllActiveFacts(admin, ev.user_id, 15000),
      ]);

      const payload = buildClientMeetingBriefs({
        entries,
        entities,
        facts,
        userName: me?.name || 'Me',
        calendarMeetings: [
          {
            id: ev.id,
            title: ev.title,
            startAt: ev.start_at,
            endAt: ev.end_at,
            attendees: Array.isArray(ev.attendees) ? ev.attendees : [],
            matchedClientName: ev.matched_client_name || null,
          },
        ],
      });

      const targetBriefs = ev.matched_client_name
        ? payload.briefs.filter((b) => b.clientName.toLowerCase() === ev.matched_client_name.toLowerCase())
        : payload.briefs.slice(0, 1);

      if (targetBriefs.length === 0) {
        skippedCount++;
        continue;
      }

      const draft = buildPreCallDigestEmail({
        userName: me?.name || 'there',
        briefs: targetBriefs,
        appOrigin: process.env.NEXT_PUBLIC_APP_URL || origin,
        mode: 'pre_call',
      });

      const sendRes = await sendPreCallEmailViaResend({ to: recipient, draft });
      if (sendRes.sent) {
        await admin
          .from('calendar_events')
          .update({ pre_call_sent_at: new Date().toISOString() })
          .eq('id', ev.id);
        sentCount++;
      } else {
        skippedCount++;
      }
    }

    return NextResponse.json({
      ok: true,
      emailConfigured: isEmailDeliveryConfigured(),
      refreshedConnections,
      checkedEvents: (upcomingEvents || []).length,
      sent: sentCount,
      skipped: skippedCount,
    });
  } catch (err: any) {
    console.error('[api/cron/pre-call-digest] error:', err);
    return NextResponse.json({ error: err?.message || 'Pre-call digest failed' }, { status: 500 });
  }
}
