import Constants from 'expo-constants';

/**
 * API_BASE_URL resolution order:
 *   1. `extra.apiBaseUrl` from app.json  (used in production / APK builds)
 *   2. `EXPO_PUBLIC_API_BASE_URL` env var (optional override for local dev)
 *   3. Localhost fallback                (Expo Go on the same machine)
 *
 * For dev on a physical phone via Expo Go, set `extra.apiBaseUrl`
 * in app.json to your PC's LAN IP, e.g. http://192.168.0.111:4000
 */
const fromExtra = Constants.expoConfig?.extra?.apiBaseUrl;
const fromEnv = process.env.EXPO_PUBLIC_API_BASE_URL;

export const API_BASE_URL = fromExtra || fromEnv || 'http://localhost:4000';

const owmFromExtra = Constants.expoConfig?.extra?.openWeatherMapApiKey;
const owmFromEnv =
  process.env.EXPO_PUBLIC_OPENWEATHERMAP_API_KEY || process.env.OPENWEATHERMAP_API_KEY;

/** OpenWeatherMap key from app.config extra (preferred) or env — never inline in source. */
export const OPEN_WEATHER_MAP_API_KEY = owmFromExtra || owmFromEnv || '';

