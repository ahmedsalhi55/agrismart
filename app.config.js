require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });

const appJson = require('./app.json');

module.exports = {
  expo: {
    ...appJson.expo,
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
    android: appJson.expo.android,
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
