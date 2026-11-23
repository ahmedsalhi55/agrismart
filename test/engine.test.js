import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  tunisNow,
  normalizeOpenMeteo,
  sprayWindows,
  peacockSpotRisk,
  wetnessHoursNeeded,
  huttonDays,
  lateBlightRisk,
  weatherHazards,
  effectiveRain,
  irrigationNeed,
  buildInsights,
  todayFocus,
  weekRibbon,
} from '../src/agri/engine.js';

// ---------------------------------------------------------------- builders

/** 24 hourly rows for `date`; `fn(hour)` overrides fields. Defaults: calm, mild, dry. */
function day(date, fn = () => ({})) {
  return Array.from({ length: 24 }, (_, hour) => ({
    time: `${date}T${String(hour).padStart(2, '0')}:00`,
    date,
    hour,
    temp: 20,
    rh: 50,
    precip: 0,
    precipProb: 0,
    wind: 8,
    gust: 12,
    ...fn(hour),
  }));
}
const MIDNIGHT = { date: '2026-11-15', hour: 0 };

// ---------------------------------------------------------------- time & forecast

describe('time and forecast', () => {
  test('tunisNow is UTC+1 and rolls the date over at 23:00 UTC', () => {
    assert.deepEqual(tunisNow(Date.parse('2026-11-15T22:59:00Z')), { date: '2026-11-15', hour: 23 });
    assert.deepEqual(tunisNow(Date.parse('2026-11-15T23:30:00Z')), { date: '2026-11-16', hour: 0 });
  });

  test('normalizeOpenMeteo zips arrays and slices local times without Date parsing', () => {
    const f = normalizeOpenMeteo({
      hourly: {
        time: ['2026-11-15T00:00', '2026-11-15T01:00'],
        temperature_2m: [12.5, null],
        relative_humidity_2m: [91, 93],
        precipitation: [0.3, null],
        precipitation_probability: [70, 60],
        wind_speed_10m: [5, 6],
        wind_gusts_10m: [9, 10],
      },
      daily: {
        time: ['2026-11-15'],
        et0_fao_evapotranspiration: [2.1],
        temperature_2m_max: [21],
        temperature_2m_min: [11],
        precipitation_sum: [1.2],
        precipitation_probability_max: [70],
        wind_speed_10m_max: [14],
      },
    }, 123);
    assert.equal(f.fetchedAt, 123);
    assert.deepEqual(f.hours[0], {
      time: '2026-11-15T00:00', date: '2026-11-15', hour: 0, temp: 12.5, rh: 91,
      precip: 0.3, precipProb: 70, wind: 5, gust: 9,
    });
    assert.equal(f.hours[1].temp, null, 'missing value stays null, never 0');
    assert.equal(f.hours[1].precip, 0, 'missing precipitation is treated as dry');
    assert.equal(f.days[0].et0, 2.1);
  });

  test('normalizeOpenMeteo tolerates an empty or malformed payload', () => {
    assert.deepEqual(normalizeOpenMeteo(null, 1), { fetchedAt: 1, current: null, hours: [], days: [] });
  });

  test('current conditions are normalized', () => {
    const f = normalizeOpenMeteo({
      current: { time: '2026-11-15T13:00', temperature_2m: 21.4, relative_humidity_2m: 55, weather_code: 61, is_day: 1, wind_speed_10m: 9 },
    });
    assert.deepEqual(f.current, { time: '2026-11-15T13:00', temp: 21.4, rh: 55, code: 61, isDay: true, wind: 9 });
  });
});

// ---------------------------------------------------------------- spray windows

