/**
 * IMPORTANT: Imported for side-effects so TaskManager.defineTask runs at startup.
 * Skipped on web (no background fetch).
 */
import { Platform } from 'react-native';
import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';

import { WEATHER_BACKGROUND_FETCH_TASK } from '../constants/weatherKeys';
import { runWeatherPollOnce } from '../services/weatherPoll';

if (Platform.OS === 'ios' || Platform.OS === 'android') {
  TaskManager.defineTask(WEATHER_BACKGROUND_FETCH_TASK, async () => {
    try {
      await runWeatherPollOnce({});
      return BackgroundFetch.BackgroundFetchResult.NewData;
    } catch {
      return BackgroundFetch.BackgroundFetchResult.Failed;
    }
  });
}
