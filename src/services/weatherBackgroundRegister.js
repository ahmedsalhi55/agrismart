import { Platform } from 'react-native';
import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import {
  WEATHER_BACKGROUND_FETCH_TASK,
  WEATHER_BACKGROUND_INTERVAL_SEC,
} from '../constants/weatherKeys';

export async function registerWeatherBackgroundFetchAsync() {
  if (Platform.OS === 'web') return;

  try {
    const registered = await TaskManager.isTaskRegisteredAsync(WEATHER_BACKGROUND_FETCH_TASK);
    if (!registered) {
      await BackgroundFetch.registerTaskAsync(WEATHER_BACKGROUND_FETCH_TASK, {
        minimumInterval: WEATHER_BACKGROUND_INTERVAL_SEC,
        stopOnTerminate: false,
        startOnBoot: true,
      });
    }
  } catch {
    /* permission / platform restriction */
  }
}

export async function unregisterWeatherBackgroundFetchAsync() {
  if (Platform.OS === 'web') return;
  try {
    await BackgroundFetch.unregisterTaskAsync(WEATHER_BACKGROUND_FETCH_TASK);
  } catch {
    /* noop */
  }
}