describe('spray windows', () => {
  test('a calm, dry, mild day is sprayable from 06:00 to 20:00', () => {
    const [d] = sprayWindows(day('2026-11-15'), MIDNIGHT);
    assert.deepEqual(d.windows, [{ start: 6, end: 20 }]);
  });

  test('no window in the 6 hours before rain, nor during it', () => {
    const hours = day('2026-11-15', (h) => (h === 15 ? { precip: 2, precipProb: 80 } : {}));
    const [d] = sprayWindows(hours, MIDNIGHT);
    // 09-14 are within 6h of the 15:00 rain; 15 is raining; 16+ clear again.
    assert.deepEqual(d.windows, [{ start: 6, end: 9 }, { start: 16, end: 20 }]);
  });

  test('wind, gusts and heat each block spraying', () => {
    const windy = day('2026-11-15', () => ({ wind: 20 }));
    const gusty = day('2026-11-15', () => ({ gust: 30 }));
    const hot = day('2026-11-15', () => ({ temp: 33 }));
    for (const hours of [windy, gusty, hot]) {
      assert.deepEqual(sprayWindows(hours, MIDNIGHT)[0].windows, []);
    }
  });

  test('past hours of today are never offered', () => {
    const [d] = sprayWindows(day('2026-11-15'), { date: '2026-11-15', hour: 17 });
    assert.deepEqual(d.windows, [{ start: 17, end: 20 }]);
  });

  test('windows shorter than 2 hours are dropped', () => {
    const hours = day('2026-11-15', (h) => (h === 7 || h > 7 ? { wind: 30 } : {}));
    assert.deepEqual(sprayWindows(hours, MIDNIGHT)[0].windows, []);
  });
});

// ---------------------------------------------------------------- olive peacock spot

describe('olive peacock spot', () => {
  test('wetness requirement follows the controlled-study thresholds', () => {
    assert.equal(wetnessHoursNeeded(5), 18);
    assert.equal(wetnessHoursNeeded(15), 12);
    assert.equal(wetnessHoursNeeded(25), 24);
  });

  test('14 wet hours at 15 °C meets the 12 h requirement: high', () => {
    const hours = day('2026-11-15', (h) => (h >= 4 && h < 18 ? { temp: 15, rh: 95 } : {}));
    const r = peacockSpotRisk(hours);
    assert.equal(r.level, 'high');
    assert.equal(r.runHours, 14);
    assert.equal(r.needed, 12);
  });

  test('8 wet hours at 15 °C is half-way or more: moderate', () => {
    const hours = day('2026-11-15', (h) => (h >= 4 && h < 12 ? { temp: 15, rh: 95 } : {}));
    assert.equal(peacockSpotRisk(hours).level, 'moderate');
  });

  test('rain counts as wet even when humidity is below 90 %', () => {
    const hours = day('2026-11-15', (h) => (h < 14 ? { temp: 14, rh: 70, precip: 1 } : {}));
    assert.equal(peacockSpotRisk(hours).level, 'high');
  });

  test('wet but too hot never counts', () => {
    const hours = day('2026-11-15', () => ({ temp: 30, rh: 98 }));
    assert.equal(peacockSpotRisk(hours).level, 'low');
  });

  test('a warm spell needs 24 h: 20 wet hours at 24 °C is only moderate', () => {
    const hours = day('2026-11-15', (h) => (h < 20 ? { temp: 24, rh: 95 } : {}));
    const r = peacockSpotRisk(hours);
    assert.equal(r.needed, 24);
    assert.equal(r.level, 'moderate');
  });

  test('a dry forecast is low', () => {
    assert.equal(peacockSpotRisk(day('2026-11-15')).level, 'low');
  });
});

// ---------------------------------------------------------------- late blight (Hutton)

