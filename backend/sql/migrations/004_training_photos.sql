-- 004: photos farmers agreed to share, kept to retrain the model later.
--
-- Non-destructive and idempotent: creates a new table only; safe to run twice.
-- (Columns are created bare, then constrained with idempotent ALTERs and a unique
-- index: re-running CREATE TABLE IF NOT EXISTS with inline constraints is fine in
-- Postgres but rejected by pg-mem, which the tests use.)
--
-- Only photos from farmers who said yes (asked once in the app, changeable in
-- Settings) reach this table. Nothing links a row to a person: no user id, no
-- location; image metadata (EXIF, which can hold GPS) is stripped before storing.
-- token_hash lets the phone that sent a photo add feedback or delete it later
-- without an account (the phone keeps the token, the server only its SHA-256).
--
-- outcome:      diagnosis | not_leaf | low_confidence | not_this_crop | unsure | unsupported_crop
-- label:        class shown to the farmer (model class, PN:<id>, PN:other:<code>)
-- source:       plantnet | ml
-- model_answer: our model's class, or its refusal reason
-- verification: agree | disagree | plantnet_only | model_only
-- feedback:     confirmed | wrong | unsure (from the farmer)
CREATE TABLE IF NOT EXISTS training_photos (
  id VARCHAR(32),
  token_hash CHAR(64),
  created_at TIMESTAMP,
  crop VARCHAR(40),
  image BYTEA,
  image_bytes INTEGER,
  outcome VARCHAR(32),
  label VARCHAR(160),
  source VARCHAR(16),
  model_answer VARCHAR(160),
  plantnet_code VARCHAR(16),
  plantnet_score REAL,
  verification VARCHAR(16),
  feedback VARCHAR(16),
  feedback_at TIMESTAMP
);

ALTER TABLE training_photos ALTER COLUMN id SET NOT NULL;
ALTER TABLE training_photos ALTER COLUMN token_hash SET NOT NULL;
ALTER TABLE training_photos ALTER COLUMN image SET NOT NULL;
ALTER TABLE training_photos ALTER COLUMN image_bytes SET NOT NULL;
ALTER TABLE training_photos ALTER COLUMN outcome SET NOT NULL;
ALTER TABLE training_photos ALTER COLUMN created_at SET DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS training_photos_id_uidx ON training_photos (id);
CREATE INDEX IF NOT EXISTS training_photos_created_idx ON training_photos (created_at);
