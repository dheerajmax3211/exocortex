/** The cookie that tells the server which time zone the person is in. */
export const ZONE_COOKIE = 'exocortex_tz';

/** The person's time zone when it is a real one. It came from a browser, so it is checked. */
export function zoneOr(raw: string | undefined, otherwise = 'UTC'): string {
  if (!raw) return otherwise;
  try {
    const zone = decodeURIComponent(raw);
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return zone;
  } catch {
    return otherwise;
  }
}

/** The day it is there, as 2026-12-26. */
export const dayIn = (zone: string, at = new Date()) => at.toLocaleDateString('en-CA', { timeZone: zone });

/** Day, date and time there, for telling a model what "yesterday" means. */
export const nowIn = (zone: string, at = new Date()) => at.toLocaleString('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function rememberZone(): void {
  document.cookie = `${ZONE_COOKIE}=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}; path=/; max-age=31536000; SameSite=Lax`;
}
