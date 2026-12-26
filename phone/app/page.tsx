'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { getLocalBrowserStats } from '@/lib/local-runtime/local-brain-client'

/** Opens on the person's memories, or on the welcome walk when there are none yet. */
export default function OpenApp() {
  const router = useRouter()
  useEffect(() => {
    getLocalBrowserStats().then((s) => router.replace(s.entries > 0 ? '/memories' : '/welcome'), () => router.replace('/memories'))
  }, [router])
  return null
}
