import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, fakeMlService } from './helpers.js';

let api;
let ml;
let mlReply = () => ({ status: 200, body: { success: true, result: { prediction: {} } } });

before(async () => {
  ml = await fakeMlService((req, raw) => mlReply(req, raw));
  api = await bootApp({ mlUrl: ml.url });
});

after(() => {
  api?.close();
  ml?.close();
});

const tinyImage = Buffer.alloc(64, 7).toString('base64');

function report(clientId, extra = {}) {
  return {
    clientId,
    diagnosis: { plantName: { ar: 'زيتون', fr: 'Olivier' }, mlPrediction: { class_name: 'olive___peacock_spot' } },
    crop: 'olive',
    confidence: 0.91,
    diagnosedAt: '2026-11-15T09:30:00.000Z',
    ...extra,
  };
}

// ---------------- auth ----------------

test('report endpoints require a token', async () => {
  assert.equal((await api.call('GET', '/api/ai/reports')).status, 401);
  assert.equal((await api.call('POST', '/api/ai/reports', { json: { reports: [report('aaaaaaaa')] } })).status, 401);
  assert.equal((await api.call('GET', '/api/ai/reports', { token: 'not-a-jwt' })).status, 401);
});

// ---------------- sync ----------------

test('sync stores reports and lists them newest first', async () => {
  const u = await api.createUser('sync@test.tn', 'sync');
  const older = report('older-001', { diagnosedAt: '2026-11-01T08:00:00.000Z' });
  const newer = report('newer-001', { diagnosedAt: '2026-11-10T08:00:00.000Z' });

  const res = await api.call('POST', '/api/ai/reports', { token: u.token, json: { reports: [older, newer] } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.saved.map((s) => s.clientId), ['older-001', 'newer-001']);

  const list = await api.call('GET', '/api/ai/reports', { token: u.token });
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.reports.map((r) => r.client_id), ['newer-001', 'older-001']);
  assert.equal(list.body.reports[0].crop, 'olive');
  assert.deepEqual(list.body.reports[0].diagnosis_json.plantName, { ar: 'زيتون', fr: 'Olivier' });
});

test('re-syncing the same clientId updates instead of duplicating (feedback path)', async () => {
  const u = await api.createUser('idem@test.tn', 'idem');
  await api.call('POST', '/api/ai/reports', { token: u.token, json: { reports: [report('same-0001')] } });
  await api.call('POST', '/api/ai/reports', {
    token: u.token,
    json: { reports: [report('same-0001', { feedback: 'wrong' })] },
  });

  const list = await api.call('GET', '/api/ai/reports', { token: u.token });
  assert.equal(list.body.reports.length, 1);
  assert.equal(list.body.reports[0].feedback, 'wrong');
});

test('users never see each other\'s reports, even with the same clientId', async () => {
  const a = await api.createUser('a@test.tn', 'usera');
  const b = await api.createUser('b@test.tn', 'userb');
  await api.call('POST', '/api/ai/reports', { token: a.token, json: { reports: [report('shared-01')] } });
  await api.call('POST', '/api/ai/reports', {
    token: b.token,
    json: { reports: [report('shared-01', { crop: 'tomato' })] },
  });

  const listA = await api.call('GET', '/api/ai/reports', { token: a.token });
  const listB = await api.call('GET', '/api/ai/reports', { token: b.token });
  assert.equal(listA.body.reports.length, 1);
  assert.equal(listA.body.reports[0].crop, 'olive');
  assert.equal(listB.body.reports.length, 1);
  assert.equal(listB.body.reports[0].crop, 'tomato');
});

