import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const PUBLIC_PATHS = new Set(['/', '/welcome', '/privacy', '/terms', '/api/health', '/api/keepalive', '/api/billing/webhook'])
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

function isLoopbackHostHeader(request: NextRequest): boolean {
  const host = (request.headers.get('host') || request.nextUrl.hostname || '').toLowerCase()
  const bare = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0]
  return LOOPBACK_HOSTS.has(bare)
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Allow public marketing/legal/webhook routes or explicit client-side Local-First Offline Mode
  const isLocalModeCookie = request.cookies.get('exocortex_mode')?.value === 'local'
  if (pathname.startsWith('/auth') || PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next()
  }
  if (isLocalModeCookie && !pathname.startsWith('/api/')) {
    return NextResponse.next()
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    if (pathname.startsWith('/api/keepalive')) {
      return NextResponse.json({ status: 'ok', warning: 'unconfigured' })
    }
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Supabase credentials not configured (use Local-First Mode)' }, { status: 503 })
    }
    // Zero-account Local-First boot when Supabase isn't configured!
    const res = NextResponse.next()
    res.cookies.set('exocortex_mode', 'local', { path: '/', maxAge: 31536000, sameSite: 'lax' })
    return res
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  if (!user && !pathname.startsWith('/api/')) {
    // In local loopback development only, automatically authenticate via dev-login
    if (process.env.NODE_ENV === 'development' && pathname !== '/auth/login' && isLoopbackHostHeader(request)) {
      const url = request.nextUrl.clone()
      url.pathname = '/api/auth/dev-login'
      return NextResponse.redirect(url)
    }
    const url = request.nextUrl.clone()
    url.pathname = '/auth/login'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest\\.json$|sw\\.js$|workbox-[^/]+\\.js$|meaning/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
