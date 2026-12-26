import type { Metadata } from 'next'
import CalmPage from '@/components/calm/CalmPage'
import You from '@/components/you/You'

export const metadata: Metadata = { title: 'You | Exocortex' }

export default function YouPage() {
  return <CalmPage><You /></CalmPage>
}
