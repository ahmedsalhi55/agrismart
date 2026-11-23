/**
 * Satellite check of a farm (2026-11-22): how green the vegetation around the farm is
 * now (NDVI from Sentinel-2), compared with the same weeks of every earlier year.
 *
 * "The satellite sees, the farmer confirms": this module only says WHERE vegetation is
 * weaker than usual — never why. The app then asks the farmer to go and photograph the
 * plants, and the photo diagnosis looks for the cause.
 *
 * Data: Copernicus Sentinel-2 Level-2A (ESA), served free and without an account by
 * Microsoft Planetary Computer. Statistics are computed on their servers (titiler), so
 * this server downloads no imagery to measure — a few small JSON answers per date.
 *
 * Method, written so it can be checked:
 *   zone       a circle of SAT.radiusM (500 m) around the farm's point (~7 850 pixels of
 *              10 m): steadier than a small circle, but it mixes in the land around
 *   NDVI       (B08 − B04) / (B08 + B04); since processing baseline 04.00 (25 Jan 2022)
 *              L2A carries a +1000 offset (BOA_ADD_OFFSET), removed so years compare
 *   clouds     scenes over SAT.maxSceneCloud % are skipped; in the zone, the scene
 *              classification (SCL) must show ≥ SAT.minValid clear pixels (vegetation,
 *              bare soil, water, unclassified — not cloud, shadow, cirrus or snow)
 *   duplicates a date reprocessed by ESA appears twice: the newest processing is kept
 *   now        median NDVI of the clear dates in the last SAT.recentDays days
 *   baseline   for every earlier year since 2017: median NDVI of the clear dates within
 *              ± SAT.windowDays of the same calendar day
 *   verdict    much_lower: below every earlier year · lower: ≥ 15 % under their median
 *              · higher: above every earlier year · normal otherwise · insufficient:
 *              fewer than 3 earlier years, or no clear date recently
 *
 * NDMI (leaf water, 2026-11-22): (B8A − B11) / (B8A + B11), both 20 m bands of the same
 * image, same offset correction, same clear dates, same comparison. NDMI sits near zero
 * or below in Tunisian drylands, so a percentage would mean nothing: its verdict uses
 * the gap in index points against how much the earlier years vary (waterVerdict).
 * Rain (services/rain.js) gives the context, and the three are read together
 * (combinedReading): early water stress · set-in stress · another cause · normal.
 * Wet soil raises NDMI where trees are sparse (checked on real passes after 10 mm of
 * rain: −0.105 → −0.05), so leaf water is read only on passes without ≥ 5 mm of rain in
 * the 3 days before — now and in every earlier year alike. NDVI keeps every clear pass.
 */
import { RAIN, fetchDailyRain, rainContext, wetAt } from './rain.js';

export const SAT = {
  radiusM: 500, // ~7 850 pixels of 10 m: the farm and its surroundings (owner, 2026-11-22)
  maxSceneCloud: 60,
  minValid: 0.8,
  recentDays: 30,
  seasonDays: 150,
  windowDays: 30,
  firstYear: 2017,
  lowerBy: 0.15,
  minYears: 3,
  concurrency: 6,
};

const STAC_URL = () => process.env.SATELLITE_STAC_URL || 'https://planetarycomputer.microsoft.com/api/stac/v1/search';
const DATA_URL = () => process.env.SATELLITE_DATA_URL || 'https://planetarycomputer.microsoft.com/api/data/v1/item';
const COLLECTION = 'sentinel-2-l2a';

/** Tunisia and a margin: the only places this server reads imagery for. */
export const inTunisia = (lat, lon) => lat >= 30 && lat <= 37.6 && lon >= 7.4 && lon <= 11.7;
export const ITEM_RE = /^S2[A-C]_MSIL2A_\d{8}T\d{6}_[A-Z0-9_]+$/;

// ------------------------------------------------------------------ geometry and dates

