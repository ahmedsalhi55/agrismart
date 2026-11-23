-- 005: live farming news and push notifications.
--
-- Non-destructive and idempotent: creates new tables only; safe to run twice.
-- (Bare columns, then idempotent ALTERs and unique indexes — the pg-mem pattern of 004.)
--
-- news_items     farming headlines collected from Tunisian media feeds (services/news.js):
--                headline, source, date and link only — never the article text. One row
--                per article url; rows older than 30 days are pruned.
-- announcements  messages the AgriSmart team publishes (POST /api/news/announcements,
--                admin key), in Arabic and French; shown pinned and pushed to phones.
-- push_devices   Expo push tokens of phones that allow news notifications. No user id,
--                no location: only the token, the app language and the platform.
-- news_state     small key/value store (date of the last daily digest).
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
