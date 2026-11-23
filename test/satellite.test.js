import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FARMER_OBSERVATIONS,
  PATTERNS,
  aiEvidence,
  chartRange,
  evidenceLevel,
  farmPoint,
  formatChange,
  formatDay,
  formatDiff,
  formatMm,
  formatNdvi,
  gridCell,
  monthShort,
  newFieldCheck,
  parseCoords,
  patternOf,
  satelliteCopy,
  statusOf,
} from '../src/agri/satellite.js';
import { agriStrings } from '../src/i18n/agri.js';

const demo = JSON.parse(readFileSync(new URL('../src/data/satelliteDemo.json', import.meta.url)));

test('the bundled demo is real data with a clear verdict', () => {
  const r = demo.report;
  assert.equal(r.radiusM, 500);
  assert.ok(r.series.length >= 10, 'a season of dates');
  assert.ok(r.years.length >= 5, 'several earlier years');
  assert.equal(r.verdict.status, 'much_lower');
  assert.ok(r.current.ndvi < Math.min(...r.years.map((y) => y.ndvi)), 'below every earlier year');
  assert.match(r.image.item, /^S2[ABC]_MSIL2A_\d{8}T/);
  assert.ok(r.image.cloud < 30, 'picture from the clearest recent scene');
  assert.ok(demo.place.ar && demo.place.fr);
  assert.ok(r.date >= '2026-01-01', 'the example is current data, not a 2023 replay');
});

test('the demo carries leaf water and rain, read with the same rules as the server', () => {
  const r = demo.report;
  assert.ok(Number.isFinite(r.current.ndmi), 'leaf water now');
  assert.ok(r.years.filter((y) => Number.isFinite(y.ndmi)).length >= 5, 'leaf water in earlier years');
  assert.ok(r.water && r.water.status, 'a leaf-water verdict');
  assert.ok(r.rain && r.rain.mm != null && r.rain.normal != null, 'the rain context');
  assert.equal(r.rain.windowDays, 60);
  assert.ok(PATTERNS[r.combined.pattern], 'a combined reading');
  // the combined reading is consistent with its two verdicts
  const low = (s) => s === 'lower' || s === 'much_lower';
  if (r.combined.pattern === 'not_water') assert.ok(low(r.verdict.status) && !low(r.water.status));
  if (r.combined.pattern === 'water_stress_set') assert.ok(low(r.verdict.status) && low(r.water.status));
  // a pass right after rain is flagged, and never counted for leaf water now
  assert.ok(r.current.waterDates <= r.current.dates);
  for (const w of r.rain.wetPasses) assert.equal(r.series.find((s) => s.date === w.date)?.wet, true, w.date);
});

const RAIN = { mm: 12, normal: 60, ratio: 0.2, status: 'dry', windowDays: 60, wetPasses: [] };
const make = (pattern, extra = {}) => ({
  ...demo.report,
  verdict: { ...demo.report.verdict, status: ['water_stress_set', 'not_water', 'green_drop'].includes(pattern) ? 'lower' : pattern === 'vigorous' ? 'higher' : pattern === 'insufficient' ? 'insufficient' : 'normal' },
  water: { status: ['water_stress_set', 'water_stress_early'].includes(pattern) ? 'lower' : pattern === 'green_drop' ? 'insufficient' : 'normal', diff: -0.03, median: -0.1 },
  rain: RAIN,
  current: { ...demo.report.current, waterDates: demo.report.current.dates }, // every pass counted
  combined: { pattern, rainExplains: false, rainNormal: false, wetSoil: false },
  ...extra,
});

