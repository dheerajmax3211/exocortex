import type { Metadata } from 'next'
import WelcomeJourney from '@/components/welcome/WelcomeJourney'
import { typefaces } from '@/lib/fonts'

export const metadata: Metadata = {
  title: 'Exocortex: we grow old, our memories shouldn’t',
  description: 'Say what happened, in your own words. Exocortex keeps it, connects it, and gives it back when you ask.',
}

export default function WelcomePage() {
  return (
    <div className={typefaces}>
      <WelcomeJourney />
    </div>
  )
}
