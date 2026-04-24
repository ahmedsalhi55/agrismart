-- Migration 002: Remove TOTP columns and ai_logs table
-- Reason: TOTP/2FA authentication was removed from project scope.
--         ai_logs table was never used; logging handled differently.
-- Run:    psql -U postgres -d agrismart -f sql/migrations/002_remove_totp_and_ai_logs.sql

BEGIN;

ALTER TABLE users DROP COLUMN IF EXISTS totp_secret;
ALTER TABLE users DROP COLUMN IF EXISTS totp_enabled;

DROP TABLE IF EXISTS ai_logs;

COMMIT;
