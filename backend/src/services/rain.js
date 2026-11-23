/**
 * Rain context for the satellite check (2026-11-22): how much it rained over the last
 * 60 days compared with the same 60 days in earlier years, and whether it rained just
 * before the satellite passes (wet soil raises the leaf-water index of sparse trees).
 *
 * Data: Open-Meteo historical weather API (ERA5 reanalysis, grid of ~25 km), free and
 * without a key — the app already uses Open-Meteo for forecasts. One request for the
 * whole history since 2017 (~3 600 days, ~65 KB).
 *
 * Rules, written to be checked:
 *   window     the RAIN.windowDays days ending on the report date
 *   normal     median of the same window in each earlier year since RAIN.firstYear
 *   status     dry < 60 % of normal · wet > 140 % · normal otherwise; when the normal
 *              is under 5 mm (a dry season), no percentage: wet if ≥ 10 mm, else normal
 *   wet soil   ≥ 5 mm in the 3 days before a recent satellite pass
 */
export const RAIN = { windowDays: 60, firstYear: 2017, dryBelow: 0.6, wetAbove: 1.4, dryNormalMm: 5, wetDryMm: 10, wetSoilMm: 5, wetSoilDays: 3 };

const ARCHIVE_URL = () => process.env.SATELLITE_RAIN_URL || 'https://archive-api.open-meteo.com/v1/archive';

const DAY = 86400000;
const ms = (d) => Date.parse(`${d}T00:00:00Z`);
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const round1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Daily rain (mm) by date, Tunis days. Missing days are left out. */
export async function fetchDailyRain({ lat, lon, from, to }, fetchImpl = fetch) {
  const url =
    `${ARCHIVE_URL()}?latitude=${lat}&longitude=${lon}&start_date=${from}&end_date=${to}` +
    '&daily=precipitation_sum&timezone=Africa%2FTunis';
  const res = await fetchImpl(url, { headers: { 'user-agent': 'agrismart-backend' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const times = json?.daily?.time || [];
  const mm = json?.daily?.precipitation_sum || [];
  const daily = new Map();
  times.forEach((d, i) => {
    const v = Number(mm[i]);
    if (mm[i] != null && Number.isFinite(v)) daily.set(d, v);
  });
  return daily;
}

/** Sum of rain over [end − days + 1, end]; null if more than 10 % of the days are missing. */
function windowSum(daily, end, days) {
  let sum = 0;
  let missing = 0;
  for (let i = 0; i < days; i += 1) {
    const d = iso(ms(end) - i * DAY);
    if (daily.has(d)) sum += daily.get(d);
    else missing += 1;
  }
  return missing > days * 0.1 ? null : sum;
}

/**
 * Rain (mm) in the RAIN.wetSoilDays days before a satellite pass. The pass day itself is
 * not counted: the satellite passes at ~10:00, most of that day's rain falls after.
 */
export function rainBefore(daily, date) {
  let s = 0;
  for (let i = 1; i <= RAIN.wetSoilDays; i += 1) s += daily.get(iso(ms(date) - i * DAY)) || 0;
  return round1(s);
}

/** True when the soil was likely wet at the pass: ≥ RAIN.wetSoilMm in the days before. */
export const wetAt = (daily, date) => Boolean(daily) && rainBefore(daily, date) >= RAIN.wetSoilMm;

/**
 * The rain context for a report date.
 * @param daily   Map date → mm (fetchDailyRain)
 * @param passes  dates of the recent clear satellite passes (for the wet-soil check)
 */
export function rainContext(daily, { date, passes = [], windowDays = RAIN.windowDays, firstYear = RAIN.firstYear }) {
  const mm = windowSum(daily, date, windowDays);
  const year = Number(date.slice(0, 4));
  const years = [];
  for (let y = firstYear; y < year; y += 1) {
    const end = ms(`${y}${date.slice(4)}`) ? `${y}${date.slice(4)}` : `${y}-02-28`;
    const s = windowSum(daily, end, windowDays);
    if (s != null) years.push({ year: y, mm: round1(s) });
  }
  const normal = years.length >= 3 ? median(years.map((y) => y.mm)) : null;
  let status = 'unknown';
  let ratio = null;
  if (mm != null && normal != null) {
    if (normal < RAIN.dryNormalMm) status = mm >= RAIN.wetDryMm ? 'wet' : 'normal';
    else {
      ratio = mm / normal;
      status = ratio < RAIN.dryBelow ? 'dry' : ratio > RAIN.wetAbove ? 'wet' : 'normal';
    }
  }
  // the recent passes that came right after rain
  const wetPasses = passes.map((p) => ({ date: p, mm: rainBefore(daily, p) })).filter((x) => x.mm >= RAIN.wetSoilMm);
  return {
    windowDays,
    from: iso(ms(date) - (windowDays - 1) * DAY),
    to: date,
    mm: round1(mm),
    normal: round1(normal),
    ratio: ratio == null ? null : Math.round(ratio * 100) / 100,
    status,
    years,
    wetPasses,
    source: 'Open-Meteo (ERA5 reanalysis), ~25 km grid',
  };
}
