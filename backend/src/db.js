import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;

/**
 * Tests inject an in-memory pool (pg-mem) through this global before importing the
 * app; see backend/test/helpers.js. Production never sets it.
 */
const injected = globalThis.__AGRISMART_TEST_POOL__;

export const pool = injected
  ? injected
  : connectionString
  ? new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
    })
  : new Pool({
      host: process.env.PGHOST,
      port: Number(process.env.PGPORT || 5432),
      user: process.env.PGUSER,
      password: process.env.PGPASSWORD,
      database: process.env.PGDATABASE,
    });
