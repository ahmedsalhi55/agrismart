import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

export const WEATHER_NOTIFICATION_CHANNEL_ID = 'weather_alerts';

export async function configureWeatherNotificationsAsync() {
  if (Platform.OS === 'web') return;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });

  await Notifications.requestPermissionsAsync().catch(() => {});

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(WEATHER_NOTIFICATION_CHANNEL_ID, {
      name: 'Météo / Weather',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
    });
  }
}
