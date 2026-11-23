import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { api } from './api';

/**
 * Server push for news (2026-11-19): AgriSmart announcements, and at most one news
 * message a day (~18:00). The phone gives the server its Expo push token
 * (POST /api/push/devices) with the app language — nothing else: no account, no place.
 *
 * On by default once notifications are allowed (the app asks at start, for weather
 * alerts); the farmer can turn it off in Settings, which removes the token from the
 * server (retried on the next start if there was no signal).
 *
 * Push needs a real build (development build or store app): Expo Go no longer
 * receives remote notifications on Android, and web has none.
 */
export const NEWS_CHANNEL_ID = 'news';
const PREF_KEY = 'agrismart_news_push_v1'; // 'on' | 'off' (absent = on)
const REG_KEY = 'agrismart_news_push_reg_v1'; // { token, language, day } last sent to the server

export const pushSupported = () => Platform.OS === 'android' || Platform.OS === 'ios';

export async function getNewsPushPref() {
  return (await AsyncStorage.getItem(PREF_KEY).catch(() => null)) !== 'off';
}

async function readReg() {
  try {
    return JSON.parse((await AsyncStorage.getItem(REG_KEY)) || 'null');
  } catch {
    return null;
  }
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(NEWS_CHANNEL_ID, {
    name: 'أخبار / Actualités',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

async function expoToken() {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  return data;
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Bring the server in line with the farmer's choice. Called on start and when the
 * language changes; never asks for permission. Re-sends at most once a day.
 * @returns {{ status: 'on'|'off'|'denied'|'unsupported' }}
 */
export async function syncNewsPush(language) {
  if (!pushSupported()) return { status: 'unsupported' };
  const reg = await readReg();
  if (!(await getNewsPushPref())) {
    if (reg?.token) {
      await api.post('/api/push/devices/remove', { token: reg.token }, { timeout: 20000 });
      await AsyncStorage.removeItem(REG_KEY);
    }
    return { status: 'off' };
  }
  const perm = await Notifications.getPermissionsAsync();
  if (perm.status !== 'granted') return { status: 'denied' };
  await ensureChannel();
  const token = await expoToken();
  const lang = language === 'fr' ? 'fr' : 'ar';
  if (reg && reg.token === token && reg.language === lang && reg.day === today()) return { status: 'on' };
  await api.post('/api/push/devices', { token, language: lang, platform: Platform.OS }, { timeout: 20000 });
  await AsyncStorage.setItem(REG_KEY, JSON.stringify({ token, language: lang, day: today() }));
  return { status: 'on' };
}

/** The Settings switch. Turning it on may ask for notification permission. */
export async function setNewsPush(on, language) {
  await AsyncStorage.setItem(PREF_KEY, on ? 'on' : 'off');
  if (!pushSupported()) return { status: 'unsupported' };
  if (on) {
    let perm = await Notifications.getPermissionsAsync();
    if (perm.status !== 'granted' && perm.canAskAgain !== false) perm = await Notifications.requestPermissionsAsync();
    if (perm.status !== 'granted') return { status: 'denied' };
    await AsyncStorage.removeItem(REG_KEY);
  }
  return syncNewsPush(language).catch(() => ({ status: on ? 'on' : 'off' }));
}

// ------------------------------------------------------------------ taps

/*
 * A tap on a news notification opens the News screen. It can arrive before the
 * navigator is past the splash (cold start), so it is kept as "pending" and the Today
 * tab opens it when it is first shown.
 */
let pendingOpen = false;

export function consumePendingNewsOpen() {
  const p = pendingOpen;
  pendingOpen = false;
  return p;
}

const BEFORE_TABS = new Set(['SplashAnimation', 'Onboarding']);

/** Listen for taps; returns an unsubscribe function. `navRef` is the navigation container ref. */
export function listenForNewsTaps(navRef) {
  if (!pushSupported()) return () => {};
  const open = (response) => {
    if (response?.notification?.request?.content?.data?.type !== 'news') return;
    const route = navRef.isReady() ? navRef.getCurrentRoute()?.name : null;
    if (route && !BEFORE_TABS.has(route)) navRef.navigate('News');
    else pendingOpen = true;
  };
  Notifications.getLastNotificationResponseAsync()
    .then((r) => r && open(r))
    .catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(open);
  return () => sub.remove();
}
