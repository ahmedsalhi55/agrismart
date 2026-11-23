import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { WEATHER_NOTIFICATION_CHANNEL_ID } from './weatherNotifications';

/**
 * Phone notification for a task at 08:00 local time on its due date. Web has no
 * reliable scheduled notifications, so tasks there live in the app only.
 * Returns the notification id, or null when not scheduled (web, past date, no
 * permission) — the task still exists either way.
 */
export async function scheduleTaskReminder(task) {
  if (Platform.OS === 'web') return null;
  const [y, m, d] = task.due.split('-').map(Number);
  const when = new Date(y, m - 1, d, 8, 0, 0);
  if (when.getTime() <= Date.now()) return null;
  try {
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== Notifications.PermissionStatus.GRANTED) {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== Notifications.PermissionStatus.GRANTED) return null;
    return await Notifications.scheduleNotificationAsync({
      content: { title: 'AgriSmart', body: task.title },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: WEATHER_NOTIFICATION_CHANNEL_ID },
    });
  } catch {
    return null;
  }
}

export async function cancelTaskReminder(notificationId) {
  if (!notificationId || Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    /* already fired or gone */
  }
}
