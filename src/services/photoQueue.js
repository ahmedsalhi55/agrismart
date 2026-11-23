import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { addHistoryItem, getLanguage } from '../storage/storage';
import { diagnosePhoto } from './diagnose';
import { WEATHER_NOTIFICATION_CHANNEL_ID } from './weatherNotifications';
import { analysisFailure } from '../utils/analysisErrors';
import { addToQueue, markBadPhoto, markTried, queueNotice, removeFromQueue, waitingItems } from '../agri/queue';
import { newLocalId } from '../agri/notebook';
import { t, tf } from '../i18n/strings';

/**
 * Photos taken in a field without signal (or while the service was down) are not
 * lost: they wait on the phone and are analysed by themselves later, then land in
 * the notebook like any diagnosis, with one notification.
 *
 * Runs from the app (on start, on returning to the app, every minute while photos
 * wait — see AppContext) and from the background task (tasks/weatherBackgroundTask.js)
 * when alerts are on. One run at a time.
 *
 * Storage: the list under QUEUE_KEY; each photo's base64 (≈50 KB after
 * prepareImageForUpload) under its own key, so no single AsyncStorage row grows large.
 */
const QUEUE_KEY = 'agrismart_photo_queue_v1';
const IMAGE_KEY = (id) => `agrismart_photo_queue_img_${id}`;

export async function getQueue() {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/**
 * Every change to the list goes through here, one at a time, reading the stored list
 * fresh: a photo queued while a run is checking another one must not be overwritten
 * by the run's own save.
 */
let lastChange = Promise.resolve();
function changeQueue(fn) {
  const run = lastChange.then(async () => {
    const queue = fn(await getQueue());
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    return queue;
  });
  lastChange = run.catch(() => {});
  return run;
}

/** @returns {{ ok: true, item } | { ok: false, reason: 'full' }} */
export async function queuePhoto({ image, crop }) {
  const item = { id: newLocalId('photo'), takenAt: new Date().toISOString(), crop: crop || null, imageUri: image.uri };
  // The photo data first: a run that sees the entry must find its photo.
  await AsyncStorage.setItem(IMAGE_KEY(item.id), image.base64);
  let ok = false;
  await changeQueue((queue) => {
    const r = addToQueue(queue, item);
    ok = r.ok;
    return r.queue;
  });
  if (!ok) {
    await AsyncStorage.removeItem(IMAGE_KEY(item.id));
    return { ok: false, reason: 'full' };
  }
  return { ok: true, item };
}

export async function removeQueuedPhoto(id) {
  await AsyncStorage.removeItem(IMAGE_KEY(id));
  return changeQueue((queue) => removeFromQueue(queue, id));
}

async function notify(doneCount, badCount) {
  const notice = queueNotice(doneCount, badCount);
  if (!notice || Platform.OS === 'web') return;
  try {
    const language = await getLanguage();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: tf(language, notice.titleKey, notice.params),
        body: notice.bodyKeys.map((k) => t(language, k)).join('\n'),
        data: { type: 'photo_queue' },
      },
      trigger: Platform.OS === 'android' ? { channelId: WEATHER_NOTIFICATION_CHANNEL_ID } : null,
    });
  } catch {
    /* no notification permission: the results are in the notebook anyway */
  }
}

let running = false;

/**
 * Analyse waiting photos, oldest first. Stops at the first photo that can't be sent
 * (no signal, service down, guest limit) — the rest would fail the same way.
 *
 * @param limit  at most this many photos per run (the background task has little time)
 * @returns {{ done: number, bad: number, stopped: string|null }}
 */
export async function processPhotoQueue({ authToken = null, limit = Infinity, share = false } = {}) {
  if (running) return { done: 0, bad: 0, stopped: 'running' };
  running = true;
  let done = 0;
  let bad = 0;
  let stopped = null;
  try {
    for (const item of waitingItems(await getQueue()).slice(0, limit)) {
      const base64 = await AsyncStorage.getItem(IMAGE_KEY(item.id));
      if (!base64) {
        // removed by the farmer meanwhile (or its data lost): nothing to analyse
        await changeQueue((queue) => removeFromQueue(queue, item.id));
        continue;
      }
      try {
        const diagnosis = await diagnosePhoto({
          image: { uri: item.imageUri, base64, mimeType: 'image/jpeg' },
          crop: item.crop,
          authToken,
          takenAt: item.takenAt,
          share,
        });
        await addHistoryItem({ ...diagnosis, syncState: authToken ? 'pending' : 'local' });
        await changeQueue((queue) => removeFromQueue(queue, item.id));
        await AsyncStorage.removeItem(IMAGE_KEY(item.id));
        done += 1;
      } catch (error) {
        const failure = analysisFailure(error);
        if (failure.kind === 'photo') {
          // The server saw it and said no: retrying won't help. Keep the entry so the
          // farmer learns what to do; the image data is no longer needed.
          await changeQueue((queue) => markBadPhoto(queue, item.id, failure.reason));
          await AsyncStorage.removeItem(IMAGE_KEY(item.id));
          bad += 1;
        } else {
          await changeQueue((queue) => markTried(queue, item.id));
          stopped = failure.kind;
        }
      }
      // The list is saved after every photo: if the system stops us, nothing is
      // analysed twice.
      if (stopped) break;
    }
  } finally {
    running = false;
  }
  await notify(done, bad);
  return { done, bad, stopped };
}