export function circle(lat, lon, radiusM = SAT.radiusM, points = 24) {
  const dLat = radiusM / 111320;
  const dLon = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
  const ring = [];
  for (let i = 0; i < points; i += 1) {
    const a = (2 * Math.PI * i) / points;
    ring.push([+(lon + dLon * Math.cos(a)).toFixed(6), +(lat + dLat * Math.sin(a)).toFixed(6)]);
  }
  ring.push(ring[0]);
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

/** bbox [minLon, minLat, maxLon, maxLat] of a square of side 2·halfM around the point. */
export const PICTURE_HALF_M = 1200; // 2.4 km pictures: the 1 km circle fits with context
export function bbox(lat, lon, halfM = PICTURE_HALF_M) {
  const dLat = halfM / 111320;
  const dLon = halfM / (111320 * Math.cos((lat * Math.PI) / 180));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((v) => +v.toFixed(5));
}

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const ms = (date) => Date.parse(`${date}T00:00:00Z`);

export function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

const round = (x, d = 3) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

// ------------------------------------------------------------------ scenes

/** NDVI expression for an item: removes the +1000 offset of processing baseline ≥ 04.00. */
export function ndviExpression(item) {
  const pb = Number.parseFloat(item?.properties?.['s2:processing_baseline'] || '0');
  if (item?.id) baselines.set(item.id, pb);
  return pb >= 4 ? '(B08-B04)/(B08+B04-2000)' : '(B08-B04)/(B08+B04)';
}

// item id → processing baseline. The id doesn't say it (older dates were reprocessed
// with the offset too), so the picture route asks the catalogue when it isn't known.
const baselines = new Map();

async function itemBaseline(id, fetchImpl) {
  if (baselines.has(id)) return baselines.get(id);
  const url = `${STAC_URL().replace(/\/search$/, '')}/collections/${COLLECTION}/items/${encodeURIComponent(id)}`;
  const res = await fetchImpl(url, { headers: { 'user-agent': 'agrismart-backend' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const item = await res.json();
  ndviExpression(item); // remembers it
  return baselines.get(id) ?? 0;
}

/** NDMI (leaf water) expression, with the same offset correction as NDVI. */
export function ndmiExpression(item) {
  const pb = Number.parseFloat(item?.properties?.['s2:processing_baseline'] || '0');
  return pb >= 4 ? '(B8A-B11)/(B8A+B11-2000)' : '(B8A-B11)/(B8A+B11)';
}

/** One item per acquisition date: the most recent processing of that date. */
export function dedupeScenes(features) {
  const byDate = new Map();
  for (const f of features || []) {
    const date = String(f?.properties?.datetime || '').slice(0, 10);
    if (!date) continue;
    const prev = byDate.get(date);
    const pb = (x) => Number.parseFloat(x?.properties?.['s2:processing_baseline'] || '0');
    if (!prev || pb(f) > pb(prev) || (pb(f) === pb(prev) && f.id > prev.id)) byDate.set(date, f);
  }
  return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, f]) => ({ date, item: f }));
}

async function postJson(url, body, fetchImpl, timeout = 30000) {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'agrismart-backend' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function searchScenes({ lat, lon, from, to, maxCloud = SAT.maxSceneCloud }, fetchImpl = fetch) {
  const json = await postJson(
    STAC_URL(),
    {
      collections: [COLLECTION],
      intersects: { type: 'Point', coordinates: [lon, lat] },
      datetime: `${from}T00:00:00Z/${to}T23:59:59Z`,
      query: { 'eo:cloud_cover': { lt: maxCloud } },
      limit: 250,
    },
    fetchImpl
  );
  return dedupeScenes(json?.features || []);
}

const CLEAR_CLASSES = new Set([4, 5, 6, 7]); // vegetation, not vegetated, water, unclassified

/** Clear share of the zone from the SCL histogram ([[counts], [classes]]). */
export function clearShare(histogram) {
  const [counts, classes] = histogram || [[], []];
  let total = 0;
  let clear = 0;
  (classes || []).forEach((c, i) => {
    const n = Number(counts?.[i]) || 0;
    total += n;
    if (CLEAR_CLASSES.has(Math.round(Number(c)))) clear += n;
  });
  return total ? clear / total : 0;
}

/**
 * NDVI and NDMI of the zone on one date (medians), or null for both when the zone is
 * not clear enough. Three small requests: clear pixels, NDVI, NDMI.
 */
export async function sceneIndices(scene, feature, fetchImpl = fetch) {
  const q = (params) => `${DATA_URL()}/statistics?collection=${COLLECTION}&item=${encodeURIComponent(scene.item.id)}&${params}`;
  const [scl, nd, nm] = await Promise.all([
    postJson(q('assets=SCL&categorical=true'), feature, fetchImpl),
    postJson(q(`expression=${encodeURIComponent(ndviExpression(scene.item))}&asset_as_band=true`), feature, fetchImpl),
    postJson(q(`expression=${encodeURIComponent(ndmiExpression(scene.item))}&asset_as_band=true`), feature, fetchImpl).catch(() => null),
  ]);
  const first = (r) => Object.values(r?.properties?.statistics || {})[0];
  const valid = clearShare(first(scl)?.histogram);
  const clear = valid >= SAT.minValid;
  const v = Number(first(nd)?.median);
  const m = Number(first(nm)?.median);
  return {
    date: scene.date,
    item: scene.item.id,
    cloud: round(Number(scene.item.properties?.['eo:cloud_cover']), 1),
    valid: round(valid, 2),
    ndvi: clear && Number.isFinite(v) ? round(v) : null,
    ndmi: clear && Number.isFinite(m) ? round(m) : null,
  };
}

/** Kept for callers of the first version. */
export const sceneNdvi = sceneIndices;

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        try {
          out[i] = await fn(items[i]);
        } catch {
          out[i] = null; // one date failing does not fail the report
        }
      }
    })
  );
  return out.filter(Boolean);
}

