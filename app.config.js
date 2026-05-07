require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });

const appJson = require('./app.json');

module.exports = {
  expo: {
    ...appJson.expo,
    icon: './assets/logo.png',
    splash: {
      image: './assets/logo.png',
      resizeMode: 'contain',
      backgroundColor: '#f0f5f0',
    },
    experiments: {
      newArchEnabled: true,
    },
    ios: {
      ...appJson.expo.ios,
      infoPlist: {
        ...appJson.expo.ios?.infoPlist,
        UIBackgroundModes: [...new Set([...(appJson.expo.ios?.infoPlist?.UIBackgroundModes || []), 'fetch'])],
        NSLocationWhenInUseUsageDescription:
          appJson.expo.ios?.infoPlist?.NSLocationWhenInUseUsageDescription ||
          'La position permet la météo locale et les alertes pour vos cultures.',
      },
    },
    android: {
      ...appJson.expo.android,
      adaptiveIcon: {
        foregroundImage: './assets/logo.png',
        backgroundColor: '#f0f5f0',
      },
    },
    web: {
      ...appJson.expo.web,
      favicon: './assets/favicon.png',
      name: 'AgriSmart',
      shortName: 'AgriSmart',
      description: 'Diagnostic intelligent et guide local pour agriculteurs tunisiens.',
      themeColor: '#2d7a3a',
      backgroundColor: '#f0f5f0',
      manifest: {
        icons: [
          {
            src: './assets/logo.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: './assets/logo.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
    },
    plugins: [
      [
        'expo-location',
        {
          locationWhenInUsePermission:
            'AgriSmart utilise votre position pour la météo locale et des alertes culturales.',
        },
      ],
      [
        'expo-notifications',
        {
          icon: './assets/icon.png',
          color: '#3C8D5B',
          sounds: [],
        },
      ],
      'expo-background-fetch',
    ],
    extra: {
      ...appJson.expo.extra,
      openWeatherMapApiKey:
        process.env.OPENWEATHERMAP_API_KEY ||
        process.env.EXPO_PUBLIC_OPENWEATHERMAP_API_KEY ||
        '',
    },
  },
};
