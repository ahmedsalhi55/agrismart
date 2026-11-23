import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { newDb } from 'pg-mem';

const here = path.dirname(fileURLToPath(import.meta.url));
export const sqlDir = path.join(here, '..', 'sql');

/** Fresh in-memory Postgres. `schema` is SQL text; defaults to the current schema.sql. */
export function memoryDb(schema = readFileSync(path.join(sqlDir, 'schema.sql'), 'utf8')) {
  const db = newDb();
  db.public.none(schema);
  return db;
}

export function migration(name) {
  return readFileSync(path.join(sqlDir, 'migrations', name), 'utf8');
}

export function migrationNames() {
  return readdirSync(path.join(sqlDir, 'migrations')).filter((f) => f.endsWith('.sql')).sort();
}

/** Minimal stand-in for the Flask ML service: replies with whatever `reply()` returns. */
export async function fakeMlService(reply) {
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const { status, body } = reply(req, Buffer.concat(chunks).toString('latin1'));
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/**
 * Boot the real Express app against an in-memory database.
 * Must run before anything imports src/db.js, because db.js reads the injected pool
 * once at import time.
 */
export async function bootApp({ mlUrl } = {}) {
  process.env.JWT_SECRET = 'test-secret-not-for-production';
  process.env.AI_RATE_LIMIT_MAX = '1000';
  process.env.AUTH_RATE_LIMIT_MAX = '1000';
  if (mlUrl) process.env.ML_SERVICE_URL = mlUrl;
  process.env.NEWS_AUTO_REFRESH = '0';
  process.env.NEWS_RATE_LIMIT_MAX = '1000';
  process.env.SATELLITE_RATE_LIMIT_MAX = '1000';
  // never reach Planetary Computer from tests unless a test points these at a fake
  if (!process.env.SATELLITE_STAC_URL) process.env.SATELLITE_STAC_URL = 'http://127.0.0.1:9/no-stac-in-tests/search';
  if (!process.env.SATELLITE_DATA_URL) process.env.SATELLITE_DATA_URL = 'http://127.0.0.1:9/no-data-in-tests';
  if (!process.env.SATELLITE_RAIN_URL) process.env.SATELLITE_RAIN_URL = 'http://127.0.0.1:9/no-rain-in-tests';
  // unroutable unless a test points it at its own fake Expo server
  if (!process.env.EXPO_PUSH_URL) process.env.EXPO_PUSH_URL = 'http://127.0.0.1:9/no-push-in-tests';
  // Hermetic voice settings: src/db.js and friends call dotenv.config(), which would
  // fill anything unset from the developer's real backend/.env (their ElevenLabs key
  // and voices). dotenv never overwrites an existing variable, so pin every TTS
  // variable the test didn't set to empty ("not configured").
  for (const k of [
    'TTS_PROVIDER', 'TTS_DAILY_CHAR_BUDGET', 'TTS_RATE_LIMIT_MAX',
    'ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_AR', 'ELEVENLABS_VOICE_FR', 'ELEVENLABS_MODEL', 'ELEVENLABS_ENDPOINT',
    'AZURE_SPEECH_KEY', 'AZURE_SPEECH_REGION', 'AZURE_TTS_ENDPOINT', 'AZURE_TTS_VOICE_AR', 'AZURE_TTS_VOICE_FR',
    // never call the real Pl@ntNet (or spend its quota) from tests
    'PLANTNET_API_KEY', 'PLANTNET_ENDPOINT', 'PLANTNET_DAILY_LIMIT', 'PLANTNET_MIN_SCORE',
    'TRAINING_PHOTOS_MAX',
    // news: no feed reading, no real push, no admin key unless a test sets one
    'NEWS_ADMIN_KEY', 'EXPO_ACCESS_TOKEN',
  ]) {
    if (!(k in process.env)) process.env[k] = '';
  }

  const db = memoryDb();
  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  globalThis.__AGRISMART_TEST_POOL__ = pool;

  const { app } = await import('../src/app.js');
  const { signJwt } = await import('../src/utils/jwt.js');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function createUser(email, username) {
    const r = await pool.query(
      `INSERT INTO users (email, username, password_hash) VALUES ($1, $2, 'x') RETURNING id`,
      [email, username]
    );
    const id = r.rows[0].id;
    return { id, token: signJwt({ userId: id, username }) };
  }

  async function call(method, url, { token, json } = {}) {
    const res = await fetch(baseUrl + url, {
      method,
      headers: {
        ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: json !== undefined ? JSON.stringify(json) : undefined,
    });
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: res.status, body };
  }

  return { pool, baseUrl, createUser, call, close: () => server.close() };
}
