import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { pool } from './db.js';
import authRoutes from './routes/auth.js';
import aiRoutes from './routes/ai.js';
import userRoutes from './routes/users.js';
import { authLimiter, aiLimiter } from './middleware/rateLimit.js';

dotenv.config();

const app = express();

// Render (and other reverse proxies) set X-Forwarded-For; required for express-rate-limit + trust proxy settings.
app.set('trust proxy', 1);

const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/health', (req, res) => {
  res.json({ ok: true });
});

app.get('/health/db', async (_req, res) => {
  try {
    const now = await pool.query('SELECT NOW() AS now');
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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`AgriSmart backend listening on http://0.0.0.0:${PORT}`);
});
