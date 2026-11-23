import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { bootApp, fakeMlService } from './helpers.js';

// Stand-in Pl@ntNet (never the real one), set before the app boots.
let pnReply = () => ({ status: 200, body: { results: [] } });
let pnCalls = 0;
const pn = createServer((req, res) => {
  req.on('data', () => {});
  req.on('end', () => {
    pnCalls += 1;
    const { status, body } = pnReply(req);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
});
await new Promise((r) => pn.listen(0, '127.0.0.1', r));
process.env.PLANTNET_API_KEY = 'test-plantnet-key';
process.env.PLANTNET_ENDPOINT = `http://127.0.0.1:${pn.address().port}`;
process.env.PLANTNET_DAILY_LIMIT = '1000';

const mlOk = (cls, confidence = 0.8) => ({
  status: 200,
  body: { success: true, result: { prediction: { class_name: cls, confidence }, top_predictions: [] }, checks: { leaf_validation: 'passed', field_validated: false } },
});
let mlReply = () => mlOk('Tomato___healthy');
let mlBodies = [];

let api;
let ml;
let plantnet;
before(async () => {
  ml = await fakeMlService((req, raw) => {
    mlBodies.push(raw);
    return mlReply(req, raw);
  });
  api = await bootApp({ mlUrl: ml.url });
  plantnet = await import('../src/services/plantnet.js');
});
after(() => {
  api?.close();
  ml?.close();
  pn.close();
});
beforeEach(() => {
  pnCalls = 0;
  mlBodies = [];
  plantnet.resetPlantnetBudget();
  process.env.PLANTNET_API_KEY = 'test-plantnet-key';
});

const pnSays = (...results) => () => ({ status: 200, body: { results: results.map(([name, score, description]) => ({ name, score, description })) } });

// A tiny real JPEG header with an EXIF (APP1) segment holding a fake GPS tag.
const jpegWithExif = Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  Buffer.from([0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'),
  Buffer.from([0xff, 0xe1, 0x00, 0x13]), Buffer.from('Exif\0\0GPS:36.80N\0', 'latin1'), // length = 17 + 2
  Buffer.from([0xff, 0xda, 0x00, 0x08]), Buffer.from([1, 1, 0, 0, 0x3f, 0]), Buffer.alloc(40, 0x55), Buffer.from([0xff, 0xd9]),
]);
const predict = (crop, extra = {}, image = Buffer.alloc(64, 7)) =>
  api.call('POST', '/api/ai/predict/ml-json', { json: { imageBase64: image.toString('base64'), ...(crop ? { crop } : {}), ...extra } });

// ---------------------------------------------------------------- the Tunisian catalog

test('wheat (Pl@ntNet only): yellow rust is answered from the catalog; our model only checks the leaf', async () => {
  mlReply = () => mlOk('Apple___Apple_scab', 0.9); // whatever it says, it does not know wheat
  pnReply = pnSays(['PUCCSI', 0.46, 'Puccinia striiformis f. sp. tritici - Rouille jaune'], ['SEPTTR', 0.2]);
  const res = await predict('wheat');
  assert.equal(res.status, 200);
  assert.equal(res.body.result.prediction.class_name, 'PN:yellow_rust');
  assert.equal(res.body.result.prediction.plant, 'wheat');
  assert.deepEqual(res.body.result.top_predictions.map((p) => p.class_name), ['PN:yellow_rust', 'PN:septoria_wheat']);
  assert.equal(res.body.checks.verification.status, 'plantnet_only');
  assert.doesNotMatch(mlBodies[0], /name="crop"/, 'our model is not told a crop it does not know');
});

test('citrus: a Pl@ntNet "greening" answer becomes the HLB class, so the app guard handles it', async () => {
  pnReply = pnSays(['LIBEAS', 0.6]);
  const res = await predict('citrus');
  assert.equal(res.status, 200);
  assert.equal(res.body.result.prediction.class_name, 'Orange___Haunglongbing_(Citrus_greening)');
});

test('something outside our lists is shown only when it is Pl@ntNet top answer and sure (>= 0.30)', async () => {
  pnReply = pnSays(['ZZZZZZ', 0.52, 'Organisme inconnu - Maladie rare']);
  let res = await predict('almond');
  assert.equal(res.status, 200);
  assert.equal(res.body.result.prediction.class_name, 'PN:other:ZZZZZZ');
  assert.equal(res.body.result.prediction.label, 'Organisme inconnu - Maladie rare');
  pnReply = pnSays(['ZZZZZZ', 0.2]);
  res = await predict('almond');
  assert.equal(res.status, 400);
  assert.equal(res.body.reason, 'unsure');
  pnReply = pnSays(['PUCCSI', 0.9]); // a wheat disease on an almond photo: known code, wrong crop
  res = await predict('almond');
  assert.equal(res.body.reason, 'unsure');
});

test('the new crops (2026-11-18) are answered from the catalog: watermelon wilt, onion mildew, chocolate spot, strawberry mite, apricot canker', async () => {
  mlReply = () => mlOk('Apple___Apple_scab', 0.9); // our model knows none of these crops
  const cases = [
    ['melon', 'FUSANV', 'PN:cucurbit_fusarium'],
    ['onion', 'PERODE', 'PN:onion_downy_mildew'],
    ['legumes', 'BOTRFA', 'PN:chocolate_spot'],
    ['strawberry', 'TETRUR', 'PN:spider_mite'],
    ['apricot', 'XANTPR', 'PN:stone_fruit_canker'],
  ];
  for (const [crop, code, cls] of cases) {
    pnReply = pnSays([code, 0.4]);
    const res = await predict(crop);
    assert.equal(res.status, 200, crop);
    assert.equal(res.body.result.prediction.class_name, cls, crop);
    assert.equal(res.body.checks.verification.status, 'plantnet_only', crop);
  }
  pnReply = pnSays(['PERODE', 0.6]); // onion mildew on a strawberry photo: known code, wrong crop
  assert.equal((await predict('strawberry')).body.reason, 'unsure');
});

// ---------------------------------------------------------------- verification

test('both checks agree, or disagree: the answer says which, and keeps our model\'s view', async () => {
  mlReply = () => mlOk('Tomato___Late_blight');
  pnReply = pnSays(['PHYTIN', 0.4]);
  let res = await predict('tomato');
  assert.deepEqual(res.body.checks.verification, { status: 'agree', model: 'Tomato___Late_blight' });
  mlReply = () => mlOk('Tomato___Early_blight');
  res = await predict('tomato');
  assert.deepEqual(res.body.checks.verification, { status: 'disagree', model: 'Tomato___Early_blight' });
  assert.equal(res.body.result.prediction.class_name, 'Tomato___Late_blight', 'Pl@ntNet leads');
});

test('olive: our model leads; Pl@ntNet is asked only when it cannot answer', async () => {
  mlReply = () => mlOk('olive___peacock_spot');
  let res = await predict('olive');
  assert.equal(res.body.result.prediction.class_name, 'olive___peacock_spot');
  assert.equal(res.body.checks.verification.status, 'model_only');
  assert.equal(pnCalls, 0);

  mlReply = () => ({ status: 400, body: { valid: false, reason: 'low_confidence' } });
  pnReply = pnSays(['DACUOL', 0.35]);
  res = await predict('olive');
  assert.equal(res.status, 200);
  assert.equal(res.body.result.prediction.class_name, 'PN:olive_fly');
  assert.equal(pnCalls, 1);
});

test('a Pl@ntNet-only crop without a key is "unsupported"; with a key but Pl@ntNet down, "try later" (503)', async () => {
  process.env.PLANTNET_API_KEY = '';
  let res = await predict('date_palm');
  assert.equal(res.status, 400);
  assert.equal(res.body.reason, 'unsupported_crop');
  process.env.PLANTNET_API_KEY = 'test-plantnet-key';
  pnReply = () => ({ status: 500, body: {} });
  res = await predict('date_palm');
  assert.equal(res.status, 503);
});

// ---------------------------------------------------------------- shared photos

test('nothing is stored unless the farmer agreed (share)', async () => {
  const before = (await api.pool.query('SELECT COUNT(*)::int AS n FROM training_photos')).rows[0].n;
  mlReply = () => mlOk('Tomato___Late_blight');
  pnReply = pnSays(['PHYTIN', 0.4]);
  const res = await predict('tomato');
  assert.equal(res.body.training, undefined);
  assert.equal((await api.pool.query('SELECT COUNT(*)::int AS n FROM training_photos')).rows[0].n, before);
});

test('a shared photo is stored without its metadata, with the outcome, and only its sender can label or delete it', async () => {
  mlReply = () => mlOk('Tomato___Early_blight');
  pnReply = pnSays(['PHYTIN', 0.4]);
  const res = await predict('tomato', { share: true }, jpegWithExif);
  assert.equal(res.status, 200);
  const { id, token } = res.body.training;
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.match(token, /^[0-9a-f]{48}$/);

  const { rows } = await api.pool.query('SELECT * FROM training_photos WHERE id = $1', [id]);
  const row = rows[0];
  assert.equal(row.crop, 'tomato');
  assert.equal(row.outcome, 'diagnosis');
  assert.equal(row.label, 'Tomato___Late_blight');
  assert.equal(row.source, 'plantnet');
  assert.equal(row.model_answer, 'Tomato___Early_blight');
  assert.equal(row.plantnet_code, 'PHYTIN');
  assert.equal(row.verification, 'disagree');
  assert.notEqual(row.token_hash, token, 'only a hash of the token is kept');
  // pg-mem does not round-trip binary parameters (real Postgres does, via node-postgres),
  // so check the stored size here and the stripping itself on the function below.
  const { stripJpegMetadata } = await import('../src/services/trainingPhotos.js');
  assert.equal(row.image_bytes, stripJpegMetadata(jpegWithExif).length);
  assert.ok(row.image_bytes < jpegWithExif.length, 'EXIF removed before storing');

  assert.equal((await api.call('PUT', `/api/ai/training-photos/${id}`, { json: { token: 'f'.repeat(48), feedback: 'wrong' } })).status, 404);
  assert.equal((await api.call('PUT', `/api/ai/training-photos/${id}`, { json: { token, feedback: 'nope' } })).status, 422);
  assert.equal((await api.call('PUT', `/api/ai/training-photos/${id}`, { json: { token, feedback: 'wrong' } })).status, 204);
  assert.equal((await api.pool.query('SELECT feedback FROM training_photos WHERE id = $1', [id])).rows[0].feedback, 'wrong');

  assert.equal((await api.call('DELETE', `/api/ai/training-photos/${id}`, { json: { token: 'f'.repeat(48) } })).status, 404);
  assert.equal((await api.call('DELETE', `/api/ai/training-photos/${id}`, { json: { token } })).status, 204);
  assert.equal((await api.pool.query('SELECT COUNT(*)::int AS n FROM training_photos WHERE id = $1', [id])).rows[0].n, 0);
});

test('refused photos are kept too when shared (hard cases for training); a 503 is not (it will be retried)', async () => {
  mlReply = () => ({ status: 400, body: { valid: false, reason: 'not_leaf' } });
  let res = await predict('tomato', { share: true });
  assert.equal(res.status, 400);
  assert.ok(res.body.training?.id);
  const { rows } = await api.pool.query('SELECT outcome FROM training_photos WHERE id = $1', [res.body.training.id]);
  assert.equal(rows[0].outcome, 'not_leaf');

  mlReply = () => ({ status: 500, body: {} });
  pnReply = () => ({ status: 500, body: {} });
  res = await predict('wheat', { share: true });
  assert.equal(res.status, 503);
  assert.equal(res.body.training, undefined);
});

test('the store stops at TRAINING_PHOTOS_MAX', async () => {
  const n = (await api.pool.query('SELECT COUNT(*)::int AS n FROM training_photos')).rows[0].n;
  process.env.TRAINING_PHOTOS_MAX = String(n);
  try {
    mlReply = () => mlOk('Tomato___Late_blight');
    pnReply = pnSays(['PHYTIN', 0.4]);
    const res = await predict('tomato', { share: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.training, undefined);
  } finally {
    delete process.env.TRAINING_PHOTOS_MAX;
  }
});

test('stripJpegMetadata removes EXIF (GPS), keeps the JFIF header and the image data', async () => {
  const { stripJpegMetadata } = await import('../src/services/trainingPhotos.js');
  const out = stripJpegMetadata(jpegWithExif);
  assert.equal(out[0], 0xff);
  assert.equal(out[1], 0xd8);
  assert.ok(!out.includes(Buffer.from('GPS')), 'EXIF gone');
  assert.ok(out.includes(Buffer.from('JFIF')), 'JFIF kept');
  assert.ok(out.subarray(-2).equals(Buffer.from([0xff, 0xd9])), 'image data and end marker kept');
});

test('stripJpegMetadata leaves non-JPEG data untouched', async () => {
  const { stripJpegMetadata } = await import('../src/services/trainingPhotos.js');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  assert.equal(stripJpegMetadata(png), png);
});
