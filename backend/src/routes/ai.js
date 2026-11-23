import express from 'express';
import multer from 'multer';
import axios from 'axios';
import FormData from 'form-data';
import { body, query, validationResult } from 'express-validator';
import { pool } from '../db.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { guestAnalysisLimiter } from '../middleware/rateLimit.js';
import { identifyDisease, otherFinding, pickForCrop, plantnetConfigured, plantnetCovers, plantnetInfo, plantnetMinScore } from '../services/plantnet.js';
import { MODEL_CROPS } from '../data/diseaseCatalog.js';
import { FEEDBACK_VALUES as TRAINING_FEEDBACK, deleteTrainingPhoto, setTrainingFeedback, storeTrainingPhoto } from '../services/trainingPhotos.js';

const router = express.Router();

/** Hard ceiling on one decoded image, shared by both predict transports. */
export const ML_JSON_MAX_IMAGE_BYTES = 9 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ML_JSON_MAX_IMAGE_BYTES },
});

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5000';

/** Largest diagnosis document accepted for sync (serialized JSON). */
const MAX_DIAGNOSIS_JSON_CHARS = 32 * 1024;
const MAX_REPORTS_PER_SYNC = 50;
const FEEDBACK_VALUES = ['confirmed', 'wrong', 'unsure'];

function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      error: 'VALIDATION_ERROR',
      details: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  return next();
}

function decodeBase64ImagePayload(payload) {
  const raw = String(payload ?? '').trim();
  if (!raw) return null;
  const dataUrl = raw.match(/^data:image\/[\w+.-]+;base64,(.+)$/i);
  const b64 = dataUrl ? dataUrl[1] : raw.replace(/\s/g, '');
  try {
    return Buffer.from(b64, 'base64');
  } catch {
    return null;
  }
}

/** The farmer's crop (app crop id), forwarded so the model ranks within it. */
const cleanCrop = (v) => (typeof v === 'string' && /^[a-z_]{2,20}$/.test(v) ? v : null);

/** The farmer agreed in the app to share this photo for retraining (JSON true, or form "1"). */
const wantsShare = (v) => v === true || v === 'true' || v === '1';

/**
 * Our ML service (leaf check + crop-aware model).
 * @returns {{kind:'ok', result, checks} | {kind:'photo', body} | {kind:'down', details}}
 */
async function callMl(buffer, filename, crop) {
  try {
    const form = new FormData();
    form.append('image', buffer, { filename: filename || 'plant.jpg' });
    if (crop) form.append('crop', crop);
    const mlRes = await axios.post(`${ML_SERVICE_URL}/predict`, form, {
      headers: form.getHeaders(),
      timeout: 120000,
      maxBodyLength: Infinity,
      validateStatus: () => true,
    });
    if (mlRes.status === 400 && mlRes.data?.valid === false) return { kind: 'photo', body: mlRes.data };
    if (mlRes.status !== 200 || !mlRes.data?.success) return { kind: 'down', details: mlRes.data };
    return { kind: 'ok', result: mlRes.data.result, checks: mlRes.data.checks ?? null };
  } catch (err) {
    return { kind: 'down', details: err.message };
  }
}

/** Pl@ntNet's pick, in the shape of our ML result so the app reads both the same way. */
function plantnetResult(pick, crop, ml) {
  // Our model's classes are "Plant___Disease"; catalog answers are "PN:<id>" and
  // others "PN:other:<code>" (named by Pl@ntNet's label), all on the farmer's crop.
  const asPrediction = (className, score, label) => {
    const parts = className.split('___');
    return {
      class_name: className,
      plant: parts.length === 2 ? parts[0] : crop,
      disease: parts.length === 2 ? parts[1] : label || className,
      confidence: score,
      is_healthy: false,
      ...(label ? { label } : {}),
    };
  };
  return {
    prediction: asPrediction(pick.className, pick.score, pick.label),
    top_predictions: [
      asPrediction(pick.className, pick.score, pick.label),
      ...(pick.alternatives || []).map((a) => asPrediction(a.className, a.score)),
    ],
    crop,
    crop_confidence: null,
    model_top: ml.kind === 'ok' ? ml.result?.prediction?.class_name ?? null : null,
    source: 'plantnet',
    plantnet: { code: pick.code, score: pick.score },
  };
}

