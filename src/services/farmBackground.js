import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { registerWeatherBackgroundFetchAsync, unregisterWeatherBackgroundFetchAsync } from './weatherBackgroundRegister';
import { isWeatherBgUserOptOutAsync, runWeatherPollOnce, setWeatherBackgroundDisabledAsync } from './weatherPoll';

/**
 * Arm the background weather alerts (weatherPoll.js) for the saved farm. They read the
 * farm's own coordinates, so no location permission is needed and the farm stays
 * watched while the farmer is in town. Needs notification permission (asked only when
 * `askPermission`, i.e. when the farmer saves the farm or switches alerts on) and
 * respects the opt-out in Settings.
 *
 * When armed by the farmer, one check runs straight away so a frost tomorrow is not
 * left waiting for the first background slot.
 */
export async function applyFarmToBackgroundWeather(farm, { askPermission = true } = {}) {
  if (!farm || Platform.OS === 'web') return { armed: false, reason: 'unsupported' };

  let granted = (await Notifications.getPermissionsAsync()).status === Notifications.PermissionStatus.GRANTED;
  if (!granted && askPermission) {
    granted = (await Notifications.requestPermissionsAsync()).status === Notifications.PermissionStatus.GRANTED;
  }
  if (!granted) {
    await setWeatherBackgroundDisabledAsync(true);
    await unregisterWeatherBackgroundFetchAsync();
    return { armed: false, reason: 'no_notification_permission' };
  }

  if (await isWeatherBgUserOptOutAsync()) {
    await unregisterWeatherBackgroundFetchAsync();
    return { armed: false, reason: 'opted_out' };
  }

  await setWeatherBackgroundDisabledAsync(false);
  await registerWeatherBackgroundFetchAsync();
  if (askPermission) runWeatherPollOnce().catch(() => {});
  return { armed: true };
}
