import { NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { isStrictLoopbackRequest } from '@/lib/server/local-host';

/** Signs the developer in without an email. Must never exist on a deployed site or LAN host. */
export async function GET(request: Request) {
  const { origin } = new URL(request.url);
  if (process.env.NODE_ENV !== 'development' || !isStrictLoopbackRequest(request)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  
  try {
    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
    
    const { data: users } = await admin.auth.admin.listUsers();
    const targetEmail = process.env.DEV_LOGIN_EMAIL || users?.users?.[0]?.email;
    if (!targetEmail) {
      return NextResponse.redirect(`${origin}/auth/login?error=no_dev_user`);
    }
    
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: targetEmail,
      options: {
        redirectTo: `${origin}/memories`,
      },
    });

    if (error || !data?.properties?.hashed_token) {
      console.error('Dev login link error:', error);
      return NextResponse.redirect(`${origin}/auth/login?error=dev_login_failed`);
    }

    const supabase = await createServerClient();
    const { error: verifyError } = await supabase.auth.verifyOtp({
      token_hash: data.properties.hashed_token,
      type: 'magiclink',
    });

    if (verifyError) {
      console.warn('Direct verifyOtp failed, redirecting to Supabase action link:', verifyError.message);
      return NextResponse.redirect(data.properties.action_link);
    }

    return NextResponse.redirect(`${origin}/memories`);
  } catch (err: any) {
    console.error('Dev login exception:', err);
    return NextResponse.redirect(`${origin}/auth/login?error=exception`);
  }
}
