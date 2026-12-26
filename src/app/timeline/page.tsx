import type { Metadata } from 'next'
import CalmPage from '@/components/calm/CalmPage'
import Timeline from '@/components/timeline/Timeline'

export const metadata: Metadata = { title: 'Timeline | Exocortex' }

export default function TimelinePage() {
  return <CalmPage><Timeline /></CalmPage>
}
