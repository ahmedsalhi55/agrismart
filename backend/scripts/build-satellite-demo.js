/**
 * Build the satellite example shipped inside the app: a real olive plantation
 * south-west of Sfax, as of a date (default today). The app shows this snapshot when
 * there is no network, and fetches the same point live from the API when there is.
 *
 *   node scripts/build-satellite-demo.js [YYYY-MM-DD]
 *
 * Writes src/data/satelliteDemo.json (the same report the API gives) and two real
 * Sentinel-2 pictures, true colour and NDVI, to assets/satellite/. The point was chosen
 * by looking at the NDVI picture: it sits inside the regular grid of trees, not on the
 * wadi beside it. Data: Copernicus Sentinel-2 L2A via Microsoft Planetary Computer.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { satelliteImage, satelliteReport } from '../src/services/satellite.js';

const DEMO = {
  id: 'sfax-olive-2023',
  lat: 34.5835,
  lon: 10.327,
  date: process.argv[2] || new Date().toISOString().slice(0, 10),
  crop: 'olive',
  place: { ar: 'غابة زيتون جنوب غرب صفاقس', fr: 'Oliveraie au sud-ouest de Sfax' },
};

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const t0 = Date.now();
const report = await satelliteReport({ lat: DEMO.lat, lon: DEMO.lon, date: DEMO.date });
if (!report.image) throw new Error('no clear image for the demo date');

mkdirSync(path.join(root, 'assets', 'satellite'), { recursive: true });
for (const kind of ['visual', 'ndvi']) {
  const png = await satelliteImage({ item: report.image.item, kind, lat: DEMO.lat, lon: DEMO.lon, size: 480 });
  writeFileSync(path.join(root, 'assets', 'satellite', `demo-${kind}.png`), png);
  console.log(`assets/satellite/demo-${kind}.png`, png.length, 'bytes');
}

const out = { ...DEMO, builtAt: new Date().toISOString().slice(0, 10), report };
writeFileSync(path.join(root, 'src', 'data', 'satelliteDemo.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log(
  `src/data/satelliteDemo.json — now ${report.current?.ndvi} / leaf water ${report.current?.ndmi}, rain ${report.rain?.mm} mm (usual ${report.rain?.normal}), reading ${report.combined?.pattern}, years ${report.years.map((y) => `${y.year}:${y.ndvi}`).join(' ')},`,
  `verdict ${report.verdict.status} (${report.verdict.change}), ${((Date.now() - t0) / 1000).toFixed(0)} s`
);
