import { createHash, randomBytes } from 'node:crypto';
import { pool } from '../db.js';

/**
 * Photos farmers agreed to share (asked once in the app, changeable in Settings), kept in
 * Postgres to retrain the model later — see sql/migrations/004_training_photos.sql and
 * scripts/export-training-photos.js.
 *
 * Privacy: no user id or location is stored, and JPEG metadata (EXIF/XMP, which can
 * hold the GPS position and the phone's model) is stripped first. The phone gets a
 * random token for each photo; with it — and only with it — it can add the farmer's
 * feedback or delete the photo (when the farmer withdraws consent).
 *
 *   TRAINING_PHOTOS_MAX   rows kept at most (default 20000 ≈ 1 GB at ~50 KB/photo);
 *                         when full, new photos are simply not stored.
 */
const DEFAULT_MAX_ROWS = 20000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const FEEDBACK_VALUES = ['confirmed', 'wrong', 'unsure'];

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const maxRows = () => {
  const n = Number.parseInt(process.env.TRAINING_PHOTOS_MAX ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_MAX_ROWS;
};

/**
 * JPEG without its APPn metadata segments (APP1 EXIF/XMP … APP15) and comments; the
 * image data is untouched. Not a JPEG, or anything unexpected: returned unchanged.
 */
export function stripJpegMetadata(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const parts = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return buf;
    const marker = buf[i + 1];
    if (marker === 0xda) {
      parts.push(buf.subarray(i)); // start of scan: the rest is image data
      return Buffer.concat(parts);
    }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return buf;
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe; // keep APP0 (JFIF)
    if (!drop) parts.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return buf;
}

/**
 * Store one shared photo with what the app concluded.
 * @returns {Promise<{id: string, token: string} | null>} null when full, too big, or the DB fails
 */
export async function storeTrainingPhoto({ image, crop, outcome, label, source, modelAnswer, plantnetCode, plantnetScore, verification }) {
  try {
    const clean = stripJpegMetadata(image);
    if (!clean?.length || clean.length > MAX_IMAGE_BYTES) return null;
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM training_photos');
    if (rows[0].n >= maxRows()) return null;
    const id = randomBytes(16).toString('hex');
    const token = randomBytes(24).toString('hex');
    await pool.query(
      `INSERT INTO training_photos
         (id, token_hash, crop, image, image_bytes, outcome, label, source, model_answer, plantnet_code, plantnet_score, verification)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        id,
        sha256(token),
        crop || null,
        clean,
        clean.length,
        String(outcome).slice(0, 32),
        label ? String(label).slice(0, 160) : null,
        source || null,
        modelAnswer ? String(modelAnswer).slice(0, 160) : null,
        plantnetCode || null,
        Number.isFinite(plantnetScore) ? plantnetScore : null,
        verification || null,
      ]
    );
    return { id, token };
  } catch (err) {
    console.error('training photo not stored:', err?.code || err?.name || 'error');
    return null;
  }
}

const validId = (id) => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id);
const validToken = (t) => typeof t === 'string' && /^[0-9a-f]{48}$/.test(t);

/** The farmer's verdict on the result, for training labels. @returns {Promise<boolean>} found */
export async function setTrainingFeedback(id, token, feedback) {
  if (!validId(id) || !validToken(token)) return false;
  const { rowCount } = await pool.query(
    'UPDATE training_photos SET feedback = $1, feedback_at = NOW() WHERE id = $2 AND token_hash = $3',
    [feedback, id, sha256(token)]
  );
  return rowCount > 0;
}

/** Remove a photo (consent withdrawn). @returns {Promise<boolean>} found */
export async function deleteTrainingPhoto(id, token) {
  if (!validId(id) || !validToken(token)) return false;
  const { rowCount } = await pool.query('DELETE FROM training_photos WHERE id = $1 AND token_hash = $2', [id, sha256(token)]);
  return rowCount > 0;
}