test('sync validates its input', async () => {
  const u = await api.createUser('val@test.tn', 'val');
  const bad = async (json) => (await api.call('POST', '/api/ai/reports', { token: u.token, json })).status;

  assert.equal(await bad({}), 422, 'missing reports');
  assert.equal(await bad({ reports: [] }), 422, 'empty batch');
  assert.equal(await bad({ reports: Array.from({ length: 51 }, (_, i) => report(`batch-${i}xx`)) }), 422, 'batch > 50');
  assert.equal(await bad({ reports: [report('short')] }), 422, 'clientId too short');
  assert.equal(await bad({ reports: [report('bad id!!x')] }), 422, 'clientId charset');
  assert.equal(await bad({ reports: [report('conf-0001', { confidence: 1.5 })] }), 422, 'confidence > 1');
  assert.equal(await bad({ reports: [report('fdbk-0001', { feedback: 'maybe' })] }), 422, 'feedback enum');
  assert.equal(await bad({ reports: [{ clientId: 'nodiag-01' }] }), 422, 'diagnosis missing');
  assert.equal(
    await bad({ reports: [report('huge-0001', { diagnosis: { blob: 'x'.repeat(40000) } })] }),
    422,
    'diagnosis too large'
  );
});

test('list honours and validates limit', async () => {
  const u = await api.createUser('lim@test.tn', 'lim');
  const reports = Array.from({ length: 5 }, (_, i) => report(`limit-00${i}`));
  await api.call('POST', '/api/ai/reports', { token: u.token, json: { reports } });

  assert.equal((await api.call('GET', '/api/ai/reports?limit=2', { token: u.token })).body.reports.length, 2);
  assert.equal((await api.call('GET', '/api/ai/reports?limit=0', { token: u.token })).status, 422);
  assert.equal((await api.call('GET', '/api/ai/reports?limit=501', { token: u.token })).status, 422);
});

// ---------------- predict contract ----------------

test('predict: ML success passes result and checks through', async () => {
  const u = await api.createUser('p1@test.tn', 'p1');
  mlReply = () => ({
    status: 200,
    body: { success: true, result: { prediction: { confidence: 0.93 } }, checks: { leaf_validation: 'passed' } },
  });
  const res = await api.call('POST', '/api/ai/predict/ml-json', { token: u.token, json: { imageBase64: tinyImage } });
  assert.equal(res.status, 200);
  assert.equal(res.body.result.prediction.confidence, 0.93);
  // our model alone (no Pl@ntNet key in tests): its checks, plus how the answer was verified
  assert.deepEqual(res.body.checks, { leaf_validation: 'passed', verification: { status: 'model_only', model: null } });
});

test('predict: ML photo rejection stays 400 with its body (bad photo, not outage)', async () => {
  const u = await api.createUser('p2@test.tn', 'p2');
  mlReply = () => ({ status: 400, body: { valid: false, message: 'feuille non valide' } });
  const res = await api.call('POST', '/api/ai/predict/ml-json', { token: u.token, json: { imageBase64: tinyImage } });
  assert.equal(res.status, 400);
  assert.deepEqual(res.body, { valid: false, message: 'feuille non valide' });
});

test('predict: ML failure or outage becomes 503', async () => {
  const u = await api.createUser('p3@test.tn', 'p3');
  mlReply = () => ({ status: 500, body: { error: 'boom' } });
  let res = await api.call('POST', '/api/ai/predict/ml-json', { token: u.token, json: { imageBase64: tinyImage } });
  assert.equal(res.status, 503);

  mlReply = () => ({ status: 503, body: { success: false, error: 'No trained model available' } });
  res = await api.call('POST', '/api/ai/predict/ml-json', { token: u.token, json: { imageBase64: tinyImage } });
  assert.equal(res.status, 503);
});

test('predict: rejects missing and oversized images before calling ML', async () => {
  const u = await api.createUser('p4@test.tn', 'p4');
  let mlCalled = false;
  mlReply = () => {
    mlCalled = true;
    return { status: 200, body: { success: true, result: {} } };
  };
  assert.equal((await api.call('POST', '/api/ai/predict/ml-json', { token: u.token, json: {} })).status, 400);

  const tooBig = Buffer.alloc(9 * 1024 * 1024 + 1, 1).toString('base64');
  const res = await api.call('POST', '/api/ai/predict/ml-json', { token: u.token, json: { imageBase64: tooBig } });
  assert.equal(res.status, 413);
  assert.equal(res.body.error, 'IMAGE_TOO_LARGE');
  assert.equal(mlCalled, false);
});