describe('late blight — Hutton criteria', () => {
  const huttonDay = (date) => day(date, (h) => ({ temp: 14, rh: h < 8 ? 95 : 70 }));

  test('a Hutton day needs Tmin >= 10 and >= 6 humid hours', () => {
    const [d] = huttonDays(huttonDay('2026-11-15'));
    assert.equal(d.met, true);
    assert.equal(d.humidHours, 8);
    const cold = huttonDays(day('2026-11-15', (h) => ({ temp: h === 3 ? 9 : 14, rh: 95 })));
    assert.equal(cold[0].met, false, 'one hour below 10 °C breaks it');
    const dryish = huttonDays(day('2026-11-15', (h) => ({ temp: 14, rh: h < 5 ? 95 : 60 })));
    assert.equal(dryish[0].met, false, '5 humid hours is not enough');
  });

  test('two consecutive Hutton days: high', () => {
    const r = lateBlightRisk([...huttonDay('2026-11-15'), ...huttonDay('2026-11-16')]);
    assert.equal(r.level, 'high');
    assert.deepEqual(r.days, ['2026-11-15', '2026-11-16']);
  });

  test('one Hutton day: moderate; non-consecutive days do not make high', () => {
    const r = lateBlightRisk([...huttonDay('2026-11-15'), ...day('2026-11-16'), ...huttonDay('2026-11-17')]);
    assert.equal(r.level, 'moderate');
  });

  test('partial days are ignored rather than guessed', () => {
    const partial = huttonDay('2026-11-15').slice(0, 10);
    assert.deepEqual(huttonDays(partial), []);
  });
});

// ---------------------------------------------------------------- hazards & irrigation

describe('weather hazards', () => {
  test('heat, frost and wind thresholds', () => {
    const hz = weatherHazards([
      { date: 'a', tmax: 38, tmin: 20, windMax: 10 },
      { date: 'b', tmax: 43, tmin: 25, windMax: 10 },
      { date: 'c', tmax: 15, tmin: 2, windMax: 10 },
      { date: 'd', tmax: 12, tmin: -1, windMax: 10 },
      { date: 'e', tmax: 20, tmin: 10, windMax: 45 },
      { date: 'f', tmax: 37.9, tmin: 3.1, windMax: 39.9 },
    ]);
    const by = (date) => hz.filter((h) => h.date === date).map((h) => [h.kind, h.severity]);
    assert.deepEqual(by('a'), [['heat', 2]]);
    assert.deepEqual(by('b'), [['heat', 3]]);
    assert.deepEqual(by('c'), [['frost', 1]]);
    assert.deepEqual(by('d'), [['frost', 2]]);
    assert.deepEqual(by('e'), [['wind', 2]]);
    assert.deepEqual(by('f'), [], 'just under every threshold');
  });
});

describe('irrigation (FAO-56 estimate)', () => {
  test('light rain is ignored, heavier rain counts at 75 %', () => {
    assert.equal(effectiveRain(4), 0);
    assert.equal(effectiveRain(10), 7.5);
  });

  test('ETc = ET0 x Kc, minus effective rain, never negative', () => {
    const need = irrigationNeed(
      [
        { date: 'd1', et0: 5, rain: 0 },
        { date: 'd2', et0: 5, rain: 4 },
        { date: 'd3', et0: 5, rain: 20 },
      ],
      'olive'
    );
    assert.equal(need.kc, 0.7);
    assert.deepEqual(need.perDay.map((d) => Math.round(d.deficit * 100) / 100), [3.5, 3.5, 0]);
    assert.equal(need.totalMm, 7);
  });

  test('unknown crop or missing ET0 gives null, not a made-up number', () => {
    assert.equal(irrigationNeed([{ date: 'd', et0: 5, rain: 0 }], 'banana'), null);
    assert.equal(irrigationNeed([{ date: 'd', et0: null, rain: 0 }], 'olive'), null);
  });
});

// ---------------------------------------------------------------- insights

