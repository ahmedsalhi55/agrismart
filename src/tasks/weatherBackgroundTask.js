/**
 * IMPORTANT: Imported for side-effects so TaskManager.defineTask runs at startup.
 * Skipped on web (no background fetch).
 *
 * One background slot (about every 30 minutes, when the system allows) does two jobs:
 *   1. weather alerts for the farm (services/weatherPoll.js);
 *   2. photos that waited for signal (services/photoQueue.js) — at most 2 per run, as
 *      the system gives background work little time. The rest go on the next run, or
 *      when the farmer opens the app.
 */
import { Platform } from 'react-native';
import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';

import { WEATHER_BACKGROUND_FETCH_TASK } from '../constants/weatherKeys';
import { runWeatherPollOnce } from '../services/weatherPoll';
import { processPhotoQueue } from '../services/photoQueue';
import { getAuthToken } from '../storage/storage';
import { getShareConsent } from '../services/trainingPhotos';

if (Platform.OS === 'ios' || Platform.OS === 'android') {
  TaskManager.defineTask(WEATHER_BACKGROUND_FETCH_TASK, async () => {
    const [weather, photos] = await Promise.allSettled([
      runWeatherPollOnce(),
      Promise.all([getAuthToken(), getShareConsent()]).then(([authToken, consent]) =>
        processPhotoQueue({ authToken, limit: 2, share: consent === true })
      ),
    ]);
    return weather.status === 'rejected' && photos.status === 'rejected'
      ? BackgroundFetch.BackgroundFetchResult.Failed
      : BackgroundFetch.BackgroundFetchResult.NewData;
  });
}
