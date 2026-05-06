import { OPEN_WEATHER_MAP_API_KEY } from '../config';

const CURRENT_URL = 'https://api.openweathermap.org/data/2.5/weather';
const FORECAST_URL = 'https://api.openweathermap.org/data/2.5/forecast';

function owmLang(appLanguage) {
  return appLanguage === 'ar' ? 'ar' : 'fr';
}

function params(appId, extras) {
  const q = new URLSearchParams({
    appid: appId,
    units: 'metric',
    ...extras,
  });
  return q.toString();
}

/**
 * Fetch current weather + 5-day / 3-hour forecast from OpenWeatherMap.
 * @param {{ lat: number; lon: number; language?: 'fr' | 'ar' }} opts
 */
export async function fetchCurrentAndForecastByCoords({ lat, lon, language = 'fr' }) {
  const key = OPEN_WEATHER_MAP_API_KEY;
  if (!key) throw Object.assign(new Error('OPENWEATHER_KEY_MISSING'), { code: 'OPENWEATHER_KEY_MISSING' });

  const lang = owmLang(language);
  const base = params(key, { lat: String(lat), lon: String(lon), lang });

  const [curRes, fcRes] = await Promise.all([
    fetch(`${CURRENT_URL}?${base}`),
    fetch(`${FORECAST_URL}?${base}`),
  ]);

  if (!curRes.ok) {
    const t = await curRes.text().catch(() => '');
    throw new Error(`Weather current HTTP ${curRes.status}: ${t.slice(0, 120)}`);
  }
  if (!fcRes.ok) {
    const t = await fcRes.text().catch(() => '');
    throw new Error(`Weather forecast HTTP ${fcRes.status}: ${t.slice(0, 120)}`);
  }

  const current = await curRes.json();
  const forecast = await fcRes.json();
  return { current, forecast };
}

/** @param {number} utcSeconds */
function utcSecondsFromForecastItem(item) {
  if (typeof item.dt === 'number') return item.dt;
  if (typeof item.dt_txt === 'string') {
    const ms = Date.parse(item.dt_txt.replace(' ', 'T') + 'Z');
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
  }
  return null;
}

/**
 * YYYY-MM-DD for the city's local calendar day (OpenWeatherMap `timezone` shift from UTC).
 * @param {number} utcSeconds
 * @param {number} [timezoneShiftSecFromUtc]
 */
export function calendarDayKeyInForecastTimezone(utcSeconds, timezoneShiftSecFromUtc = 0) {
  const shift = Number.isFinite(timezoneShiftSecFromUtc) ? timezoneShiftSecFromUtc : 0;
  const d = new Date(utcSeconds * 1000 + shift * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Pick one forecast sample per calendar day for the next `daysToTake` distinct days after "today" in the API timezone. */
export function pickDailyForecastSamples(forecastList, daysToTake = 3, timezoneShiftSecFromUtc = 0) {
  const list = Array.isArray(forecastList) ? forecastList : [];
  const seenDays = [];
  const out = [];

  const nowSec = Math.floor(Date.now() / 1000);
  const todayKey = calendarDayKeyInForecastTimezone(nowSec, timezoneShiftSecFromUtc);

  for (const item of list) {
    const utcSec = utcSecondsFromForecastItem(item);
    if (utcSec == null) continue;
    const dayKey = calendarDayKeyInForecastTimezone(utcSec, timezoneShiftSecFromUtc);
    if (!dayKey || dayKey <= todayKey) continue;
    if (seenDays.includes(dayKey)) continue;
    seenDays.push(dayKey);
    out.push(item);
    if (out.length >= daysToTake) break;
  }

  return out;
}

/**
 * Locale label for a forecast row using the city's timezone offset from OWM.
 * @param {'fr'|'ar'} appLanguage
 */
export function formatForecastItemDateLabel(appLanguage, item, timezoneShiftSecFromUtc = 0) {
  try {
    const utcSec = utcSecondsFromForecastItem(item);
    if (utcSec == null) return '\u2014';
    const shift = Number.isFinite(timezoneShiftSecFromUtc) ? timezoneShiftSecFromUtc : 0;
    const d = new Date(utcSec * 1000 + shift * 1000);
    const locale = appLanguage === 'ar' ? 'ar-TN' : 'fr-FR';
    return d.toLocaleDateString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  } catch {
    return '\u2014';
  }
}
