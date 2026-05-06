/** OpenWeather wind is m/s — 40 km/h ≈ 11.11 m/s */
export function isClearMain(main) {
  const m = String(main ?? '').toLowerCase();
  return m === 'clear';
}

export function isRainyMain(main) {
  const m = String(main ?? '').toLowerCase();
  return m === 'rain' || m === 'drizzle' || m === 'thunderstorm';
}

/**
 * Normalize API current payload for comparisons + persistence.
 */
export function normalizeSnapshot(currentJson) {
  const w = currentJson?.weather?.[0];
  const mainWeather = String(w?.main ?? '');
  return {
    main: mainWeather,
    icon: String(w?.icon ?? ''),
    temp: Number(currentJson?.main?.temp ?? NaN),
    windMs: Number(currentJson?.wind?.speed ?? 0),
    cityName: String(currentJson?.name ?? ''),
    id: typeof w?.id === 'number' ? w.id : null,
    ts: Date.now(),
  };
}

/**
 * @param prev {ReturnType<typeof normalizeSnapshot>|null}
 * @param next {ReturnType<typeof normalizeSnapshot>|null}
 */
export function buildFarmerAlerts(prev, next) {
  if (!next || !Number.isFinite(next.temp)) return [];

  const alerts = [];
  if (!prev) return alerts;

  if (isClearMain(prev.main) && isRainyMain(next.main)) {
    alerts.push('alertWeatherRainIrrigate');
  }

  if (prev.temp <= 38 && next.temp > 38) {
    alerts.push('alertWeatherHeatStress');
  }

  const prevKmH = prev.windMs * 3.6;
  const nextKmH = next.windMs * 3.6;
  if (prevKmH <= 40 && nextKmH > 40) {
    alerts.push('alertWeatherStrongWind');
  }

  if (prev.temp >= 4 && next.temp < 4) {
    alerts.push('alertWeatherFrost');
  }

  return alerts;
}
