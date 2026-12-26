import type { Metadata } from 'next'
import CalmPage from '@/components/calm/CalmPage'
import MemoriesHome from '@/components/memories/MemoriesHome'

export const metadata: Metadata = { title: 'Your memories | Exocortex' }

export default function MemoriesPage() {
  return <CalmPage><MemoriesHome /></CalmPage>
}