// ------------------------------------------------------------------ verdict

/**
 * Compare now with the same weeks of earlier years.
 * @param current  NDVI now, or null
 * @param years    [{ year, ndvi }] earlier years
 */
export function verdict(current, years) {
  const vals = years.map((y) => y.ndvi).filter((v) => Number.isFinite(v));
  if (current == null || vals.length < SAT.minYears) return { status: 'insufficient', change: null, rank: null };
  const med = median(vals);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const change = med ? (current - med) / Math.abs(med) : 0;
  const rank = 1 + vals.filter((v) => v < current).length; // 1 = lowest of all
  let status = 'normal';
  if (current < min) status = 'much_lower';
  else if (change <= -SAT.lowerBy) status = 'lower';
  else if (current > max) status = 'higher';
  return { status, change: round(change, 3), rank, of: vals.length + 1, median: round(med), min: round(min), max: round(max) };
}

/**
 * Verdict for the leaf-water index (NDMI). It sits near zero or below in drylands, so
 * the comparison is in index points against the spread of earlier years:
 *   much_lower  below every earlier year, by at least 0.02
 *   lower       ≥ 1.5 robust deviations under their median (1.4826 × MAD, at least
 *               0.01), and at least 0.02 under it
 *   higher      above every earlier year · normal otherwise · insufficient: < 3 years
 */
export const WATER = { minGap: 0.02, z: 1.5, minScale: 0.01 };

export function waterVerdict(current, years, { wetOnly = false } = {}) {
  const vals = years.map((y) => y.ndmi).filter((v) => Number.isFinite(v));
  // every recent clear pass came right after rain: leaf water can't be read this time
  if (current == null && wetOnly) return { status: 'insufficient', reason: 'wet_soil', diff: null, rank: null };
  if (current == null || vals.length < SAT.minYears) return { status: 'insufficient', diff: null, rank: null };
  const med = median(vals);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const mad = median(vals.map((v) => Math.abs(v - med)));
  const scale = Math.max(1.4826 * mad, WATER.minScale);
  const diff = current - med;
  const z = diff / scale;
  const rank = 1 + vals.filter((v) => v < current).length;
  let status = 'normal';
  if (current < min && diff <= -WATER.minGap) status = 'much_lower';
  else if (z <= -WATER.z && diff <= -WATER.minGap) status = 'lower';
  else if (current > max) status = 'higher';
  return { status, diff: round(diff), z: round(z, 2), rank, of: vals.length + 1, median: round(med), min: round(min), max: round(max) };
}

