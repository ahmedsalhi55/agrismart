/**
 * "Use my current location" for the farm profile.
 *
 * Before: one getCurrentPositionAsync() with no time limit. Indoors or with a weak
 * GPS fix it never answered, so the button spun on "locating…" forever; with the
 * phone's location switched off, or the permission refused for good, every press
 * failed with the same vague message and no way forward.
 *
 * Now, in order:
 *   1. permission — ask; if refused for good, say so (the screen offers Settings);
 *   2. location switched on? — on Android, show the system "turn on location" prompt;
 *   3. a recent position the phone already has (instant, good enough: we need the
 *      governorate and a weather point, not metres);
 *   4. a fresh fix with a time limit, then a coarser one (network/cell) — never hangs;
 *   5. sanity: a point far outside Tunisia is not silently snapped to the nearest
 *      governorate (wrong weather, wrong advice) — the farmer picks from the list.
 *
 * Returns { ok: true, lat, lon, governorate } or { ok: false, reason } where reason is
 * 'denied' | 'blocked' | 'services_off' | 'timeout' | 'outside' | 'unavailable'.
 */
import { Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import { locateGovernorate } from '../agri/governorates';

const RECENT_MS = 20 * 60 * 1000;

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), ms);
    }),
  ]);
}

async function ensurePermission() {
  let p = await Location.getForegroundPermissionsAsync();
  if (p.granted) return 'ok';
  if (p.canAskAgain === false && Platform.OS !== 'web') return 'blocked';
  // a browser prompt the farmer ignores would otherwise wait forever
  p = await withTimeout(Location.requestForegroundPermissionsAsync(), 60000).catch(() => null);
  if (p?.granted) return 'ok';
  return p && p.canAskAgain === false ? 'blocked' : 'denied';
}

async function ensureServices() {
  if (Platform.OS === 'web') return true;
  if (await Location.hasServicesEnabledAsync().catch(() => true)) return true;
  if (Platform.OS === 'android') {
    try {
      await Location.enableNetworkProviderAsync(); // system dialog: "Turn on location?"
      return true;
    } catch {
      return false; // the farmer said no
    }
  }
  return false;
}

async function freshPosition() {
  try {
    return await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 12000);
  } catch {
    // second try: coarse (cell / Wi-Fi) is enough to find a governorate
    return withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Lowest }), 10000);
  }
}

export async function locateFarm() {
  try {
    const perm = await ensurePermission();
    if (perm !== 'ok') return { ok: false, reason: perm };
    if (!(await ensureServices())) return { ok: false, reason: 'services_off' };

    let pos = await Location.getLastKnownPositionAsync({ maxAge: RECENT_MS }).catch(() => null);
    if (!pos) pos = await freshPosition();
    const { latitude: lat, longitude: lon } = pos.coords;
    const found = locateGovernorate(lat, lon);
    if (!found.inTunisia) return { ok: false, reason: 'outside' };
    return { ok: true, lat, lon, governorate: found.governorate };
  } catch (e) {
    return { ok: false, reason: e?.message === 'timeout' ? 'timeout' : 'unavailable' };
  }
}

/** App settings page, where a permanently refused permission can be granted again. */
export function openAppSettings() {
  Linking.openSettings().catch(() => {});
}
