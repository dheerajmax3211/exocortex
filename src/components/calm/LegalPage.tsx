import type { ReactNode } from 'react'
import Link from 'next/link'
import { IN_PHONE_APP } from '@/lib/in-phone'
import CalmPage from './CalmPage'
import calm from './calm.module.css'
import css from './legal.module.css'

/** Privacy and terms: plain reading, in the same look as the rest. */
export default function LegalPage({ title, changed, other, children }: {
  title: string
  changed: string
  other: { href: string; label: string }
  children: ReactNode
}) {
  return (
    <CalmPage>
      <main className={`${calm.column} ${calm.clear} ${css.page}`}>
        <h1 className={calm.heading}>{title}</h1>
        <p>Last changed on {changed}.</p>
        {children}
        <p className={css.links}>
          <Link href={other.href} className={calm.link}>{other.label}</Link>
          <Link href={IN_PHONE_APP ? '/settings' : '/welcome'} className={calm.link}>{IN_PHONE_APP ? 'Back to Settings' : 'About Exocortex'}</Link>
        </p>
      </main>
    </CalmPage>
  )
}
