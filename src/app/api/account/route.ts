import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { cancelStripeSubscription, getUserSubscription } from '@/lib/server/billing';
import { enforceRateLimitResponse } from '@/lib/server/rate-limit';

export const runtime = 'nodejs';

const OPTIONAL_TABLES = [
  'calendar_events',
  'calendar_connections',
  'user_subscriptions',
  'extraction_queue',
  'entity_state_ledger',
  'memory_consolidations',
  'mind_states',
  'cognitive_tensions',
  'quiz_reviews',
];

const CORE_TABLES = [
  'facts',
  'edges',
  'graph_layout',
  'entities',
  'entries',
];

function removeLocalUserArtifacts(userId: string) {
  const safeVaultId = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  const safeNeoId = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);

  const dirs = [
    path.join(process.cwd(), '.exocortex'),
    path.join(os.tmpdir(), 'exocortex-vault'),
  ];
  for (const dir of dirs) {
    if (!safeVaultId) continue;
    for (const suffix of ['', '-wal', '-shm']) {
      const target = path.join(dir, `vault-${safeVaultId}.sqlite${suffix}`);
      try {
        if (fs.existsSync(target)) fs.unlinkSync(target);
      } catch {
        // ignore missing/readonly local mirror
      }
    }
  }

  if (safeNeoId.length >= 4) {
    const neoDir = path.join(process.cwd(), '.neocortex', 'users', safeNeoId);
    try {
      if (fs.existsSync(neoDir)) fs.rmSync(neoDir, { recursive: true, force: true });
    } catch {
      // ignore missing/readonly local neocortex folder
    }
  }
}

export async function DELETE(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const limited = enforceRateLimitResponse({
      key: `account:delete:${user.id}`,
      limit: 5,
      windowMs: 60_000,
    });
    if (limited) return limited;

    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== 'DELETE_MY_ACCOUNT') {
      return NextResponse.json(
        {
          error: 'Explicit confirmation required. Pass { "confirm": "DELETE_MY_ACCOUNT" } to permanently delete your account and all cloud data.',
        },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const deletedTables: string[] = [];

    // 0. Cancel any active Stripe subscription BEFORE erasing account records so the user is never billed again!
    let stripeSubscriptionCanceled = false;
    const sub = await getUserSubscription(admin, user.id).catch(() => null);
    if (sub?.stripeSubscriptionId && process.env.STRIPE_SECRET_KEY) {
      const cancelRes = await cancelStripeSubscription(sub.stripeSubscriptionId);
      stripeSubscriptionCanceled = cancelRes.canceled;
    }

    // 1. Delete optional migration tables (ignore if table does not exist in this project)
    for (const table of OPTIONAL_TABLES) {
      const { error } = await admin.from(table).delete().eq('user_id', user.id);
      if (!error) deletedTables.push(table);
    }

    // 2. Delete core user data in foreign-key-safe order (entry_entities cascades from entries/entities)
    for (const table of CORE_TABLES) {
      const { error } = await admin.from(table).delete().eq('user_id', user.id);
      if (error) {
        return NextResponse.json(
          { error: `Failed to erase ${table}: ${error.message}` },
          { status: 500 }
        );
      }
      deletedTables.push(table);
    }

    // 3. Remove any per-user local SQLite mirror or Neocortex snapshot folder on this host
    removeLocalUserArtifacts(user.id);

    // 4. Delete the Supabase Auth account itself
    const { error: authDeleteErr } = await admin.auth.admin.deleteUser(user.id);
    if (authDeleteErr) {
      return NextResponse.json(
        { error: `Data erased, but auth user deletion failed: ${authDeleteErr.message}` },
        { status: 500 }
      );
    }

    // 5. Sign out current session cookie cleanly
    await supabase.auth.signOut().catch(() => {});

    return NextResponse.json({
      deleted: true,
      stripeSubscriptionCanceled,
      deletedTables,
      message: 'Your account, subscription, and all associated cloud records have been permanently deleted.',
    });
  } catch (err: any) {
    console.error('[api/account DELETE] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Account deletion failed' },
      { status: 500 }
    );
  }
}
