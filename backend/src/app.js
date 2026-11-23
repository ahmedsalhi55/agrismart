import express from 'express';
import cors from 'cors';
import { pool } from './db.js';
import authRoutes from './routes/auth.js';
import aiRoutes from './routes/ai.js';
import userRoutes from './routes/users.js';
import ttsRoutes from './routes/tts.js';
import newsRoutes from './routes/news.js';
import pushRoutes from './routes/push.js';
import satelliteRoutes from './routes/satellite.js';
import { authLimiter, aiLimiter, newsLimiter, satelliteLimiter, ttsLimiter } from './middleware/rateLimit.js';

/**
 * Express app without `listen()`, so tests can drive it on an ephemeral port.
 * `src/index.js` is the process entry point and only adds `listen()`.
 */
export const app = express();

// Render (and other reverse proxies) set X-Forwarded-For; required for express-rate-limit + trust proxy settings.
app.set('trust proxy', 1);

app.use(cors());
// Largest legitimate body: /api/ai/predict/ml-json, base64 of an image capped at
// ML_JSON_MAX_IMAGE_BYTES (9 MB) in routes/ai.js. Base64 inflates by 4/3, so
// 9 MB of image is ~12 MB of JSON; 13 MB leaves headroom for the envelope.
app.use(express.json({ limit: '13mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/health', (req, res) => {
  res.json({ ok: true });
});

/**
 * Database check. Public callers get only up/down: the old response listed every
 * table, the roles count and raw Postgres error text to anyone on the internet.
 * Details are kept for local debugging (non-production) or with HEALTH_DETAILS=1.
 */
const healthDetails = () => process.env.NODE_ENV !== 'production' || process.env.HEALTH_DETAILS === '1';

app.get('/health/db', async (_req, res) => {
  try {
    const now = await pool.query('SELECT NOW() AS now');
    if (!healthDetails()) return res.json({ ok: true });
    const tables = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
    );
    const roles = await pool.query('SELECT COUNT(*)::int AS count FROM roles').catch((e) => ({ error: e.message }));
    res.json({
      ok: true,
      dbUrlConfigured: Boolean(process.env.DATABASE_URL),
      serverNow: now.rows[0].now,
      tables: tables.rows.map((r) => r.table_name),
      rolesCount: roles.rows?.[0]?.count ?? null,
      rolesError: roles.error ?? null,
    });
  } catch (err) {
    console.error('health/db failed:', err.message);
    if (!healthDetails()) return res.status(503).json({ ok: false });
    res.status(500).json({
      ok: false,
      dbUrlConfigured: Boolean(process.env.DATABASE_URL),
      error: err.message,
      code: err.code,
    });
  }
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/users', authLimiter, userRoutes);
app.use('/api/ai', aiLimiter, aiRoutes);
app.use('/api/tts', ttsLimiter, ttsRoutes);
app.use('/api/news', newsLimiter, newsRoutes);
app.use('/api/push', newsLimiter, pushRoutes);
app.use('/api/satellite', satelliteLimiter, satelliteRoutes);
