import { buildOpenMeteoUrl, normalizeOpenMeteo } from '../agri/engine';
import { getCachedForecast, saveCachedForecast } from '../storage/storage';

/**
 * Forecast for the farm, from Open-Meteo (no API key; free for non-commercial use —
 * a commercial launch needs their paid API plan, see the vault decision record).
 *
 * Offline-first: a forecast younger than FRESH_MS is served from storage without a
 * request; when the network fails, the last good forecast is returned with
 * `stale: true` so the Today screen keeps working in the field.
 */
const FRESH_MS = 3 * 60 * 60 * 1000;
const TIMEOUT_MS = 15000;

const placeKey = (farm) => `${Number(farm.lat).toFixed(2)},${Number(farm.lon).toFixed(2)}`;

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** @returns {{ forecast, stale: boolean, fromCache: boolean }} */
export async function getFarmForecast(farm, { force = false } = {}) {
  if (!farm || !Number.isFinite(Number(farm.lat)) || !Number.isFinite(Number(farm.lon))) {
    throw new Error('FARM_LOCATION_MISSING');
  }
  const key = placeKey(farm);
  const cached = await getCachedForecast();
  const cachedHere = cached?.key === key ? cached.forecast : null;

  if (!force && cachedHere && Date.now() - cachedHere.fetchedAt < FRESH_MS) {
    return { forecast: cachedHere, stale: false, fromCache: true };
  }

  try {
    const json = await fetchWithTimeout(buildOpenMeteoUrl(farm.lat, farm.lon));
    const forecast = normalizeOpenMeteo(json, Date.now());
    if (!forecast.days.length) throw new Error('EMPTY_FORECAST');
    await saveCachedForecast({ key, forecast });
    return { forecast, stale: false, fromCache: false };
  } catch (err) {
    if (cachedHere) return { forecast: cachedHere, stale: true, fromCache: true };
    throw err;
  }
}
