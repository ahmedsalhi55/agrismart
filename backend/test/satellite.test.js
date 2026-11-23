import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { bootApp } from './helpers.js';

/*
 * A fake Planetary Computer: STAC search (a scene every 10 days, one date also in an
 * older processing, one cloudy date), item lookup, zonal statistics and PNG renders.
 * NDVI: 0.12 in earlier years, 0.09 in 2023 — the drought the demo shows.
 * NDMI (expressions with B11): 0.00 in earlier years, −0.05 in 2023.
 * And a fake Open-Meteo archive: 1 mm a day, 0.2 mm a day in 2023 (a dry spring).
 */
const seen = { stats: [], searches: 0, renders: 0 };
const CLOUDY = '2023-05-05';
const RAIN_DOWN = '2023-05-25'; // the rain archive fails for reports on this date
// a shower the day before two passes; on those passes the fake NDMI reads wet soil (+0.2)
const SHOWER = ['2023-05-14', '2019-05-14'];
const AFTER_SHOWER = ['2023-05-15', '2019-05-15'];

function scenesBetween(from, to) {
  const out = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 10 * 86400000) {
    const d = new Date(t).toISOString().slice(0, 10);
    const ymd = d.replace(/-/g, '');
    const pb = d >= '2022-01-25' ? '05.09' : '02.14';
    out.push({ id: `S2A_MSIL2A_${ymd}T100031_R122_T32SPD_${ymd}T120000`, properties: { datetime: `${d}T10:00:31Z`, 'eo:cloud_cover': 3, 's2:processing_baseline': pb } });
    if (d === '2023-04-25') {
      // the same date in an older processing: must be dropped
      out.push({ id: `S2A_MSIL2A_${ymd}T100031_R122_T32SPD_${ymd}T090000`, properties: { datetime: `${d}T10:00:31Z`, 'eo:cloud_cover': 3, 's2:processing_baseline': '04.00' } });
    }
  }
  return out;
}

