import type { Metadata } from 'next'
import CalmPage from '@/components/calm/CalmPage'
import PhoneSettings from '@/components/settings/PhoneSettings'

export const metadata: Metadata = { title: 'Settings | Exocortex' }

export default function SettingsPage() {
  return <CalmPage><PhoneSettings /></CalmPage>
}
