import { NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';

export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  
  try {
    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
    
    // Find the user (or default to Dheeraj's email)
    const { data: users } = await admin.auth.admin.listUsers();
    const targetEmail = users?.users?.[0]?.email || 'dheerajdheeru3211@gmail.com';
    
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: targetEmail,
      options: {
        redirectTo: `${origin}/`,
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

    return NextResponse.redirect(`${origin}/`);
  } catch (err: any) {
    console.error('Dev login exception:', err);
    return NextResponse.redirect(`${origin}/auth/login?error=exception`);
  }
}