describe('insights', () => {
  const wetOliveWeek = {
    hours: [
      ...day('2026-11-15', (h) => (h >= 2 && h < 18 ? { temp: 15, rh: 96, precip: 0.5, precipProb: 80 } : {})),
      ...day('2026-11-16'),
    ],
    days: [
      { date: '2026-11-15', et0: 1.5, tmax: 18, tmin: 12, rain: 8, windMax: 12 },
      { date: '2026-11-16', et0: 3, tmax: 22, tmin: 11, rain: 0, windMax: 10 },
    ],
  };

  test('an olive farm in a wet spell gets peacock spot as its first insight', () => {
    const ins = buildInsights({ crops: ['olive'], irrigated: false }, wetOliveWeek, MIDNIGHT);
    assert.equal(ins[0].kind, 'peacock');
    assert.equal(ins[0].severity, 1, 'research-basis risk is capped at "watch"');
    assert.equal(ins[0].basis, 'research');
    assert.equal(todayFocus(ins).kind, 'peacock');
  });

  test('peacock spot is never raised for a farm without olives', () => {
    const ins = buildInsights({ crops: ['wheat'], irrigated: false }, wetOliveWeek, MIDNIGHT);
    assert.equal(ins.some((i) => i.kind === 'peacock'), false);
  });

  test('irrigation insight only for irrigated farms, one per crop', () => {
    const rainfed = buildInsights({ crops: ['olive', 'tomato'], irrigated: false }, wetOliveWeek, MIDNIGHT);
    const irrigated = buildInsights({ crops: ['olive', 'tomato'], irrigated: true }, wetOliveWeek, MIDNIGHT);
    assert.equal(rainfed.filter((i) => i.kind === 'irrigation').length, 0);
    assert.deepEqual(irrigated.filter((i) => i.kind === 'irrigation').map((i) => i.crops[0]), ['olive', 'tomato']);
  });

  test('a farm with no crops gets no spray advice', () => {
    const ins = buildInsights({ crops: [], irrigated: false }, wetOliveWeek, MIDNIGHT);
    assert.equal(ins.some((i) => i.kind === 'spray' || i.kind === 'sprayNone'), false);
  });

  test('insights are ordered by severity, then date', () => {
    const ins = buildInsights({ crops: ['olive'], irrigated: true }, wetOliveWeek, MIDNIGHT);
    for (let i = 1; i < ins.length; i += 1) {
      const a = ins[i - 1];
      const b = ins[i];
      assert.ok(a.severity > b.severity || (a.severity === b.severity && a.date <= b.date));
    }
  });

  test('week ribbon classifies each day', () => {
    const ribbon = weekRibbon(
      {
        hours: [],
        days: [
          { date: '2026-11-15', tmax: 40, tmin: 25, rain: 0, windMax: 10 },
          { date: '2026-11-16', tmax: 12, tmin: 1, rain: 0, windMax: 10 },
          { date: '2026-11-17', tmax: 18, tmin: 10, rain: 6, windMax: 10 },
          { date: '2026-11-18', tmax: 20, tmin: 10, rain: 0, windMax: 50 },
          { date: '2026-11-19', tmax: 22, tmin: 12, rain: 0, windMax: 10 },
        ],
      },
      [],
      MIDNIGHT
    );
    assert.deepEqual(ribbon.map((d) => d.sky), ['heat', 'frost', 'rain', 'wind', 'clear']);
  });
});

// ---------------------------------------------------------------- real forecast

describe('real Open-Meteo forecast (Sfax fixture)', () => {
  const json = JSON.parse(readFileSync(new URL('./fixtures/open-meteo-sfax.json', import.meta.url), 'utf8'));
  const forecast = normalizeOpenMeteo(json, 0);
  const now = { date: forecast.days[0].date, hour: 0 };

  test('normalizes a full week', () => {
    assert.equal(forecast.hours.length, 168);
    assert.equal(forecast.days.length, 7);
    assert.ok(forecast.days.every((d) => typeof d.et0 === 'number'), 'ET0 present every day');
  });

  test('the whole pipeline runs and produces sane, well-formed output', () => {
    const ins = buildInsights({ crops: ['olive', 'tomato', 'citrus'], irrigated: true }, forecast, now);
    for (const i of ins) {
      assert.ok(['model', 'research', 'guidance', 'estimate'].includes(i.basis), `basis on ${i.id}`);
      assert.ok(i.severity >= 0 && i.severity <= 3);
      assert.match(i.date, /^\d{4}-\d{2}-\d{2}$/);
    }
    const irr = ins.find((i) => i.kind === 'irrigation' && i.crops[0] === 'olive');
    assert.ok(irr, 'irrigated olive farm gets a water estimate');
    assert.ok(irr.params.daily > 0 && irr.params.daily < 10, `olive daily need ${irr.params.daily} mm is plausible`);
    const ribbon = weekRibbon(forecast, ins, now);
    assert.equal(ribbon.length, 7);
  });
});