let pc;
before(async () => {
  pc = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const json = (o) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(o));
      };
      if (url.pathname.endsWith('/search')) {
        seen.searches += 1;
        const [from, to] = JSON.parse(body).datetime.split('/').map((s) => s.slice(0, 10));
        return json({ features: scenesBetween(from, to) });
      }
      if (url.pathname.includes('/collections/sentinel-2-l2a/items/')) {
        const id = decodeURIComponent(url.pathname.split('/').pop());
        return json({ id, properties: { 's2:processing_baseline': id.includes('_2023') ? '05.09' : '02.14' } });
      }
      if (url.pathname.endsWith('/statistics')) {
        const item = url.searchParams.get('item');
        const d = `${item.slice(11, 15)}-${item.slice(15, 17)}-${item.slice(17, 19)}`;
        if (url.searchParams.get('assets') === 'SCL') {
          const hist = d === CLOUDY ? [[40, 60], [4, 9]] : [[90, 10], [4, 5]];
          return json({ properties: { statistics: { SCL_b1: { histogram: hist } } } });
        }
        const expr = url.searchParams.get('expression');
        seen.stats.push({ d, expr });
        const water = expr.includes('B11');
        const v = water ? (d.startsWith('2023') ? -0.05 : 0) + (AFTER_SHOWER.includes(d) ? 0.2 : 0) : d.startsWith('2023') ? 0.09 : 0.12;
        return json({ properties: { statistics: { [expr]: { median: v } } } });
      }
      if (url.pathname.endsWith('/rain')) {
        seen.rain = (seen.rain || 0) + 1;
        const from = url.searchParams.get('start_date');
        const to = url.searchParams.get('end_date');
        if (to === RAIN_DOWN) {
          res.writeHead(500);
          return res.end();
        }
        const time = [];
        const mm = [];
        for (let t = Date.parse(from); t <= Date.parse(to); t += 86400000) {
          const d = new Date(t).toISOString().slice(0, 10);
          time.push(d);
          mm.push(SHOWER.includes(d) ? 9 : d.startsWith('2023') ? 0.2 : 1);
        }
        return json({ daily: { time, precipitation_sum: mm } });
      }
      if (url.pathname.includes('/bbox/')) {
        seen.renders += 1;
        res.writeHead(200, { 'content-type': 'image/png' });
        return res.end(Buffer.from('PNGFAKE'));
      }
      res.writeHead(404);
      return res.end();
    });
  });
  await new Promise((r) => pc.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${pc.address().port}`;
  process.env.SATELLITE_STAC_URL = `${base}/stac/search`;
  process.env.SATELLITE_DATA_URL = `${base}/data/item`;
  process.env.SATELLITE_RAIN_URL = `${base}/rain`;
});

after(() => pc?.close());

// ------------------------------------------------------------------ the method

test('the 2022 offset is removed from newer scenes only', async () => {
  const { ndviExpression } = await import('../src/services/satellite.js');
  assert.equal(ndviExpression({ id: 'a', properties: { 's2:processing_baseline': '05.09' } }), '(B08-B04)/(B08+B04-2000)');
  assert.equal(ndviExpression({ id: 'b', properties: { 's2:processing_baseline': '04.00' } }), '(B08-B04)/(B08+B04-2000)');
  assert.equal(ndviExpression({ id: 'c', properties: { 's2:processing_baseline': '02.14' } }), '(B08-B04)/(B08+B04)');
});

test('one scene per date, the newest processing kept', async () => {
  const { dedupeScenes } = await import('../src/services/satellite.js');
  const s = dedupeScenes(scenesBetween('2023-04-25', '2023-04-25'));
  assert.equal(s.length, 1);
  assert.match(s[0].item.id, /T120000$/);
});

test('only clear pixels count (vegetation, soil, water, unclassified)', async () => {
  const { clearShare } = await import('../src/services/satellite.js');
  assert.equal(clearShare([[90, 10], [4, 5]]), 1);
  assert.equal(clearShare([[40, 60], [4, 9]]), 0.4, 'class 9 is cloud');
  assert.equal(clearShare([[50, 25, 25], [3, 8, 10]]), 0, 'shadow, cloud, cirrus');
  assert.equal(clearShare(null), 0);
});

test('the verdict compares with the same weeks of earlier years', async () => {
  const { verdict } = await import('../src/services/satellite.js');
  const years = [0.12, 0.13, 0.11, 0.125].map((ndvi, i) => ({ year: 2018 + i, ndvi }));
  assert.equal(verdict(0.09, years).status, 'much_lower', 'below every year');
  assert.equal(verdict(0.09, years).rank, 1);
  assert.equal(verdict(0.1, [...years, { year: 2017, ndvi: 0.095 }]).status, 'lower', '≥ 15 % under the median, not the lowest');
  assert.equal(verdict(0.12, years).status, 'normal');
  assert.equal(verdict(0.2, years).status, 'higher');
  assert.equal(verdict(0.1, years.slice(0, 2)).status, 'insufficient', 'fewer than 3 years');
  assert.equal(verdict(null, years).status, 'insufficient', 'no clear date now');
});

test('the leaf-water verdict compares in index points, against how much years vary', async () => {
  const { waterVerdict, ndmiExpression } = await import('../src/services/satellite.js');
  assert.equal(ndmiExpression({ properties: { 's2:processing_baseline': '05.09' } }), '(B8A-B11)/(B8A+B11-2000)');
  assert.equal(ndmiExpression({ properties: { 's2:processing_baseline': '02.14' } }), '(B8A-B11)/(B8A+B11)');
  const years = [-0.06, -0.05, -0.07, -0.055, -0.065].map((ndmi, i) => ({ year: 2018 + i, ndmi }));
  // median −0.06, MAD 0.005 → scale max(0.0074, 0.01) = 0.01
  assert.equal(waterVerdict(-0.1, years).status, 'much_lower', 'below every year by ≥ 0.02');
  assert.equal(waterVerdict(-0.1, years).diff, -0.04);
  assert.equal(waterVerdict(-0.085, years).status, 'much_lower');
  assert.equal(waterVerdict(-0.075, years).status, 'normal', 'below every year but by less than 0.02');
  assert.equal(waterVerdict(-0.06, years).status, 'normal');
  assert.equal(waterVerdict(-0.04, years).status, 'higher');
  // a wide spread: 0.03 under the median is within normal variation
  const wide = [-0.02, -0.1, -0.06, -0.14, 0.02].map((ndmi, i) => ({ year: 2018 + i, ndmi }));
  assert.equal(waterVerdict(-0.09, wide).status, 'normal');
  // a tight spread with a lower year: 1.5 deviations and 0.02 under → lower
  const tight = [-0.06, -0.06, -0.06, -0.061, -0.1].map((ndmi, i) => ({ year: 2018 + i, ndmi }));
  assert.equal(waterVerdict(-0.085, tight).status, 'lower');
  assert.equal(waterVerdict(-0.1, years.slice(0, 2)).status, 'insufficient');
  assert.equal(waterVerdict(null, years).status, 'insufficient');
  assert.equal(waterVerdict(null, years, { wetOnly: true }).reason, 'wet_soil', 'every recent pass right after rain');
});

test('greenness and leaf water read together', async () => {
  const { combinedReading } = await import('../src/services/satellite.js');
  const s = (status) => ({ status });
  const dry = { status: 'dry', wetPasses: [] };
  assert.equal(combinedReading(s('much_lower'), s('lower'), dry).pattern, 'water_stress_set');
  assert.equal(combinedReading(s('normal'), s('much_lower'), dry).pattern, 'water_stress_early');
  assert.equal(combinedReading(s('lower'), s('normal'), dry).pattern, 'not_water');
  assert.equal(combinedReading(s('lower'), s('insufficient'), dry).pattern, 'green_drop');
  assert.equal(combinedReading(s('normal'), s('normal'), dry).pattern, 'normal');
  assert.equal(combinedReading(s('higher'), s('higher'), dry).pattern, 'vigorous');
  assert.equal(combinedReading(s('higher'), s('insufficient'), null).pattern, 'vigorous');
  assert.equal(combinedReading(s('insufficient'), s('lower'), dry).pattern, 'insufficient');
  assert.equal(combinedReading(s('lower'), s('lower'), dry).rainExplains, true);
  assert.equal(combinedReading(s('lower'), s('lower'), { status: 'normal', wetPasses: [] }).rainNormal, true);
  assert.equal(combinedReading(s('lower'), s('normal'), dry).rainExplains, false, 'rain only explains a water pattern');
  assert.equal(combinedReading(s('normal'), s('normal'), { status: 'wet', wetPasses: [{ date: '2023-05-01', mm: 12 }] }).wetSoil, true);
  assert.equal(combinedReading(s('normal'), s('normal'), null).wetSoil, false);
});

test('rain context: same 60 days of earlier years, dry season without percentages', async () => {
  const { rainContext } = await import('../src/services/rain.js');
  const daily = new Map();
  for (let t = Date.parse('2017-01-01'); t <= Date.parse('2023-05-15'); t += 86400000) {
    const d = new Date(t).toISOString().slice(0, 10);
    daily.set(d, d.startsWith('2023') ? 0.2 : 1);
  }
  daily.set('2023-05-12', 6); // a shower two days before a pass
  const r = rainContext(daily, { date: '2023-05-15', passes: ['2023-05-14', '2023-04-20'] });
  assert.equal(r.from, '2023-03-17');
  assert.equal(r.to, '2023-05-15');
  assert.equal(r.mm, 17.8, '59 × 0.2 + 6');
  assert.equal(r.normal, 60);
  assert.equal(r.status, 'dry');
  assert.equal(r.ratio, 0.3);
  assert.deepEqual(r.years.map((y) => y.year), [2017, 2018, 2019, 2020, 2021, 2022]);
  assert.deepEqual(r.wetPasses, [{ date: '2023-05-14', mm: 6.4 }]);

  // a dry season (normal under 5 mm): no ratio; wet only from 10 mm
  const summer = new Map([...daily].map(([d]) => [d, 0]));
  summer.set('2023-05-01', 4);
  const s1 = rainContext(summer, { date: '2023-05-15' });
  assert.equal(s1.status, 'normal');
  assert.equal(s1.ratio, null);
  summer.set('2023-05-02', 8);
  assert.equal(rainContext(summer, { date: '2023-05-15' }).status, 'wet');

  // more than 10 % of the days missing → unknown, never a guess
  const gappy = new Map([...daily].filter(([d]) => !(d >= '2023-04-01' && d <= '2023-04-10')));
  const g = rainContext(gappy, { date: '2023-05-15' });
  assert.equal(g.mm, null);
  assert.equal(g.status, 'unknown');
  // 29 February has no twin in common years: the window ends on 28 February
  assert.equal(rainContext(daily, { date: '2020-02-29' }).years.length, 3);
});

// ------------------------------------------------------------------ the API

let ctx;
before(async () => {
  ctx = await bootApp();
});
after(() => ctx?.close());

test('GET /api/satellite/report: series, baseline years and verdict from real-shaped data', async () => {
  const r = await ctx.call('GET', '/api/satellite/report?lat=34.5835&lon=10.327&date=2023-05-15');
  assert.equal(r.status, 200);
  const b = r.body;
  assert.equal(b.radiusM, 500);
  assert.ok(b.series.length > 10);
  assert.equal(b.series.find((p) => p.date === CLOUDY).ndvi, null, 'cloudy date kept in the list, not measured');
  assert.equal(b.current.ndvi, 0.09);
  assert.deepEqual(b.years.map((y) => y.year), [2017, 2018, 2019, 2020, 2021, 2022]);
  assert.ok(b.years.every((y) => y.ndvi === 0.12));
  assert.equal(b.verdict.status, 'much_lower');
  assert.equal(b.verdict.change, -0.25);
  // leaf water, from the same clear dates (20 m bands, same offset rule)
  assert.equal(b.current.ndmi, -0.05);
  assert.ok(b.years.every((y) => y.ndmi === 0));
  assert.equal(b.series.find((p) => p.date === CLOUDY).ndmi, null);
  // the pass right after the shower: shown, flagged wet, left out of the comparison
  const wetPass = b.series.find((p) => p.date === '2023-05-15');
  assert.ok(wetPass, 'the fake STAC has a pass on 2023-05-15');
  assert.equal(wetPass.wet, true);
  assert.equal(wetPass.ndmi, 0.15);
  assert.equal(b.current.waterDates, b.current.dates - 1);
  assert.equal(b.years.find((y) => y.year === 2019).waterDates, b.years.find((y) => y.year === 2019).dates - 1);
  assert.deepEqual(b.rain.wetPasses, [{ date: '2023-05-15', mm: 9.4 }]);
  assert.equal(b.water.status, 'much_lower');
  assert.equal(b.water.diff, -0.05);
  // rain: a dry spring against 60 mm in the same 60 days of earlier years
  assert.equal(b.rain.mm, 20.8, '59 days at 0.2 mm and the 9 mm shower');
  assert.equal(b.rain.normal, 60);
  assert.equal(b.rain.status, 'dry');
  assert.deepEqual(b.combined, { pattern: 'water_stress_set', rainExplains: true, rainNormal: false, wetSoil: true });
  assert.ok(seen.stats.filter((s) => s.expr.includes('B11') && s.d >= '2022-01-25').every((s) => s.expr === '(B8A-B11)/(B8A+B11-2000)'));
  assert.match(b.image.item, /^S2A_MSIL2A_2023/);
  // every 2023 date used the offset-corrected formula, every 2017–2021 date the plain one
  assert.ok(seen.stats.filter((s) => s.d >= '2022-01-25').every((s) => s.expr.includes('-2000')));
  assert.ok(seen.stats.filter((s) => s.d < '2022-01-25').every((s) => !s.expr.includes('-2000')));
});

test('a report is cached: the second call reads nothing upstream', async () => {
  const before2 = seen.searches;
  const r = await ctx.call('GET', '/api/satellite/report?lat=34.5835&lon=10.327&date=2023-05-15');
  assert.equal(r.status, 200);
  assert.equal(seen.searches, before2);
});

test('without the rain archive the report still comes, with rain null', async () => {
  const r = await ctx.call('GET', `/api/satellite/report?lat=34.5835&lon=10.327&date=${RAIN_DOWN}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.rain, null);
  assert.equal(r.body.combined.pattern, 'water_stress_set');
  assert.equal(r.body.combined.rainExplains, false);
});

test('only Tunisian points and real dates are accepted', async () => {
  for (const q of ['lat=48.85&lon=2.35', 'lat=34.5&lon=abc', 'lat=34.58&lon=10.33&date=2030-01-01', 'lat=34.58&lon=10.33&date=2015-05-01', 'lat=34.58&lon=10.33&date=yesterday']) {
    assert.equal((await ctx.call('GET', `/api/satellite/report?${q}`)).status, 400, q);
  }
});

test('GET /api/satellite/image renders once, then serves from cache', async () => {
  const q = 'item=S2A_MSIL2A_20230425T100031_R122_T32SPD_20230425T120000&kind=ndvi&lat=34.5835&lon=10.327';
  const r1 = await fetch(`${ctx.baseUrl}/api/satellite/image?${q}`);
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get('content-type'), 'image/png');
  await fetch(`${ctx.baseUrl}/api/satellite/image?${q}`);
  assert.equal(seen.renders, 1);
  assert.equal((await fetch(`${ctx.baseUrl}/api/satellite/image?item=../../etc&kind=ndvi&lat=34.58&lon=10.33`)).status, 400);
  assert.equal((await fetch(`${ctx.baseUrl}/api/satellite/image?${q.replace('ndvi', 'thermal')}`)).status, 400);
});
