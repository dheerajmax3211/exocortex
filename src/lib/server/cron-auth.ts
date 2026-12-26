import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

/** True only when a job secret is configured and the caller sent exactly that. */
export function isCronRequest(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const provided = Buffer.from(req.headers.get('authorization') || '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

/** Require an explicit shared secret for routes that run privileged jobs. */
export function authorizeCronRequest(req: Request): NextResponse | null {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Cron authentication is not configured' }, { status: 503 });
  }

  if (!isCronRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return null;
}
