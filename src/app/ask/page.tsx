import type { Metadata } from 'next';
import AskChat from '@/components/ask/AskChat';
import CalmPage from '@/components/calm/CalmPage';

export const metadata: Metadata = { title: 'Ask | Exocortex' };

export default function AskPage() {
  return <CalmPage><AskChat /></CalmPage>;
}
