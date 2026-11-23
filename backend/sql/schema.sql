CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  name VARCHAR(50) UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  username VARCHAR(80) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL,
  reset_token TEXT,
  reset_token_expires_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS plant_reports (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  image_url TEXT,
  diagnosis_json JSONB,
  client_id VARCHAR(64),
  crop VARCHAR(40),
  confidence REAL,
  diagnosed_at TIMESTAMP,
  feedback VARCHAR(16),
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS plant_reports_user_client_uidx
  ON plant_reports (user_id, client_id);

-- photos farmers agreed to share for retraining (migration 004: column meanings there)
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

-- live news and push (migration 005)
CREATE TABLE IF NOT EXISTS news_items (
  id SERIAL,
  url VARCHAR(600),
  title VARCHAR(400),
  source VARCHAR(40),
  lang VARCHAR(2),
  published_at TIMESTAMP,
  fetched_at TIMESTAMP
);

ALTER TABLE news_items ALTER COLUMN url SET NOT NULL;
ALTER TABLE news_items ALTER COLUMN title SET NOT NULL;
ALTER TABLE news_items ALTER COLUMN source SET NOT NULL;
ALTER TABLE news_items ALTER COLUMN lang SET NOT NULL;
ALTER TABLE news_items ALTER COLUMN published_at SET NOT NULL;
ALTER TABLE news_items ALTER COLUMN fetched_at SET DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS news_items_url_uidx ON news_items (url);
CREATE INDEX IF NOT EXISTS news_items_lang_pub_idx ON news_items (lang, published_at);

CREATE TABLE IF NOT EXISTS announcements (
  id SERIAL,
  title_ar VARCHAR(200),
  title_fr VARCHAR(200),
  body_ar TEXT,
  body_fr TEXT,
  url VARCHAR(600),
  created_at TIMESTAMP,
  deleted_at TIMESTAMP,
  pushed_count INTEGER
);

ALTER TABLE announcements ALTER COLUMN title_ar SET NOT NULL;
ALTER TABLE announcements ALTER COLUMN title_fr SET NOT NULL;
ALTER TABLE announcements ALTER COLUMN created_at SET DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS announcements_id_uidx ON announcements (id);

CREATE TABLE IF NOT EXISTS push_devices (
  token VARCHAR(200),
  language VARCHAR(2),
  platform VARCHAR(10),
  created_at TIMESTAMP,
  last_seen TIMESTAMP
);

ALTER TABLE push_devices ALTER COLUMN token SET NOT NULL;
ALTER TABLE push_devices ALTER COLUMN language SET NOT NULL;
ALTER TABLE push_devices ALTER COLUMN created_at SET DEFAULT NOW();
ALTER TABLE push_devices ALTER COLUMN last_seen SET DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS push_devices_token_uidx ON push_devices (token);

CREATE TABLE IF NOT EXISTS news_state (
  key VARCHAR(40),
  value TEXT,
  updated_at TIMESTAMP
);

ALTER TABLE news_state ALTER COLUMN key SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS news_state_key_uidx ON news_state (key);

INSERT INTO roles (name) VALUES ('farmer') ON CONFLICT DO NOTHING;
INSERT INTO roles (name) VALUES ('agronomist') ON CONFLICT DO NOTHING;