test('the copy follows measured → meaning → causes → action, every key in both languages', () => {
  for (const pattern of Object.keys(PATTERNS)) {
    const c = satelliteCopy(make(pattern));
    assert.equal(c.pattern, pattern);
    for (const key of [c.titleKey, c.meaningKey, c.causesKey, c.todoKey, ...c.notes, `sat.lvl.${c.status}`, `sat.lvl.${c.waterStatus}`, `sat.rlvl.${c.rainStatus}`].filter(Boolean)) {
      for (const lang of ['ar', 'fr']) assert.ok(agriStrings[lang][key], `${lang} ${key}`);
    }
    // only a drop or a water warning sends the farmer out with causes
    assert.equal(Boolean(c.causesKey), PATTERNS[pattern].inspect, pattern);
  }
  // water patterns get water causes and water actions; another cause gets the other list
  assert.equal(satelliteCopy(make('water_stress_set')).causesKey, 'sat.causesWater');
  assert.equal(satelliteCopy(make('water_stress_early')).todoKey, 'sat.todoWaterEarly');
  assert.equal(satelliteCopy(make('not_water')).causesKey, 'sat.causesOther');
  assert.equal(satelliteCopy(make('green_drop')).causesKey, 'sat.causesBody', 'water not measured: every cause stays open');
  // the rain note says whether the rain agrees, or points to irrigation and roots
  const set = make('water_stress_set');
  assert.deepEqual(satelliteCopy({ ...set, combined: { ...set.combined, rainExplains: true } }).notes, ['sat.noteRainDry']);
  assert.deepEqual(satelliteCopy({ ...set, rain: { ...RAIN, status: 'normal' }, combined: { ...set.combined, rainNormal: true } }).notes, ['sat.noteRainNormal']);
  assert.deepEqual(satelliteCopy({ ...set, rain: { ...RAIN, status: 'wet' }, combined: { ...set.combined, rainNormal: true } }).notes, ['sat.noteRainWet']);
  // leaf water not compared at all because every recent pass followed rain
  const gd = make('green_drop');
  assert.ok(satelliteCopy({ ...gd, water: { status: 'insufficient', reason: 'wet_soil' } }).notes.includes('sat.noteWetOnly'));
  assert.equal(satelliteCopy(make('normal', { water: { status: 'insufficient' } })).meaningKey, 'sat.pmeaning.normalGreen');
  assert.equal(statusOf({ verdict: { status: 'weird' } }), 'insufficient');
});

test('a report saved before leaf water still reads, from greenness alone', () => {
  const old = { ...demo.report, water: undefined, rain: undefined, combined: undefined };
  assert.equal(patternOf({ ...old, verdict: { status: 'much_lower' } }), 'green_drop');
  assert.equal(patternOf({ ...old, verdict: { status: 'higher' } }), 'vigorous');
  assert.equal(patternOf({ ...old, verdict: { status: 'normal' } }), 'normal');
  assert.equal(patternOf({ ...old, verdict: { status: 'insufficient' } }), 'insufficient');
  const c = satelliteCopy({ ...old, verdict: { ...demo.report.verdict, status: 'lower' } });
  assert.equal(c.waterStatus, 'insufficient');
  assert.equal(c.rainStatus, 'unknown');
  assert.equal(c.causesKey, 'sat.causesBody');
});

test('the 2 × 2 reading puts the farm in one case, or none when leaf water was not compared', () => {
  assert.deepEqual(gridCell(make('water_stress_set')), { green: 'low', water: 'low' });
  assert.deepEqual(gridCell(make('water_stress_early')), { green: 'ok', water: 'low' });
  assert.deepEqual(gridCell(make('not_water')), { green: 'low', water: 'ok' });
  assert.deepEqual(gridCell(make('normal')), { green: 'ok', water: 'ok' });
  assert.deepEqual(gridCell(make('vigorous')), { green: 'ok', water: 'ok' });
  assert.equal(gridCell(make('green_drop')), null);
  assert.equal(gridCell(make('insufficient')), null);
  assert.equal(gridCell(make('normal', { water: { status: 'insufficient' } })), null);
});