/**
 * One photo -> the API contract (the app depends on the 400-vs-503 split):
 *   400 {valid:false, reason}   the photo: not_leaf | low_confidence | not_this_crop |
 *                               unsure (Pl@ntNet looked and could not tell) |
 *                               unsupported_crop (a Pl@ntNet-only crop, no key here)
 *   200 {result, checks}        a diagnosis; result.source 'plantnet' or 'ml';
 *                               checks.verification: agree | disagree | plantnet_only | model_only
 *   503                         the service, never the photo (the app keeps the photo
 *                               and retries)
 *
 * The rule (measured in ml/EVALUATION.md, chosen by the owner 2026-11-18):
 *   - our model first: its leaf check is free, "not a leaf" ends it and spends no
 *     Pl@ntNet request;
 *   - olive: our model leads (Pl@ntNet has no peacock spot); Pl@ntNet only when our
 *     model refuses;
 *   - other model crops (apple, grape, peach, pepper, potato, tomato): both run,
 *     Pl@ntNet leads; our model's answer verifies it (agree / disagree);
 *   - citrus, date palm, almond, wheat: Pl@ntNet only (our model has no or no usable
 *     classes); our model is used for the leaf check alone;
 *   - Pl@ntNet below PLANTNET_MIN_SCORE within the crop: "unsure" (falling back to our
 *     model measured worse), unless it is clearly something outside our lists
 *     (otherFinding, score >= 0.30), shown by its scientific name.
 * With `share` (the farmer agreed in the app), the photo and the outcome are stored for
 * retraining and the response carries `training: {id, token}`.
 */
async function diagnose(res, buffer, filename, crop, { share = false } = {}) {
  const modelCrop = Boolean(crop && MODEL_CROPS.includes(crop));
  const ml = await callMl(buffer, filename, modelCrop ? crop : null);
  const outcomeOf = (status, body) => (status === 200 ? 'diagnosis' : body?.reason || 'refused');
  const respond = async (status, body, record = {}) => {
    let out = body;
    if (share && status !== 503) {
      const training = await storeTrainingPhoto({ image: buffer, crop, outcome: outcomeOf(status, body), ...record });
      if (training) out = { ...body, training };
    }
    return res.status(status).json(out);
  };

  if (ml.kind === 'photo' && (ml.body.reason || 'not_leaf') === 'not_leaf') return respond(400, ml.body);

  const mlAnswer = modelCrop && ml.kind === 'ok' ? ml.result?.prediction?.class_name ?? null : null;
  const mlSays = mlAnswer || (ml.kind === 'photo' ? ml.body.reason : ml.kind === 'down' ? 'unavailable' : null);
  // olive: Pl@ntNet only when our model could not answer
  const askPlantnet = Boolean(crop && plantnetCovers(crop) && plantnetConfigured() && !(crop === 'olive' && mlAnswer));
  const pn = askPlantnet ? await identifyDisease(buffer, { filename }) : null;

  if (pn) {
    const pick = pickForCrop(pn, crop);
    const confident = pick && pick.score >= plantnetMinScore() ? pick : null;
    const answer = confident || (!pick || pick.score < plantnetMinScore() ? otherFinding(pn) : null);
    if (answer) {
      const verification = mlAnswer ? (mlAnswer === answer.className ? 'agree' : 'disagree') : 'plantnet_only';
      return respond(
        200,
        {
          result: plantnetResult(answer, crop, ml),
          checks: {
            ...(ml.kind === 'ok' ? ml.checks : {}),
            // our leaf check passed (or refused later for crop/confidence), or did not run (ML down)
            leaf_validation: ml.kind === 'down' ? 'plantnet' : ml.checks?.leaf_validation ?? 'passed',
            field_validated: false,
            verification: { status: verification, model: mlSays },
            second_opinion: { provider: 'plantnet', used: true, code: answer.code, score: answer.score, ours: mlSays },
          },
        },
        { label: answer.className, source: 'plantnet', modelAnswer: mlSays, plantnetCode: answer.code, plantnetScore: answer.score, verification }
      );
    }
    const record = { modelAnswer: mlSays, plantnetCode: pick?.code ?? null, plantnetScore: pick?.score ?? null };
    // Our model said "not this crop" and Pl@ntNet found none of this crop's diseases:
    // the more useful message is "check the chosen plant".
    if (!pick && ml.kind === 'photo' && ml.body.reason === 'not_this_crop') return respond(400, ml.body, record);
    return respond(
      400,
      { valid: false, reason: 'unsure', message: "Impossible de dire ce qu'a cette feuille.", second_opinion: { provider: 'plantnet', used: true, code: pick?.code ?? null, score: pick?.score ?? null, ours: mlSays } },
      record
    );
  }

  // No Pl@ntNet answer: not configured, our daily limit, quota, error or time-out.
  if (crop && !modelCrop) {
    // Pl@ntNet-only crop: without a key it can never be analysed here; otherwise a
    // passing problem, and the app keeps the photo to retry.
    if (!plantnetConfigured()) return respond(400, { valid: false, reason: 'unsupported_crop', message: 'Culture non analysable sur ce serveur.' });
    return res.status(503).json({ error: 'second_opinion_unavailable' });
  }
  if (ml.kind === 'photo') return respond(400, ml.body, { modelAnswer: ml.body.reason });
  if (ml.kind === 'down') return res.status(503).json({ error: 'ML service unavailable', details: ml.details });
  return respond(
    200,
    { result: ml.result, checks: { ...(ml.checks || {}), verification: { status: 'model_only', model: mlAnswer } } },
    { label: mlAnswer, source: 'ml', modelAnswer: mlAnswer, verification: 'model_only' }
  );
}

