-- 003: make plant_reports writable by the app's notebook sync.
--
-- Non-destructive and idempotent: safe to run on a database that already has the
-- 002 schema, and safe to run twice. No rows are modified or removed.
--
-- Why: until now the only INSERT (POST /api/ai/predict, removed in this change)
-- passed NULL for image_url, which violated NOT NULL, so no diagnosis was ever
-- stored server-side. The app does not upload images, so image_url becomes
-- optional; client_id makes sync idempotent; feedback lets farmers mark a
-- diagnosis right or wrong, the only field-accuracy signal the product has.

ALTER TABLE plant_reports ALTER COLUMN image_url DROP NOT NULL;

ALTER TABLE plant_reports ADD COLUMN IF NOT EXISTS client_id VARCHAR(64);
ALTER TABLE plant_reports ADD COLUMN IF NOT EXISTS crop VARCHAR(40);
ALTER TABLE plant_reports ADD COLUMN IF NOT EXISTS confidence REAL;
ALTER TABLE plant_reports ADD COLUMN IF NOT EXISTS diagnosed_at TIMESTAMP;
ALTER TABLE plant_reports ADD COLUMN IF NOT EXISTS feedback VARCHAR(16);

-- Rows created before 003 have client_id NULL; Postgres treats NULLs as distinct,
-- so they never conflict with each other.
CREATE UNIQUE INDEX IF NOT EXISTS plant_reports_user_client_uidx
  ON plant_reports (user_id, client_id);
