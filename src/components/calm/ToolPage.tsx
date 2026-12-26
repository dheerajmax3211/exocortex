import type { ReactNode } from 'react'
import Link from 'next/link'
import CalmPage from './CalmPage'
import calm from './calm.module.css'

/** A page reached from Settings: a way back, a title, and one line on what it is for. */
export default function ToolPage({ title, about, back = { href: '/settings', label: 'Settings' }, wide, children }: {
  title: string
  about?: ReactNode
  back?: { href: string; label: string }
  wide?: boolean
  children: ReactNode
}) {
  return (
    <CalmPage>
      <main className={`${calm.column} ${calm.clear} ${wide ? calm.wide : ''}`}>
        <header className={calm.top}>
          <Link href={back.href} className={calm.link}>Back to {back.label}</Link>
          <h1 className={calm.heading}>{title}</h1>
          {about && <p>{about}</p>}
        </header>
        {children}
      </main>
    </CalmPage>
  )
}
