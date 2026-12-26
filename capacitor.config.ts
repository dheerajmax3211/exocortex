import type { CapacitorConfig } from '@capacitor/cli'

/** The iPhone and Android apps. `npm run phone:build` makes the screens in `out/`. */
const config: CapacitorConfig = {
  appId: 'ai.exocortex.brain',
  appName: 'Exocortex',
  webDir: 'out',
  backgroundColor: '#fff6e0',
  ios: { scheme: 'Exocortex', contentInset: 'never' },
}

export default config