const isLow = (s) => s === 'lower' || s === 'much_lower';

/**
 * Greenness and leaf water read together, with the rain as context. An observation,
 * never a diagnosis: it says which kind of cause is more likely and what to do first.
 *   water_stress_set    greenness and leaf water both down
 *   water_stress_early  leaf water down, greenness still normal (the earliest sign)
 *   not_water           greenness down, leaf water normal: disease, pests, pruning…
 *   green_drop          greenness down, leaf water not measurable
 *   vigorous / normal / insufficient
 */
export function combinedReading(ndviV, ndmiV, rain) {
  let pattern;
  if (ndviV.status === 'insufficient') pattern = 'insufficient';
  else if (ndmiV.status === 'insufficient') pattern = isLow(ndviV.status) ? 'green_drop' : ndviV.status === 'higher' ? 'vigorous' : 'normal';
  else if (isLow(ndviV.status) && isLow(ndmiV.status)) pattern = 'water_stress_set';
  else if (isLow(ndmiV.status)) pattern = 'water_stress_early';
  else if (isLow(ndviV.status)) pattern = 'not_water';
  else pattern = ndviV.status === 'higher' ? 'vigorous' : 'normal';
  const water = pattern === 'water_stress_set' || pattern === 'water_stress_early';
  return {
    pattern,
    // the rain agrees with a water problem, or says to look at irrigation / soil / roots
    rainExplains: water && rain?.status === 'dry',
    rainNormal: water && (rain?.status === 'normal' || rain?.status === 'wet'),
    // rain just before a pass: wet soil can raise NDMI where trees are sparse
    wetSoil: Boolean(rain?.wetPasses?.length),
  };
}

// ------------------------------------------------------------------ report

/**
 * The whole check for one point and day (default today).
 * @returns {{ point, date, radiusM, series, current, years, verdict, image, method }}
 */
