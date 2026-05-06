import express from 'express';
import multer from 'multer';
import axios from 'axios';
import FormData from 'form-data';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5000';

async function getMLPrediction(buffer, originalName) {
  const form = new FormData();
  form.append('image', buffer, { filename: originalName || 'plant.jpg' });

  const response = await axios.post(`${ML_SERVICE_URL}/predict`, form, {
    headers: form.getHeaders(),
    timeout: 120000,
    maxBodyLength: Infinity,
  });

  return response.data;
}

async function postMlServicePredictRaw(buffer, originalName) {
  const form = new FormData();
  form.append('image', buffer, { filename: originalName || 'plant.jpg' });
  return axios.post(`${ML_SERVICE_URL}/predict`, form, {
    headers: form.getHeaders(),
    timeout: 120000,
    maxBodyLength: Infinity,
    validateStatus: () => true,
  });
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

function buildDiagnosis(mlResult) {
  const pred = mlResult.prediction;
  return {
    plant_name: { ar: pred.plant, fr: pred.plant },
    health_status: {
      ar: pred.is_healthy ? 'سليم' : pred.disease,
      fr: pred.is_healthy ? 'Sain' : pred.disease,
    },
    care_tips: {
      ar: pred.is_healthy
        ? 'النبتة في حالة جيدة. واصل العناية بها.'
        : `تم اكتشاف: ${pred.disease}. يرجى استشارة مختص.`,
      fr: pred.is_healthy
        ? 'La plante est en bonne santé. Continuez les soins habituels.'
        : `Détecté: ${pred.disease}. Veuillez consulter un spécialiste.`,
    },
    ml_prediction: pred,
    ml_top_predictions: mlResult.top_predictions,
    source: 'ml',
  };
}

router.post('/predict', requireAuth, upload.single('image'), async (req, res) => {
  const { file } = req;
  if (!file) {
    return res.status(400).json({ error: 'Missing image' });
  }

  try {
    const mlResponse = await getMLPrediction(file.buffer, file.originalname);
    if (!mlResponse.success) {
      return res.status(500).json({ error: 'ML prediction failed' });
    }

    const diagnosis = buildDiagnosis(mlResponse.result);

    const result = await pool.query(
      'INSERT INTO plant_reports (user_id, image_url, diagnosis_json) VALUES ($1, $2, $3) RETURNING *',
      [req.user.userId, null, diagnosis]
    );

    return res.json({ report: result.rows[0] });
  } catch (err) {
    return res.status(503).json({ error: 'ML service unavailable', details: err.message });
  }
});

router.post('/predict/ml', requireAuth, upload.single('image'), async (req, res) => {
  const { file } = req;
  if (!file) {
    return res.status(400).json({ error: 'Missing image' });
  }

  try {
    const mlRes = await postMlServicePredictRaw(file.buffer, file.originalname);
    if (mlRes.status === 400 && mlRes.data?.valid === false) {
      return res.status(400).json(mlRes.data);
    }
    if (mlRes.status !== 200) {
      return res.status(503).json({ error: 'ML service error', details: mlRes.data });
    }
    if (!mlRes.data?.success) {
      return res.status(503).json({ error: 'ML service error', details: mlRes.data });
    }
    return res.json({ result: mlRes.data.result });
  } catch (err) {
    return res.status(503).json({ error: 'ML service unavailable', details: err.message });
  }
});

/** Same as /predict/ml but accepts JSON { imageBase64 } — avoids Android multipart quirks with Axios. */
router.post('/predict/ml-json', requireAuth, async (req, res) => {
  const buffer = decodeBase64ImagePayload(req.body?.imageBase64);
  if (!buffer || buffer.length < 32) {
    return res.status(400).json({ error: 'Missing or invalid imageBase64' });
  }
  if (buffer.length > 9 * 1024 * 1024) {
    return res.status(400).json({ error: 'Image too large' });
  }

  try {
    const mlRes = await postMlServicePredictRaw(buffer, 'plant.jpg');
    if (mlRes.status === 400 && mlRes.data?.valid === false) {
      return res.status(400).json(mlRes.data);
    }
    if (mlRes.status !== 200) {
      return res.status(503).json({ error: 'ML service error', details: mlRes.data });
    }
    if (!mlRes.data?.success) {
      return res.status(503).json({ error: 'ML service error', details: mlRes.data });
    }
    return res.json({ result: mlRes.data.result });
  } catch (err) {
    return res.status(503).json({ error: 'ML service unavailable', details: err.message });
  }
});

router.get('/ml/health', async (req, res) => {
  try {
    const response = await axios.get(`${ML_SERVICE_URL}/health`, { timeout: 30000 });
    return res.json({ ...response.data, mlServiceUrl: ML_SERVICE_URL });
  } catch (err) {
    return res.status(503).json({
      status: 'unavailable',
      mlServiceUrl: ML_SERVICE_URL,
      envConfigured: Boolean(process.env.ML_SERVICE_URL),
      error: err.message,
      code: err.code,
    });
  }
});

router.get('/reports', requireAuth, async (req, res) => {
  const result = await pool.query(
    'SELECT * FROM plant_reports WHERE user_id = $1 ORDER BY created_at DESC',
    [req.user.userId]
  );
  return res.json({ reports: result.rows });
});

export default router;
