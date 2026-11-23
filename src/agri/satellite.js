/**
 * Pure helpers for the satellite check (no React, no network) — test/satellite.test.js.
 *
 * The report comes from GET /api/satellite/report (backend/src/services/satellite.js):
 * series of NDVI and NDMI per clear date, now vs the same weeks of earlier years, the
 * rain of the last 60 days, and the combined reading. Here: what to say about it,
 * honestly split into measured / meaning / causes / action.
 */
import { MONTHS } from '../i18n/agri.js';

/** How each verdict looks: colour family, icon, and whether to send the farmer out. */
export const SAT_STATUS = {
  much_lower: { tone: 'accent', icon: 'alert-circle', inspect: true },
  lower: { tone: 'warning', icon: 'trending-down', inspect: true },
  normal: { tone: 'primary', icon: 'leaf', inspect: false },
  higher: { tone: 'success', icon: 'trending-up', inspect: false },
  insufficient: { tone: 'muted', icon: 'cloud-outline', inspect: false },
};

export const statusOf = (report) => (SAT_STATUS[report?.verdict?.status] ? report.verdict.status : 'insufficient');

/**
 * The combined reading (greenness × leaf water, rain as context): how it looks, and
 * whether it sends the farmer out to look and photograph.
 */
export const PATTERNS = {
  water_stress_set: { tone: 'accent', icon: 'water-off-outline', inspect: true, water: true },
  water_stress_early: { tone: 'warning', icon: 'water-alert-outline', inspect: true, water: true },
  not_water: { tone: 'warning', icon: 'leaf-off', inspect: true, water: false },
  green_drop: { tone: 'warning', icon: 'trending-down', inspect: true, water: false },
  normal: { tone: 'primary', icon: 'leaf', inspect: false, water: false },
  vigorous: { tone: 'success', icon: 'trending-up', inspect: false, water: false },
  insufficient: { tone: 'muted', icon: 'weather-cloudy', inspect: false, water: false },
};

const isLow = (s) => s === 'lower' || s === 'much_lower';

/** The pattern of a report; a report saved before NDMI (no `combined`) reads from NDVI alone. */
export function patternOf(report) {
  const p = report?.combined?.pattern;
  if (PATTERNS[p]) return p;
  const s = statusOf(report);
  if (s === 'insufficient') return 'insufficient';
  return isLow(s) ? 'green_drop' : s === 'higher' ? 'vigorous' : 'normal';
}

/** Which cell of the 2 × 2 reading (greenness × leaf water) the farm is in, or null. */
export function gridCell(report) {
  const p = patternOf(report);
  if (p === 'water_stress_set') return { green: 'low', water: 'low' };
  if (p === 'water_stress_early') return { green: 'ok', water: 'low' };
  if (p === 'not_water') return { green: 'low', water: 'ok' };
  if ((p === 'normal' || p === 'vigorous') && SAT_STATUS[report?.water?.status] && report.water.status !== 'insufficient') {
    return { green: 'ok', water: 'ok' };
  }
  return null; // leaf water not compared this time (or nothing to compare)
}

/** Level word for an index verdict, and its colour family. */
export const LEVEL_TONE = { much_lower: 'accent', lower: 'warning', normal: 'primary', higher: 'success', insufficient: 'muted' };
/** Rain status → colour family (dry is a warning; wet is water, not a problem). */
export const RAIN_TONE = { dry: 'warning', normal: 'primary', wet: 'water', unknown: 'muted' };

/**
 * A signed number inside Arabic (right-to-left) text: the bidi algorithm moves a leading
 * minus or plus to the far side of the digits ("0.065−"). A left-to-right isolate keeps
 * "−0.065" whole; speakable() drops the isolate before reading aloud.
 */
const keepSign = (s, language) => (language === 'ar' && /^[−+]/.test(s) ? `\u2066${s}\u2069` : s);

/** 0.099 → "0,099" (fr) / "0.099" (ar); negatives with a real minus sign. */
export function formatNdvi(x, language) {
  if (x == null || !Number.isFinite(x)) return '–';
  const s = Math.abs(x).toFixed(3);
  const sign = x < 0 && Math.abs(x) >= 0.0005 ? '−' : '';
  return keepSign(sign + (language === 'fr' ? s.replace('.', ',') : s), language);
}

