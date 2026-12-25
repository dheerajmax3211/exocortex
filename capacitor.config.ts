/**
 * Capacitor 7 Cross-Platform Native Shell Configuration (iOS, iPadOS & Android)
 * Target total binary footprint: ~20–24 MB (core app + native SQLite + OS-AI bridge, 0 MB bundled LLM).
 * See NATIVE_BUILD.md for exact Xcode & Android Studio packaging instructions.
 */
const config = {
  appId: 'ai.exocortex.brain',
  appName: 'Exocortex',
  webDir: 'out',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    iosScheme: 'exocortex',
    cleartext: false,
  },
  ios: {
    contentInset: 'automatic',
    preferredContentMode: 'mobile',
    scheme: 'Exocortex',
    limitsNavigationsToAppBoundDomains: true,
    backgroundColor: '#07070d',
  },
  android: {
    backgroundColor: '#07070d',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_exocortex',
      iconColor: '#22d3ee',
      sound: 'default',
    },
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#07070d',
      showSpinner: false,
    },
    ExocortexNativeBridge: {
      sqliteFilename: 'exocortex-brain.sqlite',
      preferOsAiWhenAvailable: true,
    },
  },
};

export default config;