/**
 * Photo analysis is open to guests (no account): farmers without e-mail must still be
 * able to check a leaf. Guests are capped per IP by guestAnalysisLimiter.
 */
const predictGate = [optionalAuth, guestAnalysisLimiter];

/** Multipart transport — used by the web build. */
router.post('/predict/ml', ...predictGate, (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'IMAGE_TOO_LARGE', maxBytes: ML_JSON_MAX_IMAGE_BYTES });
    }
    if (err) return next(err);
    if (!req.file) return res.status(400).json({ error: 'Missing image' });
    return diagnose(res, req.file.buffer, req.file.originalname, cleanCrop(req.body?.crop), { share: wantsShare(req.body?.share) });
  });
});

/** JSON {imageBase64} transport — used by native builds; avoids Android multipart quirks with Axios. */
router.post('/predict/ml-json', ...predictGate, async (req, res) => {
  const buffer = decodeBase64ImagePayload(req.body?.imageBase64);
  if (!buffer || buffer.length < 32) {
    return res.status(400).json({ error: 'Missing or invalid imageBase64' });
  }
  if (buffer.length > ML_JSON_MAX_IMAGE_BYTES) {
    return res.status(413).json({ error: 'IMAGE_TOO_LARGE', maxBytes: ML_JSON_MAX_IMAGE_BYTES });
  }
  return diagnose(res, buffer, 'plant.jpg', cleanCrop(req.body?.crop), { share: wantsShare(req.body?.share) });
});

/**
 * The farmer's feedback on a shared photo's result (a training label), and deleting it
 * when they withdraw consent. No account: the random token the photo was stored with
 * is the proof of ownership (the server keeps only its hash).
 */
router.put('/training-photos/:id', async (req, res) => {
  const feedback = req.body?.feedback ?? null;
  if (feedback !== null && !TRAINING_FEEDBACK.includes(feedback)) return res.status(422).json({ error: 'VALIDATION_ERROR' });
  const found = await setTrainingFeedback(req.params.id, req.body?.token, feedback).catch(() => null);
  if (found === null) return res.status(503).json({ error: 'unavailable' });
  return found ? res.status(204).end() : res.status(404).json({ error: 'not_found' });
});

router.delete('/training-photos/:id', async (req, res) => {
  const found = await deleteTrainingPhoto(req.params.id, req.body?.token ?? req.query?.token).catch(() => null);
  if (found === null) return res.status(503).json({ error: 'unavailable' });
  return found ? res.status(204).end() : res.status(404).json({ error: 'not_found' });
});

router.get('/ml/health', async (req, res) => {
  try {
    const response = await axios.get(`${ML_SERVICE_URL}/health`, { timeout: 30000 });
    return res.json({ ...response.data, mlServiceUrl: ML_SERVICE_URL, plantnet: plantnetInfo() });
  } catch (err) {
    return res.status(503).json({
      status: 'unavailable',
      mlServiceUrl: ML_SERVICE_URL,
      envConfigured: Boolean(process.env.ML_SERVICE_URL),
      plantnet: plantnetInfo(),
      error: err.message,
      code: err.code,
    });
  }
});

