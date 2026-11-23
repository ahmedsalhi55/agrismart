import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

/**
 * Sharing photos to retrain the model — only with the farmer's yes.
 *
 * Asked once (spoken) before the first analysis, changeable in Settings. With a yes,
 * each analysis asks the server to keep the photo (no name, no location: the server
 * strips image metadata, backend/src/services/trainingPhotos.js) and returns
 * { id, token } for it. The phone keeps those, so it can add the farmer's feedback
 * ("right / wrong") as a training label and delete every shared photo if the farmer
 * changes their mind. There is no account behind this: the token is the proof.
 */
const CONSENT_KEY = 'agrismart_share_photos_v1';
const SHARED_KEY = 'agrismart_shared_photos_v1';

const validTraining = (t) => t && /^[0-9a-f]{32}$/.test(String(t.id)) && /^[0-9a-f]{48}$/.test(String(t.token));

/** true (yes), false (no) or null (not asked yet). */
export async function getShareConsent() {
  try {
    const v = await AsyncStorage.getItem(CONSENT_KEY);
    return v === 'yes' ? true : v === 'no' ? false : null;
  } catch {
    return null;
  }
}

export async function saveShareConsent(yes) {
  await AsyncStorage.setItem(CONSENT_KEY, yes ? 'yes' : 'no');
}

async function readShared() {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(SHARED_KEY)) || '[]');
    return Array.isArray(list) ? list.filter(validTraining) : [];
  } catch {
    return [];
  }
}

/** Remember a photo the server kept (from a result or a refusal). */
export async function rememberShared(training) {
  if (!validTraining(training)) return;
  const list = await readShared();
  if (list.some((x) => x.id === training.id)) return;
  await AsyncStorage.setItem(SHARED_KEY, JSON.stringify([...list, { id: training.id, token: training.token }]));
}

/** The farmer's verdict on a shared photo's result. Best effort: offline, it is skipped. */
export async function sendTrainingFeedback(training, feedback) {
  if (!validTraining(training)) return false;
  try {
    await api.put(`/api/ai/training-photos/${training.id}`, { token: training.token, feedback }, { timeout: 15000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Consent withdrawn: delete every photo this phone shared. Photos the server no longer
 * has (404) count as gone; others stay listed for the next try.
 * @returns {Promise<{ deleted: number, left: number }>}
 */
export async function deleteSharedPhotos() {
  const list = await readShared();
  const left = [];
  let deleted = 0;
  for (const item of list) {
    try {
      await api.delete(`/api/ai/training-photos/${item.id}`, { data: { token: item.token }, timeout: 15000 });
      deleted += 1;
    } catch (err) {
      if (err?.response?.status === 404) deleted += 1;
      else left.push(item);
    }
  }
  await AsyncStorage.setItem(SHARED_KEY, JSON.stringify(left));
  return { deleted, left: left.length };
}
