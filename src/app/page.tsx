import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import WelcomeLandingPage from './welcome/page'

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams

  // Preserve deep links into the 3D Map (/explore) cleanly
  if (params.focus || params.onboarding || params.capture || params.lobe) {
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) {
      if (typeof v === 'string') qs.set(k, v)
      else if (Array.isArray(v) && v[0]) qs.set(k, v[0])
    }
    redirect(`/explore?${qs.toString()}`)
  }

  const cookieStore = await cookies()
  const isLocalMode = cookieStore.get('exocortex_mode')?.value === 'local'
  if (isLocalMode) {
    redirect('/memories')
  }

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user) {
      redirect('/memories')
    }
  }

  // Signed-out visitors see the focused Exocortex landing page directly at /
  return <WelcomeLandingPage />
}
