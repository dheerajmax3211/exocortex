'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { Calendar, FileText, MessageSquare, SlidersHorizontal } from 'lucide-react';

const TABS = [
  { name: 'Briefs', path: '/brief', icon: FileText },
  { name: 'Ask', path: '/ask', icon: MessageSquare },
  { name: 'Timeline', path: '/timeline', icon: Calendar },
  { name: 'Settings', path: '/settings', icon: SlidersHorizontal },
] as const;

export default function Navigation() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 pointer-events-auto max-w-[96vw]">
      <div className="flex items-center gap-1 p-1.5 rounded-full obsidian-glass specular-top">
        {TABS.map((tab) => {
          const isActive = pathname === tab.path;
          const Icon = tab.icon;
          return (
            <Link
              key={tab.name}
              href={tab.path}
              className={`relative flex items-center gap-2 px-4 py-2 rounded-full text-xs transition-colors duration-200 ${
                isActive ? 'text-[#040507] font-medium' : 'text-white/55 hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="bottom-nav-pill"
                  transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[#f5f4f0] shadow-[0_0_24px_rgba(245,244,240,0.22)]"
                />
              )}
              <Icon className="relative z-10 w-4 h-4 shrink-0" strokeWidth={isActive ? 2.1 : 1.75} />
              <span
                className={`relative z-10 text-[11px] font-mono tracking-wide ${
                  isActive ? 'inline' : 'hidden md:inline'
                }`}
              >
                {tab.name}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
