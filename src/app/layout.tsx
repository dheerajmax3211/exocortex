import type { Metadata, Viewport } from 'next'
import { typefaces } from '@/lib/fonts'
import { SKY_SCRIPT } from '@/lib/sky'
import { IN_PHONE_APP } from '@/lib/in-phone'
import './globals.css'

export const metadata: Metadata = {
  title: 'Exocortex',
  description: 'We grow old. Our memories shouldn’t. Keep the days you want to remember, in your own words, and ask for them back.',
  manifest: IN_PHONE_APP ? undefined : '/manifest.json',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#fff6e0',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={typefaces} suppressHydrationWarning>
      <body className="w-full min-h-screen">
        <script dangerouslySetInnerHTML={{ __html: SKY_SCRIPT }} />
        {children}
      </body>
    </html>
  )
}
