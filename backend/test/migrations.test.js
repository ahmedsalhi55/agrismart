import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { memoryDb, migration, migrationNames, sqlDir } from './helpers.js';

/** schema.sql as it was before migration 003, taken from git history. */
function legacySchema() {
  return execFileSync('git', ['show', '9e19449:backend/sql/schema.sql'], {
    cwd: sqlDir,
    encoding: 'utf8',
  });
}

test('003 upgrades a pre-003 database without touching existing rows', () => {
  const db = memoryDb(legacySchema());
  db.public.none(migration('002_remove_totp_and_ai_logs.sql'));
  db.public.none(`INSERT INTO users (email, username, password_hash) VALUES ('a@b.tn', 'farmer1', 'h')`);
  db.public.none(
    `INSERT INTO plant_reports (user_id, image_url, diagnosis_json) VALUES (1, 'legacy.jpg', '{"old": true}')`
  );

  db.public.none(migration('003_report_sync.sql'));

  const [row] = db.public.many('SELECT * FROM plant_reports');
  assert.equal(row.image_url, 'legacy.jpg');
  assert.deepEqual(row.diagnosis_json, { old: true });
  assert.equal(row.client_id, null);

  // image_url is now optional — the exact insert that used to fail.
  db.public.none(
    `INSERT INTO plant_reports (user_id, client_id, image_url, diagnosis_json) VALUES (1, 'c1aaaaaa', NULL, '{}')`
  );
  assert.equal(db.public.many('SELECT * FROM plant_reports').length, 2);
});

test('003 is idempotent', () => {
  const db = memoryDb(legacySchema());
  db.public.none(migration('003_report_sync.sql'));
  db.public.none(migration('003_report_sync.sql'));
});

test('003 is a no-op on a fresh database built from schema.sql', () => {
  const db = memoryDb();
  db.public.none(migration('003_report_sync.sql'));
});

test('(user_id, client_id) is unique; legacy NULL client_ids do not collide', () => {
  const db = memoryDb();
  db.public.none(`INSERT INTO users (email, username, password_hash) VALUES ('a@b.tn', 'u', 'h')`);
  db.public.none(`INSERT INTO plant_reports (user_id, client_id) VALUES (1, NULL), (1, NULL)`);
  db.public.none(`INSERT INTO plant_reports (user_id, client_id) VALUES (1, 'dup-0001')`);
  assert.throws(() => db.public.none(`INSERT INTO plant_reports (user_id, client_id) VALUES (1, 'dup-0001')`));
});

test('every migration file is idempotent against the current schema', () => {
  for (const name of migrationNames()) {
    const db = memoryDb();
    db.public.none(migration(name));
    db.public.none(migration(name));
  }
});

test('004 adds training_photos to a 003 database, keeps reports, and enforces its rules', () => {
  const db = memoryDb(legacySchema());
  db.public.none(migration('002_remove_totp_and_ai_logs.sql'));
  db.public.none(migration('003_report_sync.sql'));
  db.public.none(`INSERT INTO users (email, username, password_hash) VALUES ('a@b.tn', 'farmer1', 'h')`);
  db.public.none(`INSERT INTO plant_reports (user_id, client_id) VALUES (1, 'keep-0001')`);

  db.public.none(migration('004_training_photos.sql'));
  db.public.none(migration('004_training_photos.sql'));

  assert.equal(db.public.many('SELECT * FROM plant_reports').length, 1);
  db.public.none(
    `INSERT INTO training_photos (id, token_hash, image, image_bytes, outcome) VALUES ('${'a'.repeat(32)}', '${'b'.repeat(64)}', '\\x0102', 2, 'diagnosis')`
  );
  const [row] = db.public.many('SELECT * FROM training_photos');
  assert.ok(row.created_at, 'created_at defaults to now');
  assert.throws(() => db.public.none(`INSERT INTO training_photos (id, token_hash, image, image_bytes, outcome) VALUES ('${'a'.repeat(32)}', 'x', '\\x01', 1, 'x')`), 'ids are unique');
  assert.throws(() => db.public.none(`INSERT INTO training_photos (id, token_hash, image_bytes, outcome) VALUES ('${'c'.repeat(32)}', 'x', 1, 'x')`), 'an image is required');
});

test('005 adds the news and push tables to a 004 database without touching other rows', () => {
  const db = memoryDb(legacySchema());
  db.public.none(migration('002_remove_totp_and_ai_logs.sql'));
  db.public.none(migration('003_report_sync.sql'));
  db.public.none(migration('004_training_photos.sql'));
  db.public.none(`INSERT INTO users (email, username, password_hash) VALUES ('a@b.tn', 'farmer1', 'h')`);

  db.public.none(migration('005_news_push.sql'));
  db.public.none(migration('005_news_push.sql'));

  assert.equal(db.public.many('SELECT * FROM users').length, 1);
  db.public.none(`INSERT INTO news_items (url, title, source, lang, published_at) VALUES ('https://a.tn/1', 't', 's', 'fr', NOW())`);
  assert.throws(() => db.public.none(`INSERT INTO news_items (url, title, source, lang, published_at) VALUES ('https://a.tn/1', 't', 's', 'fr', NOW())`), 'one row per article');
  assert.throws(() => db.public.none(`INSERT INTO announcements (title_ar) VALUES ('x')`), 'both titles are required');
  db.public.none(`INSERT INTO push_devices (token, language) VALUES ('ExponentPushToken[x]', 'ar')`);
  assert.throws(() => db.public.none(`INSERT INTO push_devices (token, language) VALUES ('ExponentPushToken[x]', 'fr')`), 'one row per phone');
  const [d] = db.public.many('SELECT * FROM push_devices');
  assert.ok(d.created_at && d.last_seen, 'timestamps default to now');
});
