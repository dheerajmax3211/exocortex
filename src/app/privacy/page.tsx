import type { Metadata } from 'next'
import Link from 'next/link'
import LegalPage from '@/components/calm/LegalPage'
import calm from '@/components/calm/calm.module.css'
import { IN_PHONE_APP } from '@/lib/in-phone'

export const metadata: Metadata = { title: 'Privacy | Exocortex' }

const H = ({ children }: { children: string }) => <h2 className={calm.heading}>{children}</h2>

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" changed="26 December 2026" other={{ href: '/terms', label: 'Terms' }}>
      {IN_PHONE_APP ? <Phone /> : <Web />}
      <H>Never sold, never used for training</H>
      <p>We do not sell your memories, show you adverts, or use what you write to train AI.</p>
      <H>Questions</H>
      <p>Ask on the <a className={calm.link} href="https://github.com/dheerajmax3211/exocortex/issues" target="_blank" rel="noreferrer">project page</a>. Anyone can read what is written there, so leave your memories out of it.</p>
    </LegalPage>
  )
}

function Phone() {
  return (
    <>
      <H>Your memories stay on this phone</H>
      <p>There is no account, and the app does not send your memories to us or to anyone else. They are kept in the app’s own storage. Your phone may include them in its own backups, such as iCloud or Google.</p>
      <H>AI</H>
      <p>If your phone has its own AI, Ask uses it to read your memories. That happens on the phone.</p>
      <H>What it learns about you</H>
      <p>Your answers on the You page, and what is worked out from them and from your memories, stay on this phone.</p>
      <H>Speaking a memory</H>
      <p>A recording of your voice is kept on this phone with its memory. When you speak instead of typing, your phone turns the speech into words. Apple or Google may process the sound to do that, under their own privacy terms.</p>
      <H>Copies and erasing</H>
      <p>In <Link className={calm.link} href="/settings">Settings</Link> you can save a copy locked with your password, bring one back, or erase every memory. Nobody can open a copy without its password, including us.</p>
    </>
  )
}

function Web() {
  return (
    <>
      <H>Where your memories are kept</H>
      <p><strong>Without an account,</strong> they are kept in this browser, on this device. They are not sent to us unless you turn on Cloud AI.</p>
      <p><strong>With an account,</strong> your email address, your memories, and the names, facts and links found in them are kept in our online database, under your account.</p>
      <H>AI</H>
      <p><strong>On this computer:</strong> if you connect an AI that runs on your own computer, your memories are read there and are not sent anywhere.</p>
      <p><strong>Cloud AI, for memories kept in this browser:</strong> it is off until you turn it on in Ask, and it is part of the paid plan. Each time you ask, your question, the memories most likely to answer it, and the last few messages are sent through our server to an AI provider. Our server does not keep them.</p>
      <p><strong>Memories kept in an account:</strong> to answer you and to find names and dates, our server sends the text that is needed to an AI provider.</p>
      <p>The provider handles that text under its own privacy terms.</p>
      <H>What it learns about you</H>
      <p>Your answers on the You page, your voice recordings, and what is worked out from your memories stay in this browser, also when you have an account. If you let an AI answer as “I”, a few of the things you have said about yourself are sent to it with your question.</p>
      <H>Speaking a memory</H>
      <p>When you speak instead of typing, your browser turns the speech into words. The browser’s maker may process the sound to do that.</p>
      <H>Payments</H>
      <p>Stripe handles payments. We never see your card number. We keep your plan, whether it is active, and Stripe’s reference numbers for it.</p>
      <H>Copies and erasing</H>
      <p>In <Link className={calm.link} href="/settings">Settings</Link> you can:</p>
      <ul>
        <li>download everything, including a copy locked with your password</li>
        <li>erase the memories kept in this browser</li>
        <li>delete your account and everything in it</li>
      </ul>
    </>
  )
}
