import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import {
  WEATHER_COORDS_CACHE_KEY,
  WEATHER_LAST_STATE_KEY,
  WEATHER_UI_CACHE_KEY,
  WEATHER_BG_USER_OPT_OUT_KEY,
} from '../constants/weatherKeys';
import { LANGUAGE_KEY } from '../storage/storage';
import { WEATHER_NOTIFICATION_CHANNEL_ID } from './weatherNotifications';
import { t } from '../i18n/strings';
import { buildFarmerAlerts, normalizeSnapshot } from './weatherAlerts';
import { fetchCurrentAndForecastByCoords, pickDailyForecastSamples } from './weatherService';

const WEATHER_BG_DISABLED_KEY = 'agrismart_weather_bg_disabled_v1';

export async function isWeatherBackgroundDisabledAsync() {
  const v = await AsyncStorage.getItem(WEATHER_BG_DISABLED_KEY);
  return v === '1';
}

export async function setWeatherBackgroundDisabledAsync(disabled) {
  if (disabled) await AsyncStorage.setItem(WEATHER_BG_DISABLED_KEY, '1');
  else await AsyncStorage.removeItem(WEATHER_BG_DISABLED_KEY);
}

export async function isWeatherBgUserOptOutAsync() {
  const v = await AsyncStorage.getItem(WEATHER_BG_USER_OPT_OUT_KEY);
  return v === '1';
}

export async function setWeatherBgUserOptOutAsync(optOut) {
  if (optOut) await AsyncStorage.setItem(WEATHER_BG_USER_OPT_OUT_KEY, '1');
  else await AsyncStorage.removeItem(WEATHER_BG_USER_OPT_OUT_KEY);
}

async function isWeatherBackgroundMutedAsync() {
  if (await isWeatherBackgroundDisabledAsync()) return true;
  if (await isWeatherBgUserOptOutAsync()) return true;
  return false;
}

async function resolveLanguage(languageHint) {
  if (languageHint === 'ar' || languageHint === 'fr') return languageHint;
  const raw = await AsyncStorage.getItem(LANGUAGE_KEY);
  return raw === 'ar' ? 'ar' : 'fr';
}

async function readCoordsFallback() {
  const raw = await AsyncStorage.getItem(WEATHER_COORDS_CACHE_KEY);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    const lat = Number(p.lat);
    const lon = Number(p.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  } catch {
    /* ignore */
  }
  return null;
}

function parseStoredSnapshot(raw) {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    if (typeof o.main === 'string' && typeof o.temp === 'number') {
      return {
        main: o.main,
        icon: typeof o.icon === 'string' ? o.icon : '',
        temp: Number(o.temp),
        windMs: typeof o.windMs === 'number' ? Number(o.windMs) : 0,
        cityName: typeof o.cityName === 'string' ? o.cityName : '',
        id: typeof o.id === 'number' ? o.id : null,
        ts: typeof o.ts === 'number' ? o.ts : Date.now(),
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Refresh weather snapshot, optionally push farmer alerts vs last persisted state,
 * persist last state & UI payload. Safe to call from UI or TaskManager worker.
 *
 * @param {{ skipAlerts?: boolean; languageHint?: 'fr' | 'ar' }} opts
 */
export async function runWeatherPollOnce(opts = {}) {
  const language = await resolveLanguage(opts.languageHint);
  const coords = await readCoordsFallback();
  if (!coords) return { ok: false, reason: 'no_coords' };

  const { skipAlerts } = opts;
  const bgOff = skipAlerts ? true : await isWeatherBackgroundMutedAsync();

  const { current, forecast } = await fetchCurrentAndForecastByCoords({
    lat: coords.lat,
    lon: coords.lon,
    language,
  });

  const snap = normalizeSnapshot(current);
  const tzOffsetSec =
    typeof forecast?.city?.timezone === 'number'
      ? forecast.city.timezone
      : typeof current?.timezone === 'number'
        ? current.timezone
        : 0;
  const daily = pickDailyForecastSamples(forecast.list, 3, tzOffsetSec);

  const uiPayload = {
    current,
    forecast: { list: daily },
    language,
    timezone: tzOffsetSec,
    updatedAt: Date.now(),
  };
  await AsyncStorage.setItem(WEATHER_UI_CACHE_KEY, JSON.stringify(uiPayload));

  const prevRaw = await AsyncStorage.getItem(WEATHER_LAST_STATE_KEY);
  const prev = parseStoredSnapshot(prevRaw);

  if (!skipAlerts && !bgOff && prev && Platform.OS !== 'web') {
    const alertKeys = buildFarmerAlerts(prev, snap);
    if (alertKeys.length > 0) {
      const summary = alertKeys.map((k) => t(language, k)).join('\n');
      await Notifications.scheduleNotificationAsync({
        content: {
          title: t(language, 'weatherAlertTitle'),
          body: summary,
          data: { type: 'weather', keys: alertKeys },
          android: {
            channelId: WEATHER_NOTIFICATION_CHANNEL_ID,
          },
        },
        trigger: null,
      });
    }
  }

  await AsyncStorage.setItem(WEATHER_LAST_STATE_KEY, JSON.stringify(snap));
  return { ok: true };
}