/** A gap in index points: 0.032 → "+0,032"; −0.03 → "−0,030". */
export function formatDiff(x, language) {
  if (x == null || !Number.isFinite(x)) return '';
  const s = Math.abs(x).toFixed(3);
  const sign = Math.abs(x) < 0.0005 ? '' : x > 0 ? '+' : '−';
  return keepSign(sign + (language === 'fr' ? s.replace('.', ',') : s), language);
}

/** Millimetres: 28.5 → "28,5" (fr) / "28.5" (ar); whole numbers without decimals. */
export function formatMm(x, language) {
  if (x == null || !Number.isFinite(x)) return '–';
  const s = Number.isInteger(x) ? String(x) : x.toFixed(1);
  return language === 'fr' ? s.replace('.', ',') : s;
}

/** -0.116 → "−12 %" ; 0.05 → "+5 %". */
export function formatChange(change, language) {
  if (change == null || !Number.isFinite(change)) return '';
  const p = Math.round(change * 100);
  return keepSign(`${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)} %`, language);
}

/** '2023-04-25' → "25 avril 2023" / "25 أفريل 2023". */
export function formatDay(date, language, withYear = true) {
  const [y, m, d] = String(date || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const name = MONTHS[language === 'ar' ? 'ar' : 'fr'][m - 1];
  return withYear ? `${d} ${name} ${y}` : `${d} ${name}`;
}

/** Short axis label: "avr." / "أفريل" (Arabic month names are short already). */
export function monthShort(date, language) {
  const m = Number(String(date || '').slice(5, 7));
  if (!m) return '';
  const name = MONTHS[language === 'ar' ? 'ar' : 'fr'][m - 1];
  return language === 'ar' ? name : `${name.slice(0, name.length > 4 ? 3 : 4)}${name.length > 4 ? '.' : ''}`;
}

/**
 * The words for a report, as i18n keys + params, in the honest order:
 * measured (three signals) → what it means → rain note → possible causes → what to do.
 */
export function satelliteCopy(report) {
  const status = statusOf(report);
  const pattern = patternOf(report);
  const v = report?.verdict || {};
  const w = report?.water || {};
  const rain = report?.rain || null;
  const c = report?.combined || {};
  const years = report?.years || [];
  const first = years[0]?.year;
  const last = years[years.length - 1]?.year;
  const cur = report?.current || {};
  const waterStatus = SAT_STATUS[w.status] ? w.status : 'insufficient';
  const rainStatus = rain && RAIN_TONE[rain.status] ? rain.status : 'unknown';

  // notes under the meaning, only when they change how to read it
  const notes = [];
  if (c.rainExplains) notes.push('sat.noteRainDry');
  else if (c.rainNormal) notes.push(rainStatus === 'wet' ? 'sat.noteRainWet' : 'sat.noteRainNormal');
  if (pattern === 'green_drop' && w.reason === 'wet_soil') notes.push('sat.noteWetOnly');

  const inspect = PATTERNS[pattern].inspect;
  return {
    status,
    pattern,
    waterStatus,
    rainStatus,
    titleKey: `sat.pattern.${pattern}`,
    meaningKey: pattern === 'normal' && waterStatus === 'insufficient' ? 'sat.pmeaning.normalGreen' : `sat.pmeaning.${pattern}`,
    notes,
    causesKey: !inspect ? null : PATTERNS[pattern].water ? 'sat.causesWater' : pattern === 'not_water' ? 'sat.causesOther' : 'sat.causesBody',
    todoKey:
      pattern === 'water_stress_set'
        ? 'sat.todoWaterSet'
        : pattern === 'water_stress_early'
          ? 'sat.todoWaterEarly'
          : inspect
            ? 'sat.todoInspect'
            : pattern === 'insufficient'
              ? 'sat.todoWait'
              : 'sat.todoNothing',
    params: {
      now: cur.ndvi,
      usual: v.median,
      change: v.change,
      of: v.of,
      from: first,
      to: last,
      dates: cur.dates,
      waterNow: cur.ndmi,
      waterUsual: w.median,
      waterDiff: w.diff,
      waterDates: cur.waterDates,
      rainMm: rain?.mm,
      rainNormal: rain?.normal,
      rainRatio: rain?.ratio,
      rainDays: rain?.windowDays ?? 60,
    },
  };
}

/** A padded value range for a chart, never flatter than `minSpan`. */
export function chartRange(values, minSpan = 0.04) {
  const v = values.filter((x) => Number.isFinite(x));
  if (!v.length) return { min: 0, max: 1 };
  let min = Math.min(...v);
  let max = Math.max(...v);
  if (max - min < minSpan) {
    const mid = (min + max) / 2;
    min = mid - minSpan / 2;
    max = mid + minSpan / 2;
  }
  const pad = (max - min) * 0.15;
  return { min: min - pad, max: max + pad };
}

/** Whether a farm can be followed live: a real GPS point inside Tunisia. */
export function farmPoint(farm) {
  if (farm?.source !== 'gps') return null;
  const lat = Number(farm.lat);
  const lon = Number(farm.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < 30 || lat > 37.6 || lon < 7.4 || lon > 11.7) return null;
  return { lat, lon };
}

// ------------------------------------------------------------------ evidence

/*
 * A field check keeps three kinds of evidence apart, never merged:
 *   satellite_observation  what the satellite measured (NDVI, date, comparison)
 *   ai_diagnosis           what the photo model suggested — a suggestion, not a fact
 *   farmer_confirmation    what the farmer saw on the ground — the only confirmation
 * An AI answer is never copied into farmer_confirmation: only the farmer fills it.
 */
export const FARMER_OBSERVATIONS = [
  { id: 'water', icon: 'water-outline' },
  { id: 'pest', icon: 'bug-outline' },
  { id: 'disease', icon: 'leaf-outline' },
  { id: 'pruned', icon: 'cut-outline' },
  { id: 'nothing', icon: 'checkmark-circle-outline' },
  { id: 'other', icon: 'ellipsis-horizontal-circle-outline' },
];

export const pointKey = (p) => `${Number(p.lat).toFixed(4)},${Number(p.lon).toFixed(4)}`;

/** A new field check from a satellite report (level 1 only). */
export function newFieldCheck({ report, point, crop = null, now = new Date().toISOString(), id }) {
  const v = report?.verdict || {};
  return {
    id: id || `fc-${Date.parse(now).toString(36)}`,
    at: now,
    point: pointKey(point),
    crop,
    satellite_observation: {
      date: report?.date || null,
      ndvi: report?.current?.ndvi ?? null,
      usual: v.median ?? null,
      change: v.change ?? null,
      status: v.status || 'insufficient',
      // leaf water and rain as measured, and how the three read together
      ndmi: report?.current?.ndmi ?? null,
      waterUsual: report?.water?.median ?? null,
      waterDiff: report?.water?.diff ?? null,
      waterStatus: report?.water?.status || 'insufficient',
      rainMm: report?.rain?.mm ?? null,
      rainNormal: report?.rain?.normal ?? null,
      rainStatus: report?.rain?.status || 'unknown',
      pattern: patternOf(report),
      radiusM: report?.radiusM ?? null,
      imageDate: report?.image?.date || null,
      source: 'Sentinel-2 L2A',
    },
    ai_diagnosis: null,
    farmer_confirmation: null,
  };
}

/** What the photo model suggested, from a notebook diagnosis (never a confirmation). */
export function aiEvidence(diagnosis) {
  if (!diagnosis) return null;
  const i = diagnosis.interpretation || {};
  return {
    diagnosisId: diagnosis.id,
    at: diagnosis.createdAt || null,
    kind: i.kind || null, // likely | possible | noDiseaseSeen | …
    className: i.className || diagnosis.mlPrediction?.class_name || null,
    source: diagnosis.source || 'ml',
  };
}

/** 1 satellite only · 2 + AI suggestion · 3 + farmer's own observation. */
export function evidenceLevel(check) {
  if (!check) return 0;
  if (check.farmer_confirmation) return 3;
  if (check.ai_diagnosis) return 2;
  return check.satellite_observation ? 1 : 0;
}

/**
 * Coordinates typed or pasted by the farmer ("36.5012, 8.7801" from Google Maps, or
 * "36,5012 8,7801"). Returns { lat, lon } inside Tunisia, or null.
 */
export function parseCoords(text) {
  const s = String(text || '').trim();
  let nums = s.match(/-?\d+(?:\.\d+)?/g) || [];
  // French decimal commas: "36,5012 8,7801" (no dots, exactly two comma-decimals)
  if (!s.includes('.')) {
    const fr = s.match(/-?\d+,\d+/g);
    if (fr && fr.length === 2) nums = fr.map((x) => x.replace(',', '.'));
  }
  if (nums.length !== 2) return null;
  const lat = Number(nums[0]);
  const lon = Number(nums[1]);
  return farmPoint({ source: 'gps', lat, lon });
}