test('numbers, changes and dates read right in each language', () => {
  assert.equal(formatNdvi(0.099, 'fr'), '0,099');
  assert.equal(formatNdvi(0.099, 'ar'), '0.099');
  assert.equal(formatNdvi(null, 'fr'), '–');
  assert.equal(formatNdvi(-0.065, 'fr'), '−0,065', 'a real minus sign');
  assert.equal(formatNdvi(-0.0001, 'ar'), '0.000', 'no minus on a rounded zero');
  assert.equal(formatDiff(0.032, 'fr'), '+0,032');
  assert.equal(formatDiff(-0.03, 'ar'), '\u2066−0.030\u2069', 'kept whole inside Arabic text');
  assert.equal(formatNdvi(-0.065, 'ar'), '\u2066−0.065\u2069');
  assert.equal(formatNdvi(0.085, 'ar'), '0.085', 'no isolate without a sign');
  assert.equal(formatChange(-0.336, 'ar'), '\u2066−34 %\u2069');
  assert.equal(formatDiff(0, 'fr'), '0,000');
  assert.equal(formatMm(28.5, 'fr'), '28,5');
  assert.equal(formatMm(34, 'ar'), '34');
  assert.equal(formatMm(null, 'fr'), '–');
  assert.equal(formatChange(-0.116), '−12 %');
  assert.equal(formatChange(0.05), '+5 %');
  assert.equal(formatDay('2023-04-25', 'fr'), '25 avril 2023');
  assert.equal(formatDay('2023-04-25', 'ar'), '25 أفريل 2023');
  assert.equal(monthShort('2023-01-10', 'fr'), 'jan.');
  assert.equal(monthShort('2023-05-10', 'fr'), 'mai');
});

test('charts never go flat, and only real GPS points in Tunisia are followed', () => {
  const r = chartRange([0.1, 0.101]);
  assert.ok(r.max - r.min >= 0.04);
  assert.deepEqual(farmPoint({ source: 'gps', lat: 34.58, lon: 10.33 }), { lat: 34.58, lon: 10.33 });
  assert.equal(farmPoint({ source: 'governorate', lat: 34.58, lon: 10.33 }), null, 'a governorate seat says nothing about a field');
  assert.equal(farmPoint({ source: 'gps', lat: 48.8, lon: 2.3 }), null);
  assert.equal(farmPoint(null), null);
});

test('three kinds of evidence stay apart; the AI never fills the farmer\'s part', () => {
  const c = newFieldCheck({ report: demo.report, point: { lat: demo.lat, lon: demo.lon }, crop: 'olive', now: '2026-11-22T10:00:00Z' });
  assert.equal(c.point, '34.5835,10.3270');
  assert.equal(c.satellite_observation.ndvi, demo.report.current.ndvi);
  assert.equal(c.satellite_observation.status, 'much_lower');
  assert.equal(c.satellite_observation.ndmi, demo.report.current.ndmi);
  assert.equal(c.satellite_observation.rainMm, demo.report.rain.mm);
  assert.equal(c.satellite_observation.pattern, demo.report.combined.pattern);
  assert.equal(c.ai_diagnosis, null);
  assert.equal(c.farmer_confirmation, null);
  assert.equal(evidenceLevel(c), 1);
  const ai = aiEvidence({ id: 'diag-1', createdAt: 'x', interpretation: { kind: 'possible', className: 'olive___peacock_spot' }, source: 'ml' });
  const withAi = { ...c, ai_diagnosis: ai };
  assert.equal(evidenceLevel(withAi), 2);
  assert.equal(withAi.farmer_confirmation, null, 'an AI answer is not a confirmation');
  assert.equal(evidenceLevel({ ...withAi, farmer_confirmation: { observed: 'water' } }), 3);
  assert.equal(evidenceLevel({ ...c, farmer_confirmation: { observed: 'nothing' } }), 3, 'the farmer can confirm without a photo');
  assert.equal(FARMER_OBSERVATIONS.length, 6);
});

test('typed coordinates: Google Maps form, French commas, only inside Tunisia', () => {
  assert.deepEqual(parseCoords('36.5012, 8.7801'), { lat: 36.5012, lon: 8.7801 });
  assert.deepEqual(parseCoords(' 34.5835 10.327 '), { lat: 34.5835, lon: 10.327 });
  assert.deepEqual(parseCoords('36,5012 8,7801'), { lat: 36.5012, lon: 8.7801 });
  assert.equal(parseCoords('48.8566, 2.3522'), null, 'Paris');
  assert.equal(parseCoords('36.5'), null);
  assert.equal(parseCoords('abc'), null);
});