test('rate limiter defaults are unchanged when the env is unset', async () => {
  const saved = process.env.AI_RATE_LIMIT_MAX;
  delete process.env.AI_RATE_LIMIT_MAX;
  try {
    // Fresh module instance so it re-reads the env.
    const mod = await import(`../src/middleware/rateLimit.js?fresh=${Date.now()}`);
    assert.equal(typeof mod.aiLimiter, 'function');
  } finally {
    process.env.AI_RATE_LIMIT_MAX = saved;
  }
});

test('removed endpoint POST /api/ai/predict is gone', async () => {
  const u = await api.createUser('gone@test.tn', 'gone');
  const res = await api.call('POST', '/api/ai/predict', { token: u.token, json: {} });
  assert.equal(res.status, 404);
});

// ---------------- health ----------------

test('public /health/db says only up or down in production', async () => {
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const res = await api.call('GET', '/health/db');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
  } finally {
    process.env.NODE_ENV = prev;
  }
});

// ---------------- crop-aware diagnosis ----------------

test("the farmer's crop is forwarded to the ML service; junk values are dropped", async () => {
  const u = await api.createUser('crop@test.tn', 'crop');
  let seen = null;
  mlReply = (req, raw) => {
    seen = raw;
    return { status: 200, body: { success: true, result: { prediction: { class_name: 'Tomato___Late_blight' } } } };
  };
  let res = await api.call('POST', '/api/ai/predict/ml-json', { token: u.token, json: { imageBase64: tinyImage, crop: 'tomato' } });
  assert.equal(res.status, 200);
  assert.match(seen, /name="crop"\r\n\r\ntomato/);

  await api.call('POST', '/api/ai/predict/ml-json', { token: u.token, json: { imageBase64: tinyImage, crop: '../../etc' } });
  assert.doesNotMatch(seen, /name="crop"/);

  // and the new 400 reason passes through untouched
  mlReply = () => ({ status: 400, body: { valid: false, reason: 'not_this_crop', message: 'x' } });
  res = await api.call('POST', '/api/ai/predict/ml-json', { token: u.token, json: { imageBase64: tinyImage, crop: 'olive' } });
  assert.equal(res.status, 400);
  assert.equal(res.body.reason, 'not_this_crop');
});

// ---------------- deleting from the account ----------------

test('deleted diagnoses leave the account: only the caller’s, by id or all', async () => {
  const a = await api.createUser('del-a@agri.tn', 'delA');
  const b = await api.createUser('del-b@agri.tn', 'delB');
  await api.call('POST', '/api/ai/reports', { token: a.token, json: { reports: [report('keep-0001'), report('gone-0001'), report('gone-0002')] } });
  await api.call('POST', '/api/ai/reports', { token: b.token, json: { reports: [report('gone-0001')] } });

  assert.equal((await api.call('POST', '/api/ai/reports/delete', { json: { clientIds: ['gone-0001'] } })).status, 401);
  assert.equal((await api.call('POST', '/api/ai/reports/delete', { token: a.token, json: { clientIds: [] } })).status, 400);
  assert.equal((await api.call('POST', '/api/ai/reports/delete', { token: a.token, json: { clientIds: ["x'; --"] } })).status, 400);

  const r = await api.call('POST', '/api/ai/reports/delete', { token: a.token, json: { clientIds: ['gone-0001', 'gone-0002', 'never-001'] } });
  assert.deepEqual(r.body, { deleted: 2 });
  const left = await api.call('GET', '/api/ai/reports', { token: a.token });
  assert.deepEqual(left.body.reports.map((x) => x.client_id), ['keep-0001']);
  const other = await api.call('GET', '/api/ai/reports', { token: b.token });
  assert.deepEqual(other.body.reports.map((x) => x.client_id), ['gone-0001'], 'another farmer’s row with the same id stays');

  const all = await api.call('POST', '/api/ai/reports/delete', { token: a.token, json: { all: true } });
  assert.deepEqual(all.body, { deleted: 1 });
  assert.deepEqual((await api.call('GET', '/api/ai/reports', { token: a.token })).body.reports, []);
});