const syncRules = [
  body('reports')
    .isArray({ min: 1, max: MAX_REPORTS_PER_SYNC })
    .withMessage(`reports must be an array of 1-${MAX_REPORTS_PER_SYNC} items`),
  body('reports.*.clientId')
    .isString()
    .matches(/^[A-Za-z0-9_-]{8,64}$/)
    .withMessage('clientId must be 8-64 characters of [A-Za-z0-9_-]'),
  body('reports.*.diagnosis')
    .custom((value) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('diagnosis must be an object');
      }
      if (JSON.stringify(value).length > MAX_DIAGNOSIS_JSON_CHARS) {
        throw new Error(`diagnosis exceeds ${MAX_DIAGNOSIS_JSON_CHARS} characters`);
      }
      return true;
    }),
  body('reports.*.crop').optional({ values: 'null' }).isString().isLength({ max: 40 }),
  body('reports.*.confidence').optional({ values: 'null' }).isFloat({ min: 0, max: 1 }),
  body('reports.*.diagnosedAt').optional({ values: 'null' }).isISO8601(),
  body('reports.*.feedback').optional({ values: 'null' }).isIn(FEEDBACK_VALUES),
];

/**
 * Idempotent batch sync of device diagnoses. Keyed by (user_id, client_id), so a
 * retried or repeated sync updates rows instead of duplicating them — which is how
 * later feedback ("this was wrong") reaches the server.
 */
router.post('/reports', requireAuth, syncRules, handleValidationErrors, async (req, res) => {
  const userId = req.user.userId;
  const saved = [];
  try {
    for (const r of req.body.reports) {
      const result = await pool.query(
        `INSERT INTO plant_reports
           (user_id, client_id, image_url, diagnosis_json, crop, confidence, diagnosed_at, feedback)
         VALUES ($1, $2, NULL, $3, $4, $5, $6, $7)
         ON CONFLICT (user_id, client_id) DO UPDATE SET
           diagnosis_json = EXCLUDED.diagnosis_json,
           crop = EXCLUDED.crop,
           confidence = EXCLUDED.confidence,
           diagnosed_at = EXCLUDED.diagnosed_at,
           feedback = EXCLUDED.feedback
         RETURNING id, client_id`,
        [
          userId,
          r.clientId,
          r.diagnosis,
          r.crop ?? null,
          r.confidence ?? null,
          r.diagnosedAt ?? null,
          r.feedback ?? null,
        ]
      );
      saved.push({ clientId: result.rows[0].client_id, id: result.rows[0].id });
    }
    return res.json({ saved });
  } catch (err) {
    console.error('Report sync error:', err.message);
    return res.status(500).json({ error: 'REPORT_SYNC_FAILED', savedBeforeError: saved });
  }
});

const listRules = [query('limit').optional().isInt({ min: 1, max: 500 }).toInt()];

/** Newest first. Lets a reinstalled app restore its notebook. */
router.get('/reports', requireAuth, listRules, handleValidationErrors, async (req, res) => {
  const limit = req.query.limit || 100;
  try {
    const result = await pool.query(
      `SELECT id, client_id, diagnosis_json, crop, confidence, diagnosed_at, feedback, created_at
         FROM plant_reports
        WHERE user_id = $1
        ORDER BY COALESCE(diagnosed_at, created_at) DESC
        LIMIT $2`,
      [req.user.userId, limit]
    );
    return res.json({ reports: result.rows });
  } catch (err) {
    console.error('Report list error:', err.message);
    return res.status(500).json({ error: 'REPORT_LIST_FAILED' });
  }
});

const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * POST /api/ai/reports/delete  { clientIds: [...] (1–200) }  or  { all: true }
 * The farmer deleted diagnoses from the notebook: remove them from their account too,
 * so a restore on another phone (or after reinstalling) doesn't bring them back.
 * Only the caller's own rows; unknown ids are ignored. → { deleted: n }
 */
router.post('/reports/delete', requireAuth, async (req, res) => {
  const userId = req.user.userId;
  const { clientIds, all } = req.body || {};
  try {
    if (all === true) {
      const r = await pool.query('DELETE FROM plant_reports WHERE user_id = $1 RETURNING id', [userId]);
      return res.json({ deleted: r.rows.length });
    }
    const valid =
      Array.isArray(clientIds) &&
      clientIds.length > 0 &&
      clientIds.length <= 200 &&
      clientIds.every((c) => typeof c === 'string' && CLIENT_ID_RE.test(c));
    if (!valid) return res.status(400).json({ error: 'BAD_CLIENT_IDS' });
    const ids = [...new Set(clientIds)];
    const marks = ids.map((_, i) => `$${i + 2}`).join(', ');
    const r = await pool.query(`DELETE FROM plant_reports WHERE user_id = $1 AND client_id IN (${marks}) RETURNING id`, [userId, ...ids]);
    return res.json({ deleted: r.rows.length });
  } catch (err) {
    console.error('Report delete error:', err.message);
    return res.status(500).json({ error: 'REPORT_DELETE_FAILED' });
  }
});

export default router;
