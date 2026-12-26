'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { typefaces } from '@/lib/fonts';
import { samePage } from '@/lib/same-page';
import css from './navigation.module.css';

const TABS = [
  { name: 'Memories', path: '/memories' },
  { name: 'Ask', path: '/ask' },
  { name: 'You', path: '/you' },
  { name: 'Timeline', path: '/timeline' },
  { name: 'Settings', path: '/settings' },
] as const;

export default function Navigation() {
  const pathname = usePathname();

  return (
    <nav className={`${typefaces} ${css.nav}`} aria-label="Main">
      {TABS.map((tab) => (
        <Link key={tab.path} href={tab.path} aria-current={samePage(pathname, tab.path) ? 'page' : undefined}>
          {tab.name}
        </Link>
      ))}
    </nav>
  );
}