export async function satelliteReport({ lat, lon, date = iso(Date.now()) }, fetchImpl = fetch) {
  const feature = circle(lat, lon);
  const t = ms(date);

  // the daily rain since 2017, read while the scenes are measured (one request)
  const dailyP = fetchDailyRain({ lat, lon, from: `${SAT.firstYear}-01-01`, to: date }, fetchImpl).catch((e) => {
    console.error('rain context failed:', e.message);
    return null;
  });

  // this season, for the curve and for "now"
  const season = await searchScenes({ lat, lon, from: iso(t - SAT.seasonDays * DAY), to: date }, fetchImpl);
  const series = (await pool(season, SAT.concurrency, (s) => sceneIndices(s, feature, fetchImpl))).sort((a, b) => a.date.localeCompare(b.date));
  const recent = series.filter((p) => p.ndvi != null && ms(p.date) >= t - SAT.recentDays * DAY);
  const current = recent.length ? round(median(recent.map((p) => p.ndvi))) : null;

  // the same weeks in every earlier year
  const year = Number(date.slice(0, 4));
  const years = [];
  const perYear = [];
  for (let y = SAT.firstYear; y < year; y += 1) {
    const same = ms(`${y}${date.slice(4)}`) || t - (year - y) * 365 * DAY;
    perYear.push({ y, from: iso(same - SAT.windowDays * DAY), to: iso(same + SAT.windowDays * DAY) });
  }
  const yearScenes = await pool(perYear, 4, async (w) => ({ y: w.y, scenes: await searchScenes({ lat, lon, from: w.from, to: w.to, maxCloud: 40 }, fetchImpl) }));
  // every earlier date in one pool (year after year was most of the waiting)
  const jobs = yearScenes.flatMap(({ y, scenes }) => scenes.map((s) => ({ y, s })));
  const measured = await pool(jobs, SAT.concurrency + 2, async ({ y, s }) => ({ y, p: await sceneIndices(s, feature, fetchImpl) }));
  // leaf water only on passes without rain just before (wet soil is not leaf water)
  const daily = await dailyP;
  const dryPass = (p) => p.ndmi != null && !wetAt(daily, p.date);
  for (const w of perYear) {
    const clear = measured.filter((m) => m.y === w.y && m.p.ndvi != null);
    if (!clear.length) continue;
    const water = clear.filter((m) => dryPass(m.p)).map((m) => m.p.ndmi);
    years.push({
      year: w.y,
      ndvi: round(median(clear.map((m) => m.p.ndvi))),
      ndmi: water.length ? round(median(water)) : null,
      dates: clear.length,
      waterDates: water.length,
    });
  }
  const recentWater = recent.filter(dryPass);
  const currentWater = recentWater.length ? round(median(recentWater.map((p) => p.ndmi))) : null;
  const rain = daily ? rainContext(daily, { date, passes: recent.map((p) => p.date) }) : null;
  const greenV = verdict(current, years);
  const waterV = waterVerdict(currentWater, years, { wetOnly: recent.some((p) => p.ndmi != null) && !recentWater.length });

  // the pictures: the clearest whole scene among the recent clear dates (the zone can be
  // clear while the rest of a 1.2 km picture is cloudy), else of the season
  const pickFrom = recent.length ? recent : series.filter((p) => p.ndvi != null);
  const best = [...pickFrom].sort((a, b) => (a.cloud ?? 100) - (b.cloud ?? 100) || b.date.localeCompare(a.date))[0] || null;

  return {
    point: { lat: round(lat, 5), lon: round(lon, 5) },
    date,
    radiusM: SAT.radiusM,
    // wet: rain just before the pass, so its leaf-water value is shown but not compared
    series: series.map(({ date: d, ndvi, ndmi, cloud, valid }) => ({ date: d, ndvi, ndmi, wet: ndmi != null && wetAt(daily, d), cloud, valid })),
    current:
      current == null
        ? null
        : {
            ndvi: current,
            ndmi: currentWater,
            dates: recent.length,
            waterDates: recentWater.length,
            from: recent[0].date,
            to: recent[recent.length - 1].date,
          },
    years,
    verdict: greenV,
    water: waterV,
    rain,
    combined: combinedReading(greenV, waterV, rain),
    image: best ? { item: best.item, date: best.date, cloud: best.cloud, bbox: bbox(lat, lon) } : null,
    method: {
      source: 'Copernicus Sentinel-2 L2A (ESA) via Microsoft Planetary Computer',
      resolutionM: 10,
      radiusM: SAT.radiusM,
      windowDays: SAT.windowDays,
      recentDays: SAT.recentDays,
      minValid: SAT.minValid,
      firstYear: SAT.firstYear,
      ndmiResolutionM: 20,
      waterRule: WATER,
      wetSoil: { mm: RAIN.wetSoilMm, days: RAIN.wetSoilDays },
      rainWindowDays: RAIN.windowDays,
      rainSource: 'Open-Meteo historical weather (ERA5 reanalysis, ~25 km)',
    },
  };
}

// ------------------------------------------------------------------ pictures

/**
 * PNG of the zone for one date: true colour, or NDVI in a red→green scale.
 * Fetched from Planetary Computer's renderer (no imagery is processed here).
 */
export async function satelliteImage({ item, kind, lat, lon, size = 480 }, fetchImpl = fetch) {
  const [a, b, c, d] = bbox(lat, lon);
  const pb = await itemBaseline(item, fetchImpl);
  const off = pb >= 4 ? 1000 : 0;
  // true colour from the red, green and blue bands, stretched for bright Tunisian soils
  // (the ready-made "visual" image washes out to white over the Sahel)
  const params =
    kind === 'ndvi'
      ? `expression=${encodeURIComponent(off ? '(B08-B04)/(B08+B04-2000)' : '(B08-B04)/(B08+B04)')}&asset_as_band=true&rescale=-0.1,0.8&colormap_name=rdylgn`
      : `assets=B04&assets=B03&assets=B02&rescale=${off},${off + 3200}&color_formula=${encodeURIComponent('gamma RGB 1.15, saturation 1.25')}`;
  const url = `${DATA_URL()}/bbox/${a},${b},${c},${d}/${size}x${size}.png?collection=${COLLECTION}&item=${encodeURIComponent(item)}&${params}`;
  const res = await fetchImpl(url, { headers: { 'user-agent': 'agrismart-backend' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
