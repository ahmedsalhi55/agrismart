/**
 * Agronomic intelligence engine — pure functions, no I/O, no React.
 *
 * Input is a normalized forecast (see normalizeOpenMeteo); output is a ranked list
 * of "insights" the UI renders through i18n. Every insight carries a `basis`:
 *
 *   'model'    — a published, field-validated disease model (validated elsewhere,
 *                not in Tunisia — the UI must say so)
 *   'research' — thresholds from controlled studies, not a validated field model
 *   'guidance' — widely used agronomic good practice
 *   'estimate' — a calculation from forecast data with stated simplifications
 *
 * Nothing here recommends a product. Treatment timing is phrased as "if you plan a
 * treatment", never "spray X".
 */
import { CROPS, LATE_BLIGHT_HOSTS } from './crops.js';

// ---------------------------------------------------------------- time

/** Tunisia is UTC+1 all year (no DST since 2009), so local time needs no tz database. */
export const TUNISIA_UTC_OFFSET_MS = 60 * 60 * 1000;

/** { date: 'YYYY-MM-DD', hour: 0-23 } in Tunisian local time. */
export function tunisNow(nowMs = Date.now()) {
  const iso = new Date(nowMs + TUNISIA_UTC_OFFSET_MS).toISOString();
  return { date: iso.slice(0, 10), hour: Number(iso.slice(11, 13)) };
}

// ---------------------------------------------------------------- forecast

export const OPEN_METEO_HOURLY = [
  'temperature_2m',
  'relative_humidity_2m',
  'precipitation',
  'precipitation_probability',
  'wind_speed_10m',
  'wind_gusts_10m',
];
export const OPEN_METEO_DAILY = [
  'et0_fao_evapotranspiration',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
  'precipitation_probability_max',
  'wind_speed_10m_max',
];

export const OPEN_METEO_CURRENT = [
  'temperature_2m',
  'relative_humidity_2m',
  'weather_code',
  'is_day',
  'wind_speed_10m',
];

