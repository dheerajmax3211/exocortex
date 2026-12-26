import type { SupabaseClient } from '@supabase/supabase-js';
import type { CalendarMeetingSummary, ClientMeetingBrief } from '@/lib/neuro-symbolic/meeting-brief';

export interface GoogleCalendarConfig {
  configured: boolean;
  clientId: string;
  clientSecret: string;
}

export interface RawGoogleCalendarEvent {
  externalId: string;
  title: string;
  startAt: string;
  endAt: string | null;
  attendees: Array<{ email?: string; name?: string; self?: boolean }>;
  description: string | null;
}

export function getGoogleCalendarConfig(): GoogleCalendarConfig {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
  };
}

export function buildGoogleOAuthUrl(state: string, redirectUri: string): string {
  const cfg = getGoogleCalendarConfig();
  if (!cfg.configured) {
    throw new Error('Google Calendar OAuth is not configured (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).');
  }
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/userinfo.email',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleCodeForTokens(
  code: string,
  redirectUri: string,
  fetchImpl: typeof fetch = fetch
): Promise<{
  accessToken: string;
  refreshToken: string | null;
  expiresAtIso: string;
}> {
  const cfg = getGoogleCalendarConfig();
  if (!cfg.configured) throw new Error('Google Calendar OAuth is not configured.');

  const body = new URLSearchParams({
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

  const res = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.error_description || data?.error || `Google token exchange failed (${res.status})`);
  }

  const expiresInSec = Number(data.expires_in || 3600);
  return {
    accessToken: String(data.access_token),
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : null,
    expiresAtIso: new Date(Date.now() + expiresInSec * 1000).toISOString(),
  };
}

export async function refreshGoogleAccessToken(
  refreshToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ accessToken: string; expiresAtIso: string }> {
  const cfg = getGoogleCalendarConfig();
  if (!cfg.configured) throw new Error('Google Calendar OAuth is not configured.');

  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: 'refresh_token',
  });

  const res = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.error_description || data?.error || `Google token refresh failed (${res.status})`);
  }
  const expiresInSec = Number(data.expires_in || 3600);
  return {
    accessToken: String(data.access_token),
    expiresAtIso: new Date(Date.now() + expiresInSec * 1000).toISOString(),
  };
}

