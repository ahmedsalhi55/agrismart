/**
 * Tunisia's 24 governorates. Coordinates are the governorate seat (chef-lieu), used
 * as the weather point when the farmer doesn't share GPS. Region groups the
 * governorates by broad agro-climatic zone for regional guidance.
 */
export const REGIONS = {
  north: { ar: 'الشمال', fr: 'Nord' },
  northwest: { ar: 'الشمال الغربي', fr: 'Nord-Ouest' },
  capbon: { ar: 'الوطن القبلي', fr: 'Cap Bon' },
  sahel: { ar: 'الساحل', fr: 'Sahel' },
  center: { ar: 'الوسط', fr: 'Centre' },
  south: { ar: 'الجنوب', fr: 'Sud' },
};

export const GOVERNORATES = [
  { id: 'tunis', ar: 'تونس', fr: 'Tunis', lat: 36.8, lon: 10.18, region: 'north' },
  { id: 'ariana', ar: 'أريانة', fr: 'Ariana', lat: 36.86, lon: 10.19, region: 'north' },
  { id: 'ben_arous', ar: 'بن عروس', fr: 'Ben Arous', lat: 36.75, lon: 10.23, region: 'north' },
  { id: 'manouba', ar: 'منوبة', fr: 'Manouba', lat: 36.81, lon: 10.1, region: 'north' },
  { id: 'bizerte', ar: 'بنزرت', fr: 'Bizerte', lat: 37.27, lon: 9.87, region: 'north' },
  { id: 'nabeul', ar: 'نابل', fr: 'Nabeul', lat: 36.45, lon: 10.73, region: 'capbon' },
  { id: 'zaghouan', ar: 'زغوان', fr: 'Zaghouan', lat: 36.4, lon: 10.14, region: 'north' },
  { id: 'beja', ar: 'باجة', fr: 'Béja', lat: 36.73, lon: 9.18, region: 'northwest' },
  { id: 'jendouba', ar: 'جندوبة', fr: 'Jendouba', lat: 36.5, lon: 8.78, region: 'northwest' },
  { id: 'kef', ar: 'الكاف', fr: 'Le Kef', lat: 36.17, lon: 8.7, region: 'northwest' },
  { id: 'siliana', ar: 'سليانة', fr: 'Siliana', lat: 36.08, lon: 9.37, region: 'northwest' },
  { id: 'sousse', ar: 'سوسة', fr: 'Sousse', lat: 35.83, lon: 10.64, region: 'sahel' },
  { id: 'monastir', ar: 'المنستير', fr: 'Monastir', lat: 35.78, lon: 10.83, region: 'sahel' },
  { id: 'mahdia', ar: 'المهدية', fr: 'Mahdia', lat: 35.5, lon: 11.06, region: 'sahel' },
  { id: 'sfax', ar: 'صفاقس', fr: 'Sfax', lat: 34.74, lon: 10.76, region: 'sahel' },
  { id: 'kairouan', ar: 'القيروان', fr: 'Kairouan', lat: 35.68, lon: 10.1, region: 'center' },
  { id: 'kasserine', ar: 'القصرين', fr: 'Kasserine', lat: 35.17, lon: 8.83, region: 'center' },
  { id: 'sidi_bouzid', ar: 'سيدي بوزيد', fr: 'Sidi Bouzid', lat: 35.04, lon: 9.48, region: 'center' },
  { id: 'gafsa', ar: 'قفصة', fr: 'Gafsa', lat: 34.43, lon: 8.78, region: 'south' },
  { id: 'tozeur', ar: 'توزر', fr: 'Tozeur', lat: 33.92, lon: 8.13, region: 'south' },
  { id: 'kebili', ar: 'قبلي', fr: 'Kébili', lat: 33.7, lon: 8.97, region: 'south' },
  { id: 'gabes', ar: 'قابس', fr: 'Gabès', lat: 33.88, lon: 10.1, region: 'south' },
  { id: 'medenine', ar: 'مدنين', fr: 'Médenine', lat: 33.35, lon: 10.5, region: 'south' },
  { id: 'tataouine', ar: 'تطاوين', fr: 'Tataouine', lat: 32.93, lon: 10.45, region: 'south' },
];

export function governorateById(id) {
  return GOVERNORATES.find((g) => g.id === id) || null;
}

export function governorateName(id, language) {
  const g = governorateById(id);
  if (!g) return '';
  return g[language] || g.fr;
}

/** Nearest governorate seat to a GPS point (equirectangular distance is plenty here). */
export function nearestGovernorate(lat, lon) {
  let best = null;
  let bestD = Infinity;
  const k = Math.cos((lat * Math.PI) / 180);
  for (const g of GOVERNORATES) {
    const d = (g.lat - lat) ** 2 + ((g.lon - lon) * k) ** 2;
    if (d < bestD) {
      bestD = d;
      best = g;
    }
  }
  return best;
}

/** Great-circle distance in km. */
export function distanceKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/**
 * Governorate for a GPS fix, and whether the fix is plausibly in Tunisia. A phone
 * abroad (or a fake / stale fix) is not snapped to the nearest seat: its weather and
 * advice would be for somewhere else entirely. Tunisia's mainland and islands fit in
 * lat 30.2–37.6, lon 7.4–11.7; the far south is ~350 km from the nearest seat
 * (Tataouine), so the distance check only rules out fixes outside that reach.
 */
export function locateGovernorate(lat, lon) {
  const governorate = nearestGovernorate(lat, lon);
  const km = distanceKm(lat, lon, governorate.lat, governorate.lon);
  const inBox = lat >= 30.2 && lat <= 37.6 && lon >= 7.4 && lon <= 11.7;
  return { governorate, km, inTunisia: Number.isFinite(lat) && Number.isFinite(lon) && inBox && km <= 400 };
}
