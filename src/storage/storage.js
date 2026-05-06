import AsyncStorage from '@react-native-async-storage/async-storage';
import { PROFILE_PIC_STORAGE_KEY, USERNAME_STORAGE_KEY } from '../constants/profileStorageKeys';

const HISTORY_KEY = 'agrismart_history_v1';
const GUIDES_KEY = 'agrismart_guides_v1';
export const LANGUAGE_KEY = 'agrismart_language_v1';
const TOKEN_KEY = 'agrismart_auth_token_v1';

export async function getHistory() {
  const raw = await AsyncStorage.getItem(HISTORY_KEY);
  return raw ? JSON.parse(raw) : [];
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

export async function getGuides() {
  const raw = await AsyncStorage.getItem(GUIDES_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function saveGuides(items) {
  await AsyncStorage.setItem(GUIDES_KEY, JSON.stringify(items));
}

export async function getLanguage() {
  const raw = await AsyncStorage.getItem(LANGUAGE_KEY);
  return raw || 'fr';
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
