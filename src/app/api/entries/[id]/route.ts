import { NextResponse } from 'next/server';
import { withDb } from '@/lib/server/one-memory';
import { createClient } from '@/lib/supabase/server';

type Context = { params: Promise<{ id: string }> };

const problem = (e: unknown) => {
  console.error('[entries]', e);
  return NextResponse.json({ error: 'That did not work. Try again.' }, { status: 500 });
};

export async function DELETE(_req: Request, { params }: Context) {
  try {
    return await withDb(await createClient()).remove((await params).id);
  } catch (e) {
    return problem(e);
  }
}

export async function PATCH(req: Request, { params }: Context) {
  try {
    const body = await req.json().catch(() => null) as { text?: unknown } | null;
    return await withDb(await createClient()).change((await params).id, body?.text);
  } catch (e) {
    return problem(e);
  }
}
