'use client'

import { useEffect } from 'react'
import calm from '@/components/calm/calm.module.css'
import { setStorageMode } from '@/lib/local-runtime/local-brain-client'
import { safeNext } from '@/lib/safe-next'

/** The last step of signing in: from here on, this browser shows the account and not what was kept on the device alone. */
export default function SignedInPage() {
  useEffect(() => {
    setStorageMode('cloud')
    window.location.replace(safeNext(new URLSearchParams(window.location.search).get('next')))
  }, [])
  return <main className={calm.column}><p role="status">Opening your memories.</p></main>
}
