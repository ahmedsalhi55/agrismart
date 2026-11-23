import express from 'express';
import { ITEM_RE, inTunisia, satelliteImage, satelliteReport } from '../services/satellite.js';

const router = express.Router();

/**
 * Satellite check of a farm (services/satellite.js). Public, no account — the app's
 * farm point is sent, nothing else. Tunisia only; answers cached (imagery changes every
 * few days, a report is valid for hours).
 *
 *   GET /api/satellite/report?lat=&lon=[&date=YYYY-MM-DD]
 *       → { point, date, radiusM, series, current, years, verdict, image, method }
 *   GET /api/satellite/image?item=&kind=visual|ndvi&lat=&lon=   → image/png
 *
 * 400 bad input · 503 imagery service unavailable (the app keeps its last report).
 */
const REPORT_TTL = 12 * 3600 * 1000;
const reports = new Map(); // key → { at, value }
const inflight = new Map();
const images = new Map(); // key → Buffer
let imageBytes = 0;
const IMAGE_MAX_BYTES = 30 * 1024 * 1024;

const num = (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
const today = () => new Date().toISOString().slice(0, 10);

function point(req) {
  const lat = num(req.query.lat);
  const lon = num(req.query.lon);
  return Number.isFinite(lat) && Number.isFinite(lon) && inTunisia(lat, lon) ? { lat, lon } : null;
}

router.get('/report', async (req, res) => {
  const p = point(req);
  const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : today();
  const okDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= '2018-01-01' && date <= today();
  if (!p || !okDate) return res.status(400).json({ error: 'invalid_satellite_request' });
  // ~11 m grid: the zone is a 50 m circle, nearby points share a report
  const key = `${p.lat.toFixed(4)},${p.lon.toFixed(4)},${date}`;
  const hit = reports.get(key);
  if (hit && Date.now() - hit.at < REPORT_TTL) return res.json(hit.value);
  try {
    if (!inflight.has(key)) {
      const job = satelliteReport({ lat: Number(p.lat.toFixed(4)), lon: Number(p.lon.toFixed(4)), date });
      job.catch(() => {});
      inflight.set(key, job);
    }
    const value = await inflight.get(key);
    reports.set(key, { at: Date.now(), value });
    if (reports.size > 300) reports.delete(reports.keys().next().value);
    return res.json(value);
  } catch (e) {
    console.error('satellite report failed:', e.message);
    return res.status(503).json({ error: 'satellite_unavailable' });
  } finally {
    inflight.delete(key);
  }
});

router.get('/image', async (req, res) => {
  const p = point(req);
  const { item, kind } = req.query;
  if (!p || typeof item !== 'string' || !ITEM_RE.test(item) || (kind !== 'visual' && kind !== 'ndvi')) {
    return res.status(400).json({ error: 'invalid_satellite_request' });
  }
  const key = `${item}|${kind}|${p.lat.toFixed(4)},${p.lon.toFixed(4)}`;
  try {
    let png = images.get(key);
    if (!png) {
      png = await satelliteImage({ item, kind, lat: Number(p.lat.toFixed(4)), lon: Number(p.lon.toFixed(4)) });
      images.set(key, png);
      imageBytes += png.length;
      for (const [k, v] of images) {
        if (imageBytes <= IMAGE_MAX_BYTES) break;
        images.delete(k);
        imageBytes -= v.length;
      }
    }
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=604800' });
    return res.send(png);
  } catch (e) {
    console.error('satellite image failed:', e.message);
    return res.status(503).json({ error: 'satellite_unavailable' });
  }
});

/** For tests. */
export function resetSatelliteCache() {
  reports.clear();
  images.clear();
  imageBytes = 0;
}

export default router;
