import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';
import { API_BASE_URL } from '../config';

/**
 * Satellite check of the farm (GET /api/satellite/report). A first report reads years
 * of Sentinel-2 dates on the server and can take up to a minute; the server keeps it
 * for hours and the phone keeps the last one, shown when there is no signal.
 */
// one saved report per place (the farm, the example), so one doesn't replace the other
const KEY = (id) => `agrismart_satellite_v1:${id}`;

export async function getSatelliteReport({ lat, lon }) {
  const id = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  try {
    const { data } = await api.get('/api/satellite/report', { params: { lat, lon }, timeout: 120000 });
    AsyncStorage.setItem(KEY(id), JSON.stringify({ id, report: data })).catch(() => {});
    return { report: data, stale: false };
  } catch (error) {
    try {
      const saved = JSON.parse((await AsyncStorage.getItem(KEY(id))) || 'null');
      if (saved?.id === id && saved.report) return { report: saved.report, stale: true };
    } catch {
      /* unreadable: fall through */
    }
    throw error;
  }
}

/** A Sentinel-2 picture of the farm's square: kind 'visual' (true colour) or 'ndvi'. */
export function satelliteImageUrl({ item, kind, lat, lon }) {
  const q = `item=${encodeURIComponent(item)}&kind=${kind}&lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
  return `${API_BASE_URL}/api/satellite/image?${q}`;
}
