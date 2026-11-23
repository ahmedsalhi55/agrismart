/**
 * Pl@ntNet disease identification — the main diagnosis for the crops it covers.
 *
 * Measured on real field photos (PlantDoc, ml/EVALUATION.md, 2026-11-18): within the
 * farmer's crop and with score >= 0.10 it was right 75% of the time it answered,
 * against 49% for our own model, and wrongly gave a disease to 11% of healthy leaves
 * (ours: 17%). It knows all our model's apple, grape, peach, pepper, potato and tomato
 * diseases (PLANTNET_CODES) plus the Tunisian diseases and pests our model doesn't
 * (data/diseaseCatalog.js) — but not olive peacock spot or bud mite. The answers for
 * catalog entries were NOT measured (no labelled field photos for them).
 *
 *   PLANTNET_API_KEY        key from my.plantnet.org (server only, never in the app)
 *   PLANTNET_DAILY_LIMIT    requests per UTC day we allow ourselves (default 450: the
 *                           free plan allows 500/day, one account per person)
 *   PLANTNET_MIN_SCORE      score needed to answer (default 0.10, the measured point)
 *   PLANTNET_ENDPOINT       base URL (tests)
 *
 * Every failure — no key, over the daily limit, time-out, quota (429), server error —
 * returns null, and the caller falls back to our own model. The key travels in the
 * query string (Pl@ntNet's API), so URLs are never logged. Pl@ntNet's terms: photos are
 * kept in memory during identification, not stored.
 */

import { APP_CROPS, DISEASE_CATALOG, HLB_CODES } from '../data/diseaseCatalog.js';

const DEFAULT_DAILY_LIMIT = 450;
const DEFAULT_MIN_SCORE = 0.1;
const TIMEOUT_MS = 12000;
const MAX_PARALLEL = 4; // the free plan allows 10 simultaneous requests

/** App crop id -> our model's class-name prefix, for the crops in PLANTNET_CODES. */
export const PLANTNET_CROPS = {
  apple: 'Apple',
  grape: 'Grape',
  peach: 'Peach',
  pepper: 'Pepper',
  potato: 'Potato',
  tomato: 'Tomato',
};

/**
 * Our model's class -> the Pl@ntNet (EPPO) codes for the same pathogen. Checked against
 * GET /v2/diseases on 2026-11-18. XANTAA (Xanthomonas euvesicatoria pv. allii, onion)
 * is deliberately left out of the bacterial-spot codes.
 */
export const PLANTNET_CODES = {
  Apple___Apple_scab: ['VENTIN'],
  Apple___Black_rot: ['BOTSOB'],
  Apple___Cedar_apple_rust: ['GYMNJV'],
  Grape___Black_rot: ['GUIGBI'],
  'Grape___Esca_(Black_Measles)': ['PHMOCH', 'TOGNMI'],
  'Grape___Leaf_blight_(Isariopsis_Leaf_Spot)': ['MYCOPS'],
  Peach___Bacterial_spot: ['XANTPR'],
  Pepper___Bacterial_spot: ['XANTPF', 'XANTVE'],
  Potato___Early_blight: ['ALTESO', 'ALTETP'],
  Potato___Late_blight: ['PHYTIN'],
  Tomato___Bacterial_spot: ['XANTPF', 'XANTVE'],
  Tomato___Early_blight: ['ALTESO', 'ALTETP'],
  Tomato___Late_blight: ['PHYTIN'],
  Tomato___Leaf_Mold: ['FULVFU'],
  Tomato___Septoria_leaf_spot: ['SEPTLY'],
  'Tomato___Spider_mites Two-spotted_spider_mite': ['TETRUR'],
  Tomato___Target_Spot: ['CORYCA'],
  Tomato___Tomato_Yellow_Leaf_Curl_Virus: ['TYLCV0'],
  Tomato___Tomato_mosaic_virus: ['TOMV00'],
};