export async function fetchGoogleUserEmail(
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<string | null> {
  try {
    const res = await fetchImpl('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.email === 'string' ? data.email : null;
  } catch {
    return null;
  }
}

export async function fetchUpcomingGoogleCalendarEvents(
  accessToken: string,
  daysAhead = 14,
  fetchImpl: typeof fetch = fetch
): Promise<RawGoogleCalendarEvent[]> {
  const now = new Date();
  const timeMin = now.toISOString();
  const timeMax = new Date(now.getTime() + daysAhead * 86400000).toISOString();

  const params = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '100',
  });

  const res = await fetchImpl(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Google Calendar API failed (${res.status})`);
  }

  const items = Array.isArray(data?.items) ? data.items : [];
  const results: RawGoogleCalendarEvent[] = [];

  for (const item of items) {
    if (!item?.id || item.status === 'cancelled') continue;
    // Skip all-day blocks without dateTime (holidays, OOO banners)
    const startAt = item?.start?.dateTime;
    if (!startAt) continue;

    const title = String(item.summary || 'Untitled Meeting').trim();
    if (/^(focus time|lunch|block|busy|hold|out of office|ooo)$/i.test(title)) continue;

    const attendees = Array.isArray(item.attendees)
      ? item.attendees
          .filter((a: any) => !a?.self && !a?.resource)
          .map((a: any) => ({
            email: typeof a.email === 'string' ? a.email : undefined,
            name: typeof a.displayName === 'string' ? a.displayName : undefined,
          }))
      : [];

    results.push({
      externalId: String(item.id),
      title,
      startAt: String(startAt),
      endAt: typeof item?.end?.dateTime === 'string' ? item.end.dateTime : null,
      attendees,
      description: typeof item.description === 'string' ? item.description.slice(0, 500) : null,
    });
  }

  return results;
}

/**
 * Matches upcoming calendar meetings against known Client Briefs using title,
 * attendee display names, and attendee email prefixes (e.g. `sarah@northstar.ai` -> `Sarah Chen`).
 */
export function matchCalendarEventsToBriefs(
  events: RawGoogleCalendarEvent[],
  briefs: ClientMeetingBrief[]
): Array<RawGoogleCalendarEvent & { matchedClientName: string | null }> {
  return events.map((ev) => {
    const titleLower = ev.title.toLowerCase();
    const attendeeBlob = ev.attendees
      .map((a) => `${a.name || ''} ${(a.email || '').split('@')[0].replace(/[._-]+/g, ' ')}`)
      .join(' ')
      .toLowerCase();
    const haystack = `${titleLower} ${attendeeBlob}`;

    let bestMatch: string | null = null;
    let bestScore = 0;

    for (const brief of briefs) {
      const fullLower = brief.clientName.toLowerCase();
      const firstLower = fullLower.split(/\s+/)[0];
      let score = 0;

      if (fullLower.length >= 3 && haystack.includes(fullLower)) {
        score = 100 + fullLower.length;
      } else if (
        firstLower.length >= 3 &&
        new RegExp(`(?:^|[^a-z])${firstLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z])`).test(
          haystack
        )
      ) {
        score = 50 + firstLower.length;
      }

      if (score > bestScore) {
        bestScore = score;
        bestMatch = brief.clientName;
      }
    }

    return {
      ...ev,
      matchedClientName: bestMatch,
    };
  });
}

export async function saveCalendarConnection(
  supabase: SupabaseClient,
  userId: string,
  payload: {
    email?: string | null;
    accessToken: string;
    refreshToken?: string | null;
    expiresAtIso: string;
    digestEmail?: string | null;
    preCallAlerts?: boolean;
  }
): Promise<void> {
  const nowIso = new Date().toISOString();
  const { error } = await supabase.from('calendar_connections').upsert(
    {
      user_id: userId,
      provider: 'google',
      email: payload.email || null,
      access_token: payload.accessToken,
      ...(payload.refreshToken ? { refresh_token: payload.refreshToken } : {}),
      token_expires_at: payload.expiresAtIso,
      digest_email: payload.digestEmail || payload.email || null,
      pre_call_alerts: payload.preCallAlerts ?? true,
      last_synced_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: 'user_id' }
  );
  if (error) {
    throw new Error(`Calendar connection save failed (ensure Migration 029 is applied): ${error.message}`);
  }
}

export async function getCalendarStatusForUser(
  supabase: SupabaseClient,
  userId: string
): Promise<{
  oauthConfigured: boolean;
  connected: boolean;
  email: string | null;
  digestEmail: string | null;
  preCallAlerts: boolean;
  lastSyncedAt: string | null;
  upcomingEvents: CalendarMeetingSummary[];
}> {
  const cfg = getGoogleCalendarConfig();
  const base = {
    oauthConfigured: cfg.configured,
    connected: false,
    email: null as string | null,
    digestEmail: null as string | null,
    preCallAlerts: true,
    lastSyncedAt: null as string | null,
    upcomingEvents: [] as CalendarMeetingSummary[],
  };

  try {
    const { data: conn, error } = await supabase
      .from('calendar_connections')
      .select('email, digest_email, pre_call_alerts, last_synced_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !conn) return base;

    const { data: evs } = await supabase
      .from('calendar_events')
      .select('id, title, start_at, end_at, attendees, matched_client_name')
      .eq('user_id', userId)
      .gte('start_at', new Date().toISOString())
      .order('start_at', { ascending: true })
      .limit(20);

    return {
      oauthConfigured: cfg.configured,
      connected: true,
      email: conn.email || null,
      digestEmail: conn.digest_email || conn.email || null,
      preCallAlerts: conn.pre_call_alerts !== false,
      lastSyncedAt: conn.last_synced_at || null,
      upcomingEvents: (evs || []).map((e: any) => ({
        id: e.id,
        title: e.title,
        startAt: e.start_at,
        endAt: e.end_at,
        attendees: Array.isArray(e.attendees) ? e.attendees : [],
        matchedClientName: e.matched_client_name || null,
      })),
    };
  } catch {
    return base;
  }
}