export function buildOpenMeteoUrl(lat, lon, days = 7) {
  const q = [
    `latitude=${Number(lat).toFixed(3)}`,
    `longitude=${Number(lon).toFixed(3)}`,
    `current=${OPEN_METEO_CURRENT.join(',')}`,
    `hourly=${OPEN_METEO_HOURLY.join(',')}`,
    `daily=${OPEN_METEO_DAILY.join(',')}`,
    'timezone=Africa%2FTunis',
    `forecast_days=${days}`,
  ];
  return `https://api.open-meteo.com/v1/forecast?${q.join('&')}`;
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Open-Meteo JSON -> { hours[], days[] }. Times are already Tunisian local time
 * (timezone=Africa/Tunis) as 'YYYY-MM-DDTHH:MM', so they are sliced, never parsed
 * through Date — that would reintroduce the device's timezone.
 */
export function normalizeOpenMeteo(json, fetchedAt = Date.now()) {
  const h = json?.hourly || {};
  const d = json?.daily || {};
  const hours = (h.time || []).map((time, i) => ({
    time,
    date: time.slice(0, 10),
    hour: Number(time.slice(11, 13)),
    temp: num(h.temperature_2m?.[i]),
    rh: num(h.relative_humidity_2m?.[i]),
    precip: num(h.precipitation?.[i]) ?? 0,
    precipProb: num(h.precipitation_probability?.[i]),
    wind: num(h.wind_speed_10m?.[i]),
    gust: num(h.wind_gusts_10m?.[i]),
  }));
  const days = (d.time || []).map((date, i) => ({
    date,
    et0: num(d.et0_fao_evapotranspiration?.[i]),
    tmax: num(d.temperature_2m_max?.[i]),
    tmin: num(d.temperature_2m_min?.[i]),
    rain: num(d.precipitation_sum?.[i]) ?? 0,
    precipProbMax: num(d.precipitation_probability_max?.[i]),
    windMax: num(d.wind_speed_10m_max?.[i]),
  }));
  const c = json?.current;
  const current = c
    ? {
        time: c.time || null,
        temp: num(c.temperature_2m),
        rh: num(c.relative_humidity_2m),
        code: num(c.weather_code),
        isDay: c.is_day === 1 || c.is_day === true,
        wind: num(c.wind_speed_10m),
      }
    : null;
  return { fetchedAt, current, hours, days };
}

// ---------------------------------------------------------------- spray windows

/**
 * Hours suitable for applying a treatment, per day. Basis: 'guidance' — common
 * product-label and extension advice: low wind (drift), no rain soon after
 * (wash-off), not in heat (evaporation, phytotoxicity), daylight. Always defer to
 * the product label.
 */
export const SPRAY = {
  maxWind: 15, // km/h
  maxGust: 25, // km/h
  minTemp: 5,
  maxTemp: 28,
  rainFreeHoursAfter: 6,
  rainMm: 0.2,
  rainProb: 40, // %
  firstHour: 6,
  lastHour: 19, // window may start up to 19:00
  minWindowHours: 2,
};

function hourIsSprayable(hours, i) {
  const x = hours[i];
  if (x.hour < SPRAY.firstHour || x.hour > SPRAY.lastHour) return false;
  if (x.wind == null || x.wind >= SPRAY.maxWind) return false;
  if (x.gust != null && x.gust >= SPRAY.maxGust) return false;
  if (x.temp == null || x.temp < SPRAY.minTemp || x.temp > SPRAY.maxTemp) return false;
  if (x.precip > 0) return false;
  let rain = 0;
  for (let k = i + 1; k <= i + SPRAY.rainFreeHoursAfter && k < hours.length; k += 1) {
    rain += hours[k].precip;
    if (hours[k].precipProb != null && hours[k].precipProb >= SPRAY.rainProb) return false;
  }
  return rain < SPRAY.rainMm;
}

/** [{ date, windows: [{ start, end }] }] — end is exclusive; past hours of today skipped. */
export function sprayWindows(hours, now = tunisNow()) {
  const byDate = new Map();
  let run = null;
  const close = () => {
    if (run && run.end - run.start >= SPRAY.minWindowHours) {
      if (!byDate.has(run.date)) byDate.set(run.date, []);
      byDate.get(run.date).push({ start: run.start, end: run.end });
    }
    run = null;
  };
  hours.forEach((x, i) => {
    const past = x.date < now.date || (x.date === now.date && x.hour < now.hour);
    const ok = !past && hourIsSprayable(hours, i);
    if (ok && run && run.date === x.date && run.end === x.hour) {
      run.end = x.hour + 1;
    } else {
      close();
      if (ok) run = { date: x.date, start: x.hour, end: x.hour + 1 };
    }
  });
  close();
  const dates = [...new Set(hours.map((x) => x.date))];
  return dates.map((date) => ({ date, windows: byDate.get(date) || [] }));
}

// ---------------------------------------------------------------- olive peacock spot

/**
 * Olive peacock spot (Venturia oleaginea / Spilocaea oleagina) infection risk.
 * Basis: 'research'. Conidia need free water; minimum leaf-wetness for infection in
 * controlled studies is ~18 h at 5 °C, 12 h at 10–20 °C and 24 h at 25 °C, with an
 * optimum near 15–20 °C. Leaf wetness is not forecast, so an hour counts as wet when
 * it rains or relative humidity is >= 90 % — an approximation the UI must disclose.
 * Not a field-validated Tunisian model.
 */
export const PEACOCK = { minTemp: 5, maxTemp: 25, wetRh: 90, wetPrecip: 0.1 };

export function wetnessHoursNeeded(meanTemp) {
  if (meanTemp < 7.5) return 18;
  if (meanTemp > 22.5) return 24;
  return 12;
}

export function peacockSpotRisk(hours) {
  let best = null;
  let start = -1;
  const consider = (endIdx) => {
    if (start < 0) return;
    const span = hours.slice(start, endIdx);
    const runHours = span.length;
    const meanTemp = span.reduce((s, x) => s + x.temp, 0) / runHours;
    const needed = wetnessHoursNeeded(meanTemp);
    const ratio = runHours / needed;
    if (!best || ratio > best.ratio) {
      best = { ratio, runHours, needed, meanTemp, date: span[0].date, startHour: span[0].hour };
    }
  };
  hours.forEach((x, i) => {
    const wet =
      (x.precip >= PEACOCK.wetPrecip || (x.rh != null && x.rh >= PEACOCK.wetRh)) &&
      x.temp != null &&
      x.temp >= PEACOCK.minTemp &&
      x.temp <= PEACOCK.maxTemp;
    if (wet && start < 0) start = i;
    if (!wet && start >= 0) {
      consider(i);
      start = -1;
    }
  });
  consider(hours.length);
  if (!best) return { level: 'low', runHours: 0 };
  const level = best.ratio >= 1 ? 'high' : best.ratio >= 0.5 ? 'moderate' : 'low';
  return { level, ...best, meanTemp: Math.round(best.meanTemp * 10) / 10 };
}

// ---------------------------------------------------------------- late blight

/**
 * Late blight (Phytophthora infestans) — Hutton Criteria. Basis: 'model'.
 * A "Hutton day" has minimum temperature >= 10 °C and >= 6 hours with RH >= 90 %;
 * two consecutive Hutton days make a high-risk period. Validated for potato in Great
 * Britain (AHDB, 2017). The same pathogen causes tomato late blight, but the criteria
 * are not validated for tomato or for Tunisia — the UI says so.
 */
export const HUTTON = { minTemp: 10, rh: 90, rhHours: 6 };

export function huttonDays(hours) {
  const byDate = new Map();
  for (const x of hours) {
    if (!byDate.has(x.date)) byDate.set(x.date, []);
    byDate.get(x.date).push(x);
  }
  return [...byDate.entries()]
    .filter(([, hs]) => hs.length >= 20) // need (nearly) a whole day of data
    .map(([date, hs]) => {
      const temps = hs.map((x) => x.temp).filter((t) => t != null);
      const tmin = temps.length ? Math.min(...temps) : null;
      const humidHours = hs.filter((x) => x.rh != null && x.rh >= HUTTON.rh).length;
      const met = tmin != null && tmin >= HUTTON.minTemp && humidHours >= HUTTON.rhHours;
      return { date, tmin, humidHours, met };
    });
}

export function lateBlightRisk(hours) {
  const days = huttonDays(hours);
  for (let i = 1; i < days.length; i += 1) {
    if (days[i - 1].met && days[i].met) {
      return { level: 'high', date: days[i - 1].date, days: [days[i - 1].date, days[i].date] };
    }
  }
  const one = days.find((d) => d.met);
  if (one) return { level: 'moderate', date: one.date, days: [one.date] };
  return { level: 'low', days: [] };
}

// ---------------------------------------------------------------- weather hazards

/** Basis: 'guidance'. Heat >= 38 °C matches the app's existing heat-stress alert. */
export const HAZARD = { heatHigh: 38, heatExtreme: 42, frostHigh: 0, frostWatch: 3, windHigh: 40, windExtreme: 60 };

export function weatherHazards(days) {
  const out = [];
  for (const d of days) {
    if (d.tmax != null && d.tmax >= HAZARD.heatHigh) {
      out.push({ kind: 'heat', date: d.date, severity: d.tmax >= HAZARD.heatExtreme ? 3 : 2, value: d.tmax });
    }
    if (d.tmin != null && d.tmin <= HAZARD.frostWatch) {
      out.push({ kind: 'frost', date: d.date, severity: d.tmin <= HAZARD.frostHigh ? 2 : 1, value: d.tmin });
    }
    if (d.windMax != null && d.windMax >= HAZARD.windHigh) {
      out.push({ kind: 'wind', date: d.date, severity: d.windMax >= HAZARD.windExtreme ? 3 : 2, value: d.windMax });
    }
  }
  return out;
}

// ---------------------------------------------------------------- irrigation

/**
 * Crop water need. Basis: 'estimate'. ETc = ET0 x Kc (FAO-56), with ET0 from the
 * forecast and Kc the crop's mid-season coefficient. Effective rain uses a deliberate
 * simplification: falls under 5 mm are assumed lost to evaporation, larger ones count
 * at 75 %. 1 mm of water = 1 litre per square metre.
 */
export const IRRIGATION = { lightRainMm: 5, effectiveShare: 0.75 };

export function effectiveRain(mm) {
  return mm > IRRIGATION.lightRainMm ? mm * IRRIGATION.effectiveShare : 0;
}

export function irrigationNeed(days, cropId) {
  const kc = CROPS[cropId]?.kc;
  if (!kc) return null;
  const perDay = days
    .filter((d) => d.et0 != null)
    .map((d) => {
      const etc = d.et0 * kc;
      const eff = effectiveRain(d.rain);
      return { date: d.date, et0: d.et0, etc, effectiveRain: eff, deficit: Math.max(0, etc - eff) };
    });
  if (!perDay.length) return null;
  const totalMm = perDay.reduce((s, d) => s + d.deficit, 0);
  return {
    crop: cropId,
    kc,
    perDay,
    totalMm: Math.round(totalMm * 10) / 10,
    avgDailyMm: Math.round((totalMm / perDay.length) * 10) / 10,
    days: perDay.length,
  };
}

/**
 * Litres per day for a plot: 1 mm of water over 1 m² is 1 litre. Returns null when
 * the plot has no area, rather than guessing one.
 */
export function plotLitresPerDay(dailyMm, areaM2) {
  const a = Number(areaM2);
  if (!Number.isFinite(a) || a <= 0 || !Number.isFinite(dailyMm)) return null;
  return Math.round(dailyMm * a);
}

// ---------------------------------------------------------------- insights

const LEVEL_SEVERITY = { low: 0, moderate: 1, high: 2 };

/**
 * Only a field-validated model may say "act" (2). Risks built on lab thresholds and a
 * humidity proxy ('research') are capped one step lower, so the app never shouts
 * about a model nobody has validated in Tunisia.
 */
const RESEARCH_SEVERITY = { low: 0, moderate: 0, high: 1 };

/**
 * Ranked insights for a farm. `profile` = { crops: [cropId], irrigated: boolean }.
 * Severity: 0 info, 1 watch, 2 act, 3 urgent.
 */
export function buildInsights(profile, forecast, now = tunisNow()) {
  const crops = profile?.crops || [];
  const hours = (forecast?.hours || []).filter(
    (x) => x.date > now.date || (x.date === now.date && x.hour >= now.hour)
  );
  const days = (forecast?.days || []).filter((d) => d.date >= now.date);
  const out = [];

  if (crops.includes('olive')) {
    const r = peacockSpotRisk(hours);
    if (r.level !== 'low') {
      out.push({
        id: `peacock-${r.date}`,
        kind: 'peacock',
        severity: RESEARCH_SEVERITY[r.level],
        date: r.date,
        crops: ['olive'],
        basis: 'research',
        params: { hours: r.runHours, needed: r.needed, temp: r.meanTemp },
      });
    }
  }

  const blightCrops = crops.filter((c) => LATE_BLIGHT_HOSTS.includes(c));
  if (blightCrops.length) {
    // Late blight needs whole days, so include today's earlier hours too.
    const r = lateBlightRisk((forecast?.hours || []).filter((x) => x.date >= now.date));
    if (r.level !== 'low') {
      out.push({
        id: `blight-${r.date}`,
        kind: 'lateBlight',
        severity: LEVEL_SEVERITY[r.level],
        date: r.date,
        crops: blightCrops,
        basis: 'model',
        params: { days: r.days.length },
      });
    }
  }

  for (const hz of weatherHazards(days)) {
    out.push({
      id: `${hz.kind}-${hz.date}`,
      kind: hz.kind,
      severity: hz.severity,
      date: hz.date,
      crops,
      basis: 'guidance',
      params: { value: Math.round(hz.value) },
    });
  }

  const rain3 = days.slice(0, 3).reduce((s, d) => s + (d.rain || 0), 0);
  if (rain3 >= 10) {
    const wettest = days.slice(0, 3).reduce((a, b) => ((b.rain || 0) > (a.rain || 0) ? b : a));
    out.push({
      id: `rain-${wettest.date}`,
      kind: 'rain',
      severity: 0,
      date: wettest.date,
      crops,
      basis: 'guidance',
      params: { mm: Math.round(rain3) },
    });
  }

  const windows = sprayWindows(hours, now);
  const nextWindow = windows.find((w) => w.windows.length);
  if (crops.length && nextWindow) {
    const w = nextWindow.windows[0];
    out.push({
      id: `spray-${nextWindow.date}`,
      kind: 'spray',
      severity: 0,
      date: nextWindow.date,
      crops,
      basis: 'guidance',
      params: { start: w.start, end: w.end },
    });
  } else if (crops.length && windows.length) {
    out.push({ id: 'spray-none', kind: 'sprayNone', severity: 0, date: now.date, crops, basis: 'guidance', params: {} });
  }

  if (profile?.irrigated) {
    for (const cropId of crops) {
      const need = irrigationNeed(days, cropId);
      if (need && need.totalMm > 0) {
        out.push({
          id: `irrigation-${cropId}`,
          kind: 'irrigation',
          severity: 0,
          date: now.date,
          crops: [cropId],
          basis: 'estimate',
          params: { total: need.totalMm, daily: need.avgDailyMm, days: need.days, kc: need.kc },
        });
      }
    }
  }

  return out.sort((a, b) => b.severity - a.severity || a.date.localeCompare(b.date));
}

/** The one thing to tell the farmer first. */
export function todayFocus(insights) {
  return insights.find((i) => i.severity >= 1) || insights.find((i) => i.kind === 'spray') || insights[0] || null;
}

/** One entry per forecast day, for the week ribbon. */
export function weekRibbon(forecast, insights, now = tunisNow()) {
  const windows = sprayWindows(forecast?.hours || [], now);
  return (forecast?.days || [])
    .filter((d) => d.date >= now.date)
    .map((d) => {
      const dayInsights = insights.filter((i) => i.date === d.date);
      const maxSeverity = dayInsights.reduce((m, i) => Math.max(m, i.severity), 0);
      const sprayHours = (windows.find((w) => w.date === d.date)?.windows || []).reduce(
        (s, w) => s + (w.end - w.start),
        0
      );
      let sky = 'clear';
      if (d.tmin != null && d.tmin <= HAZARD.frostWatch) sky = 'frost';
      else if (d.tmax != null && d.tmax >= HAZARD.heatHigh) sky = 'heat';
      else if (d.rain >= 1) sky = 'rain';
      else if (d.windMax != null && d.windMax >= HAZARD.windHigh) sky = 'wind';
      return { date: d.date, tmax: d.tmax, tmin: d.tmin, rain: d.rain, sky, sprayHours, maxSeverity };
    });
}
