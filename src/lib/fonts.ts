import { Atkinson_Hyperlegible_Next, Young_Serif } from 'next/font/google'

const display = Young_Serif({ weight: '400', subsets: ['latin'], variable: '--font-walk-display', display: 'swap' })
// Drawn for readers with low vision. This app is for people who expect to grow old.
const text = Atkinson_Hyperlegible_Next({ subsets: ['latin'], variable: '--font-walk-text', display: 'swap' })

export const typefaces = `${display.variable} ${text.variable}`
