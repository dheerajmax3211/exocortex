import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { isCronRequest } from '../src/lib/server/cron-auth';
import { GET as devLogin } from '../src/app/api/auth/dev-login/route';
import { GET as appleAiGet } from '../src/app/api/native/apple-ai/route';
import { GET as backup } from '../src/app/api/backup/route';
import { GET as hygiene } from '../src/app/api/cron/hygiene/route';
import { GET as extract } from '../src/app/api/cron/extract/route';

const env = process.env as Record<string, string | undefined>;
const original = { ...env };
afterEach(() => {
  for (const key of [
    'NODE_ENV',
    'CRON_SECRET',
    'GITHUB_TOKEN',
    'BACKUP_OWNER_USER_ID',
    'EXOCORTEX_ENABLE_APPLE_AI',
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
  ]) {
    if (original[key] === undefined) delete env[key];
    else env[key] = original[key];
  }
});

const req = (url: string, auth?: string, extraHeaders?: Record<string, string>) =>
  new Request(url, {
    headers: {
      ...(auth ? { authorization: auth } : {}),
      ...(extraHeaders || {}),
    },
  });

test('the developer sign-in shortcut does not exist in production', async () => {
  env.NODE_ENV = 'production';
  assert.equal((await devLogin(req('https://app.example/api/auth/dev-login'))).status, 404);
});

test('the developer sign-in shortcut is refused on a non-local address or LAN Host header', async () => {
  env.NODE_ENV = 'development';
  assert.equal((await devLogin(req('http://192.168.1.20:3000/api/auth/dev-login'))).status, 404);
  // Even if Next.js rewrites request.url to localhost, a LAN Host or X-Forwarded-For header is refused
  assert.equal(
    (await devLogin(req('http://localhost:3001/api/auth/dev-login', undefined, { host: '192.168.1.20:3001' }))).status,
    404
  );
  assert.equal(
    (await devLogin(req('http://localhost:3001/api/auth/dev-login', undefined, { 'x-forwarded-for': '192.168.1.99' }))).status,
    404
  );
});

test('apple-ai bridge refuses non-local and production callers', async () => {
  env.NODE_ENV = 'production';
  delete env.EXOCORTEX_ENABLE_APPLE_AI;
  assert.equal((await appleAiGet(req('https://app.example/api/native/apple-ai'))).status, 403);
  env.NODE_ENV = 'development';
  assert.equal(
    (await appleAiGet(req('http://localhost:3001/api/native/apple-ai', undefined, { host: '192.168.1.20:3001' }))).status,
    403
  );
});

test('backup refuses to combine multiple tenants when BACKUP_OWNER_USER_ID is missing', async () => {
  env.CRON_SECRET = 's3cret';
  delete env.BACKUP_OWNER_USER_ID;
  assert.equal((await backup(req('https://app.example/api/backup', 'Bearer s3cret'))).status, 503);
});

test('"Bearer undefined" is not a valid job secret when none is configured', () => {
  delete env.CRON_SECRET;
  assert.equal(isCronRequest(req('https://app.example/x', 'Bearer undefined')), false);
});

test('only the exact configured secret identifies a scheduled job', () => {
  env.CRON_SECRET = 's3cret';
  assert.equal(isCronRequest(req('https://app.example/x', 'Bearer s3cret')), true);
  assert.equal(isCronRequest(req('https://app.example/x', 'Bearer wrong!')), false);
  assert.equal(isCronRequest(req('https://app.example/x')), false);
});

for (const [name, handler] of Object.entries({ backup, hygiene, extract })) {
  test(`${name} refuses callers without the job secret`, async () => {
    // An unreachable database, so a missing check can never touch real data.
    env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:9';
    env.SUPABASE_SERVICE_ROLE_KEY = 'test';
    delete env.GITHUB_TOKEN;
    env.CRON_SECRET = 's3cret';
    assert.equal((await handler(req('https://app.example/x'))).status, 401);
    delete env.CRON_SECRET;
    assert.equal((await handler(req('https://app.example/x'))).status, 503);
  });
}
