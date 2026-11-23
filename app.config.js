// Brand colours for native chrome (splash, icon background, browser theme,
// notification accent) — the same values as src/theme/colors.js, which this
// CommonJS config can't import.
const IVORY = '#F4EFE3';
const FOREST_DEEP = '#0E2419';
const FOREST = '#173A28';

/**
 * Dynamic config layered on app.json. Expo passes app.json's `expo` object as
 * `config`; spreading it (rather than re-requiring app.json) is what expo-doctor
 * expects. `newArchEnabled` lives at the top level in app.json — the old
 * `experiments.newArchEnabled` here was not a valid key and failed schema checks.
 */
module.exports = ({ config }) => ({
  ...config,
  icon: './assets/logo.png',
  splash: {
    image: './assets/logo.png',
    resizeMode: 'contain',
    backgroundColor: IVORY,
  },
  ios: {
    ...config.ios,
    infoPlist: {
      ...config.ios?.infoPlist,
      UIBackgroundModes: [...new Set([...(config.ios?.infoPlist?.UIBackgroundModes || []), 'fetch'])],
      NSLocationWhenInUseUsageDescription:
        config.ios?.infoPlist?.NSLocationWhenInUseUsageDescription ||
        'La position permet la météo locale et les alertes pour vos cultures.',
    },
  },
  android: {
    ...config.android,
    adaptiveIcon: {
      foregroundImage: './assets/logo.png',
      backgroundColor: IVORY,
    },
  },
  web: {
    ...config.web,
    favicon: './assets/favicon.png',
    name: 'AgriSmart',
    shortName: 'AgriSmart',
    description: 'Diagnostic intelligent et guide local pour agriculteurs tunisiens.',
    themeColor: FOREST_DEEP,
    backgroundColor: IVORY,
    manifest: {
      icons: [
        { src: './assets/logo.png', sizes: '192x192', type: 'image/png' },
        { src: './assets/logo.png', sizes: '512x512', type: 'image/png' },
      ],
    },
  },
  plugins: [
    [
      'expo-location',
      {
        locationWhenInUsePermission: 'AgriSmart utilise votre position pour la météo locale et des alertes culturales.',
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/icon.png',
        color: FOREST,
        sounds: [],
      },
    ],
    'expo-background-fetch',
    // Plays the bundled voice only: no microphone permission (see the plugin).
    ['expo-audio', { microphonePermission: false, recordAudioAndroid: false }],
    './plugins/withPlaybackOnlyAudio',
  ],
});
