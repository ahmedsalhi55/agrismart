/**
 * Export the photos farmers shared (training_photos) for retraining the model.
 *
 *   cd backend && node scripts/export-training-photos.js <out-dir> [--only-confirmed]
 *
 * Uses the same database settings as the API (backend/.env). Writes:
 *   <out-dir>/<label>/<id>.jpg   one folder per label: the class shown to the farmer,
 *                                or the refusal reason (not_leaf, unsure, …)
 *   <out-dir>/labels.csv         one row per photo with every field we know
 *
 * Labels are NOT ground truth: they are what the app concluded (Pl@ntNet and/or our
 * model) plus the farmer's feedback. Have an agronomist review them before training;
 * `--only-confirmed` keeps the photos the farmer marked as right. Photos carry no
 * person or location data (see sql/migrations/004_training_photos.sql).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pool } from '../src/db.js';

const out = process.argv[2];
const onlyConfirmed = process.argv.includes('--only-confirmed');
if (!out) {
  console.error('usage: node scripts/export-training-photos.js <out-dir> [--only-confirmed]');
  process.exit(1);
}

const safe = (s) => String(s || 'unlabelled').replace(/[^A-Za-z0-9_().:-]+/g, '_').replace(/:/g, '-').slice(0, 120);
const csv = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const COLUMNS = ['id', 'created_at', 'crop', 'outcome', 'label', 'source', 'model_answer', 'plantnet_code', 'plantnet_score', 'verification', 'feedback', 'file'];

mkdirSync(out, { recursive: true });
const lines = [COLUMNS.join(',')];
let offset = 0;
let n = 0;
for (;;) {
  const { rows } = await pool.query(
    `SELECT * FROM training_photos ${onlyConfirmed ? "WHERE feedback = 'confirmed'" : ''} ORDER BY created_at, id LIMIT 200 OFFSET $1`,
    [offset]
  );
  if (!rows.length) break;
  for (const r of rows) {
    const folder = safe(r.outcome === 'diagnosis' ? r.label : r.outcome);
    mkdirSync(path.join(out, folder), { recursive: true });
    const file = path.join(folder, `${r.id}.jpg`);
    writeFileSync(path.join(out, file), r.image);
    lines.push(COLUMNS.map((c) => csv(c === 'file' ? file : r[c] instanceof Date ? r[c].toISOString() : r[c])).join(','));
    n += 1;
  }
  offset += rows.length;
}
writeFileSync(path.join(out, 'labels.csv'), `${lines.join('\n')}\n`);
console.log(`exported ${n} photo(s) to ${out}`);
await pool.end();
