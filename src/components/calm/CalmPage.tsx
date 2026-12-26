'use client'

import { useEffect, type ReactNode } from 'react'
import Navigation from '@/components/ui/Navigation'
import { typefaces } from '@/lib/fonts'
import { paintSky } from '@/lib/sky'
import { rememberZone } from '@/lib/their-time'
import css from './calm.module.css'

/** The quiet look used inside the app: plain ground, large type, light by day and indigo by night. */
export default function CalmPage({ children, bare }: { children: ReactNode; bare?: boolean }) {
  useEffect(() => {
    paintSky()
    rememberZone()
    const timer = setInterval(paintSky, 60_000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className={`${typefaces} ${css.page}`}>
      {children}
      {!bare && <Navigation />}
    </div>
  )
}