const envNumber = (name, fallback) => {
  const n = Number.parseFloat(process.env[name] ?? '');
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const plantnetConfigured = () => Boolean(process.env.PLANTNET_API_KEY);
/** Every app crop can be sent to Pl@ntNet (see DISEASE_CATALOG for what it may answer). */
export const plantnetCovers = (crop) => APP_CROPS.includes(crop);

/**
 * An answer outside both lists ("other") is shown only when it is Pl@ntNet's own top
 * result and at least this sure — its host plant is unknown to us, so the bar is higher
 * (not measured; chosen conservatively).
 */
export const OTHER_MIN_SCORE = 0.3;
const HLB_CLASS = 'Orange___Haunglongbing_(Citrus_greening)';
export const plantnetMinScore = () => envNumber('PLANTNET_MIN_SCORE', DEFAULT_MIN_SCORE);

// ------------------------------------------------------------ daily budget

let budgetDay = '';
let usedToday = 0;
let exhaustedDay = ''; // Pl@ntNet said 429: nothing more today

function takeBudget() {
  const day = new Date().toISOString().slice(0, 10);
  if (day !== budgetDay) {
    budgetDay = day;
    usedToday = 0;
  }
  if (exhaustedDay === day) return false;
  if (usedToday >= envNumber('PLANTNET_DAILY_LIMIT', DEFAULT_DAILY_LIMIT)) return false;
  usedToday += 1;
  return true;
}

/** For /api/ai/ml/health and tests: safe to show (no key). */
export function plantnetInfo() {
  const day = new Date().toISOString().slice(0, 10);
  return {
    configured: plantnetConfigured(),
    crops: APP_CROPS,
    minScore: plantnetMinScore(),
    dailyLimit: envNumber('PLANTNET_DAILY_LIMIT', DEFAULT_DAILY_LIMIT),
    usedToday: budgetDay === day ? usedToday : 0,
    exhaustedToday: exhaustedDay === day,
  };
}

/** Tests only: start a fresh day. */
export function resetPlantnetBudget() {
  budgetDay = '';
  usedToday = 0;
  exhaustedDay = '';
}

// ------------------------------------------------------------ request

let running = 0;
const waiting = [];
async function withSlot(fn) {
  while (running >= MAX_PARALLEL) await new Promise((r) => waiting.push(r));
  running += 1;
  try {
    return await fn();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

/**
 * Ask Pl@ntNet what disease a leaf photo shows.
 * @returns {Promise<Array<{code: string, score: number}> | null>} ranked results ([] =
 *   it answered but found nothing), or null when it could not be asked or failed.
 */
export async function identifyDisease(buffer, { filename = 'leaf.jpg' } = {}) {
  if (!plantnetConfigured() || !buffer?.length) return null;
  if (!takeBudget()) return null;
  const base = process.env.PLANTNET_ENDPOINT || 'https://my-api.plantnet.org';
  const url = `${base}/v2/diseases/identify?api-key=${encodeURIComponent(process.env.PLANTNET_API_KEY)}&lang=fr&nb-results=10`;
  const form = new FormData();
  form.append('organs', 'leaf');
  form.append('images', new Blob([buffer], { type: 'image/jpeg' }), filename);
  try {
    const res = await withSlot(() =>
      fetch(url, { method: 'POST', body: form, headers: { 'User-Agent': 'agrismart-backend' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    );
    if (res.status === 404) return []; // "nothing identified"
    if (res.status === 429) {
      exhaustedDay = new Date().toISOString().slice(0, 10);
      console.warn('plantnet: daily quota reached; using our model until tomorrow');
      return null;
    }
    if (!res.ok) {
      console.warn('plantnet: request failed with status', res.status);
      return null;
    }
    const data = await res.json();
    return (Array.isArray(data?.results) ? data.results : [])
      .map((r) => ({ code: String(r?.name || ''), score: Number(r?.score) || 0, label: String(r?.description || '').slice(0, 160) }))
      .filter((r) => r.code);
  } catch (err) {
    console.warn('plantnet: no answer', err?.name === 'TimeoutError' ? '(timeout)' : '');
    return null;
  }
}

/** code -> className, for one crop: our model's classes, the catalog, HLB for citrus. */
function codesForCrop(crop) {
  const byCode = new Map();
  const prefix = PLANTNET_CROPS[crop];
  if (prefix) {
    for (const [cls, codes] of Object.entries(PLANTNET_CODES)) {
      if (cls.startsWith(`${prefix}___`)) for (const c of codes) if (!byCode.has(c)) byCode.set(c, cls);
    }
  }
  for (const [id, entry] of Object.entries(DISEASE_CATALOG)) {
    if (entry.crops.includes(crop)) for (const c of entry.codes) if (!byCode.has(c)) byCode.set(c, `PN:${id}`);
  }
  // Pl@ntNet may say "citrus greening": answer with the model's HLB class so the app's
  // HLB guard (not reported in Tunisia, quarantine) handles it.
  if (crop === 'citrus') for (const c of HLB_CODES) byCode.set(c, HLB_CLASS);
  return byCode;
}

/** Every code we know, for any crop (an "other" answer must not be one of them). */
const KNOWN_CODES = new Set([
  ...Object.values(PLANTNET_CODES).flat(),
  ...Object.values(DISEASE_CATALOG).flatMap((e) => e.codes),
  ...HLB_CODES,
]);

/**
 * Pl@ntNet's answer for the farmer's crop: its best-ranked result that is one of that
 * crop's diseases (our model's classes, or the Tunisian catalog as `PN:<id>`), plus up
 * to two more as alternatives.
 * @returns {{ className, code, score, alternatives: Array<{className, score}> } | null}
 */
export function pickForCrop(results, crop) {
  if (!plantnetCovers(crop) || !Array.isArray(results)) return null;
  const byCode = codesForCrop(crop);
  const seen = new Set();
  const hits = [];
  for (const r of results) {
    const cls = byCode.get(r.code);
    if (!cls || seen.has(cls)) continue;
    seen.add(cls);
    hits.push({ className: cls, code: r.code, score: r.score });
  }
  if (!hits.length) return null;
  const [best, ...rest] = hits;
  return { ...best, alternatives: rest.slice(0, 2).map(({ className, score }) => ({ className, score })) };
}

/**
 * Something outside our lists: Pl@ntNet's own top result, if it is not a disease we
 * know for another crop and it is sure enough. Shown by Pl@ntNet's (French) name.
 * @returns {{ className, code, score, label } | null}
 */
export function otherFinding(results) {
  const top = Array.isArray(results) ? results[0] : null;
  if (!top || KNOWN_CODES.has(top.code) || top.score < OTHER_MIN_SCORE) return null;
  return { className: `PN:other:${top.code}`, code: top.code, score: top.score, label: top.label || top.code };
}
