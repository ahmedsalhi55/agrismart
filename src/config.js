import Constants from 'expo-constants';

/**
 * API_BASE_URL resolution order:
 *   1. `EXPO_PUBLIC_API_BASE_URL` env var (explicit override — local dev, staging)
 *   2. `extra.apiBaseUrl` from app.json  (the committed default: production)
 *   3. Localhost fallback
 *
 * The env var must win: it was previously checked second, so the committed
 * production URL silently beat a developer's "local" override and test traffic hit
 * production. `.env` is git-ignored, so release builds are unaffected unless their
 * build environment sets the variable on purpose.
 *
 * For a physical phone via Expo Go, set EXPO_PUBLIC_API_BASE_URL to your PC's LAN
 * IP, e.g. http://192.168.0.111:4000
 */
const fromExtra = Constants.expoConfig?.extra?.apiBaseUrl;
const fromEnv = process.env.EXPO_PUBLIC_API_BASE_URL;

export const API_BASE_URL = fromEnv || fromExtra || 'http://localhost:4000';
