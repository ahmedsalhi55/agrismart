import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { WEATHER_ALERT_LEDGER_KEY, WEATHER_BG_USER_OPT_OUT_KEY, LEGACY_WEATHER_KEYS } from '../constants/weatherKeys';
import { getFarm, getLanguage } from '../storage/storage';
import { WEATHER_NOTIFICATION_CHANNEL_ID } from './weatherNotifications';
import { getFarmForecast } from './farmForecast';
import { buildInsights, tunisNow } from '../agri/engine';
import { pickAlerts } from '../agri/alerts';
import { insightCopy } from '../components/insightCopy';
import { t, tf } from '../i18n/strings';

/**
 * Background weather alerts for the farm (run by tasks/weatherBackgroundTask.js about
 * every 30 minutes, and once when alerts are switched on).
 *
 * Same source and rules as the Today screen: the Open-Meteo forecast for the saved
 * farm (getFarmForecast — no API key, and it refreshes Today's offline cache) and the
 * engine's insights. src/agri/alerts.js picks what deserves a notification — frost,
 * heat, strong wind, late blight, in the next 3 days — and sends each one once.
 *
 * Replaces the old OpenWeatherMap poll, which needed a key that was never configured
 * (so alerts never ran) and only reacted to the weather already happening.
 */

const WEATHER_BG_DISABLED_KEY = 'agrismart_weather_bg_disabled_v1';

export async function isWeatherBackgroundDisabledAsync() {
  return (await AsyncStorage.getItem(WEATHER_BG_DISABLED_KEY)) === '1';
}

export async function setWeatherBackgroundDisabledAsync(disabled) {
  if (disabled) await AsyncStorage.setItem(WEATHER_BG_DISABLED_KEY, '1');
  else await AsyncStorage.removeItem(WEATHER_BG_DISABLED_KEY);
}

export async function isWeatherBgUserOptOutAsync() {
  return (await AsyncStorage.getItem(WEATHER_BG_USER_OPT_OUT_KEY)) === '1';
}

export async function setWeatherBgUserOptOutAsync(optOut) {
  if (optOut) await AsyncStorage.setItem(WEATHER_BG_USER_OPT_OUT_KEY, '1');
  else await AsyncStorage.removeItem(WEATHER_BG_USER_OPT_OUT_KEY);
}

async function isMutedAsync() {
  return (await isWeatherBackgroundDisabledAsync()) || (await isWeatherBgUserOptOutAsync());
}

async function readLedger() {
  try {
    return JSON.parse((await AsyncStorage.getItem(WEATHER_ALERT_LEDGER_KEY)) || 'null');
  } catch {
    return null;
  }
}

/** One notification: a single alert reads as itself; several are listed by day. */
function notificationContent(alerts, language, today) {
  const lines = alerts.map((a) => {
    const c = insightCopy(a, language, today);
    return { ...c, line: tf(language, 'alert.line', { day: c.day, title: c.title }) };
  });
  if (lines.length === 1) return { title: lines[0].line, body: lines[0].body };
  return { title: t(language, 'weatherAlertTitle'), body: lines.map((l) => l.line).join('\n') };
}

/** @returns {{ ok: boolean, reason?: string, sent?: number }} */
export async function runWeatherPollOnce() {
  if (Platform.OS === 'web') return { ok: false, reason: 'unsupported' };
  AsyncStorage.multiRemove(LEGACY_WEATHER_KEYS).catch(() => {});

  const farm = await getFarm();
  if (!farm || !Number.isFinite(Number(farm.lat)) || !Number.isFinite(Number(farm.lon))) {
    return { ok: false, reason: 'no_farm' };
  }
  if (await isMutedAsync()) return { ok: true, sent: 0 };

  const { forecast, stale } = await getFarmForecast(farm);
  // An old forecast must not raise alarms; the next run will try again.
  if (stale) return { ok: false, reason: 'offline' };

  const now = tunisNow();
  const { send, ledger } = pickAlerts(buildInsights(farm, forecast, now), await readLedger(), now.date);
  if (send.length) {
    const language = await getLanguage();
    await Notifications.scheduleNotificationAsync({
      content: {
        ...notificationContent(send, language, now.date),
        data: { type: 'weather', ids: send.map((a) => a.id) },
      },
      // "now"; on Android the channel goes in the trigger (content.android is ignored)
      trigger: Platform.OS === 'android' ? { channelId: WEATHER_NOTIFICATION_CHANNEL_ID } : null,
    });
  }
  await AsyncStorage.setItem(WEATHER_ALERT_LEDGER_KEY, JSON.stringify(ledger));
  return { ok: true, sent: send.length };
}
