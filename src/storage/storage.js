import AsyncStorage from '@react-native-async-storage/async-storage';
import { PROFILE_PIC_STORAGE_KEY, USERNAME_STORAGE_KEY } from '../constants/profileStorageKeys';

const HISTORY_KEY = 'agrismart_history_v1';
const GUIDES_KEY = 'agrismart_guides_v1';
export const LANGUAGE_KEY = 'agrismart_language_v1';
const TOKEN_KEY = 'agrismart_auth_token_v1';
const FARM_KEY = 'agrismart_farm_v1';
const JOURNAL_KEY = 'agrismart_journal_v1';
const FORECAST_KEY = 'agrismart_forecast_v1';
const TASKS_KEY = 'agrismart_tasks_v1';

/** JSON read that survives a corrupted or partial write instead of crashing startup. */
async function readJson(key, fallback) {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** Diagnoses. Same key as before the notebook existed, so existing history carries over. */
export async function getHistory() {
  const items = await readJson(HISTORY_KEY, []);
  return Array.isArray(items) ? items : [];
}

export async function saveHistory(items) {
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(items));
}

export async function addHistoryItem(item) {
  const items = await getHistory();
  const next = [item, ...items];
  await saveHistory(next);
  return next;
}

export async function removeHistoryItem(id) {
  const items = await getHistory();
  if (id == null) return items;
  const target = String(id);
  const next = items.filter((entry) => String(entry?.id ?? '') !== target);
  await saveHistory(next);
  return next;
}

export async function clearHistory() {
  await saveHistory([]);
}

/** Patch one diagnosis by id (feedback, sync state). Returns the new list. */
export async function updateHistoryItem(id, patch) {
  const items = await getHistory();
  const target = String(id);
  const next = items.map((entry) => (String(entry?.id ?? '') === target ? { ...entry, ...patch } : entry));
  await saveHistory(next);
  return next;
}

export async function getGuides() {
  return readJson(GUIDES_KEY, null);
}

// ---------------------------------------------------------------- farm & notebook

/** { governorateId, lat, lon, source: 'gps'|'governorate', crops: [], irrigated } or null. */
export async function getFarm() {
  return readJson(FARM_KEY, null);
}

export async function saveFarm(farm) {
  await AsyncStorage.setItem(FARM_KEY, JSON.stringify(farm));
}

/** Farm activities (irrigation, treatment, …). Diagnoses live in history. */
export async function getJournal() {
  const items = await readJson(JOURNAL_KEY, []);
  return Array.isArray(items) ? items : [];
}

export async function saveJournal(items) {
  await AsyncStorage.setItem(JOURNAL_KEY, JSON.stringify(items));
}

/** Last good forecast, so Today still works offline. { key, forecast }. */
export async function getCachedForecast() {
  return readJson(FORECAST_KEY, null);
}

export async function saveCachedForecast(entry) {
  await AsyncStorage.setItem(FORECAST_KEY, JSON.stringify(entry));
}

export async function saveGuides(items) {
  await AsyncStorage.setItem(GUIDES_KEY, JSON.stringify(items));
}

/** Arabic by default for new installs; a saved choice always wins. */
export async function getLanguage() {
  const raw = await AsyncStorage.getItem(LANGUAGE_KEY);
  return raw === 'fr' || raw === 'ar' ? raw : 'ar';
}

export async function saveLanguage(language) {
  await AsyncStorage.setItem(LANGUAGE_KEY, language);
}

export async function getAuthToken() {
  return AsyncStorage.getItem(TOKEN_KEY);
}

export async function saveAuthToken(token) {
  if (!token) {
    await AsyncStorage.removeItem(TOKEN_KEY);
    return;
  }
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

export async function getStoredProfileUsername() {
  const raw = await AsyncStorage.getItem(USERNAME_STORAGE_KEY);
  return typeof raw === 'string' ? raw.trim() : '';
}

export async function saveStoredProfileUsername(username) {
  const s = typeof username === 'string' ? username.trim() : '';
  if (!s) {
    await AsyncStorage.removeItem(USERNAME_STORAGE_KEY);
    return;
  }
  await AsyncStorage.setItem(USERNAME_STORAGE_KEY, s);
}

export async function clearStoredProfile() {
  await AsyncStorage.multiRemove([USERNAME_STORAGE_KEY, PROFILE_PIC_STORAGE_KEY]);
}

/** Farm tasks / reminders (device only). */
// Satellite field checks: { id, at, point, crop, satellite_observation, ai_diagnosis,
// farmer_confirmation } — three kinds of evidence kept apart (agri/satellite.js).
const FIELD_CHECKS_KEY = 'agrismart_field_checks_v1';

export async function getFieldChecks() {
  const items = await readJson(FIELD_CHECKS_KEY, []);
  return Array.isArray(items) ? items : [];
}

export async function saveFieldChecks(items) {
  await AsyncStorage.setItem(FIELD_CHECKS_KEY, JSON.stringify(items.slice(0, 200)));
}

// Diagnoses deleted here that still have to leave the account, per account
// ({ [username]: { ids, all } }) — see queueDeletion in agri/notebook.js.
const DELETIONS_KEY = 'agrismart_report_deletions_v1';

export async function getReportDeletions() {
  const m = await readJson(DELETIONS_KEY, {});
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

export async function saveReportDeletions(map) {
  await AsyncStorage.setItem(DELETIONS_KEY, JSON.stringify(map));
}

export async function getTasks() {
  const items = await readJson(TASKS_KEY, []);
  return Array.isArray(items) ? items : [];
}

export async function saveTasks(items) {
  await AsyncStorage.setItem(TASKS_KEY, JSON.stringify(items));
}
