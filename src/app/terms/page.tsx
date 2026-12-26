import type { Metadata } from 'next'
import LegalPage from '@/components/calm/LegalPage'
import calm from '@/components/calm/calm.module.css'
import { IN_PHONE_APP } from '@/lib/in-phone'

export const metadata: Metadata = { title: 'Terms | Exocortex' }

const H = ({ children }: { children: string }) => <h2 className={calm.heading}>{children}</h2>

export default function TermsPage() {
  return (
    <LegalPage title="Terms" changed="26 December 2026" other={{ href: '/privacy', label: 'Privacy' }}>
      <H>Your memories are yours</H>
      <p>You own everything you write here. We may only store it, sort it and show it back to you, so that Exocortex can work.</p>
      <H>Check what matters</H>
      <p>Ask can make mistakes or miss something. It shows the memories an answer came from. Read those before you rely on an answer about health, money or the law.</p>
      <H>Keep a copy</H>
      <p>A device can be lost, and its storage can be cleared. Save a copy from Settings now and then, and keep its password safe. Nobody can recover that password for you.</p>
      <H>Fair use</H>
      <p>Do not use Exocortex to break the law, to get into other people’s accounts, or to stop it working for others.</p>
      {!IN_PHONE_APP && (
        <>
          <H>Paying and stopping</H>
          <p>Keeping memories on your own device is free. The paid plan renews every year through Stripe. You can cancel at any time before the next payment. You can always download your memories and delete your account, whether you pay or not.</p>
        </>
      )}
      <H>What we can promise</H>
      <p>Exocortex is provided as it is, and we cannot promise it will always be available. As far as the law allows, the most we can owe you is what you paid us in the last 12 months.</p>
    </LegalPage>
  )
}
