/**
 * The real API on an in-memory Postgres (pg-mem, the same one the tests use), for
 * local development without a database: `npm run dev:memory`. Everything is lost when
 * it stops. Uses backend/.env for the rest (ML service, Pl@ntNet, voice) — so live
 * news feeds and Pl@ntNet are real; push is sent only to phones that register here.
 *
 * Never for production: there is no persistence.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';
import { newDb } from 'pg-mem';

dotenv.config();
if (process.env.NODE_ENV === 'production') {
  console.error('dev-memory is for local development only.');
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const db = newDb();
db.public.none(readFileSync(path.join(here, '..', 'sql', 'schema.sql'), 'utf8'));
const { Pool } = db.adapters.createPg();
globalThis.__AGRISMART_TEST_POOL__ = new Pool();

console.log('Database: in memory (pg-mem) — data is lost when this stops.');
await import('../src/index.js');
