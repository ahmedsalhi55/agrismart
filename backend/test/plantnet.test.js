import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { bootApp, fakeMlService } from './helpers.js';

// A stand-in Pl@ntNet. Set before the app boots so the hermetic pinning keeps them.
let pnReply = () => ({ status: 200, body: { results: [] } });
let pnCalls = [];
const pn = createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    pnCalls.push({ url: req.url, body: Buffer.concat(chunks).toString('latin1') });
    const { status, body } = pnReply(req);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
});
await new Promise((r) => pn.listen(0, '127.0.0.1', r));
process.env.PLANTNET_API_KEY = 'test-plantnet-key';
process.env.PLANTNET_ENDPOINT = `http://127.0.0.1:${pn.address().port}`;
process.env.PLANTNET_DAILY_LIMIT = '1000';

const mlOk = (cls = 'Tomato___healthy', confidence = 0.7) => ({
  status: 200,
  body: { success: true, result: { prediction: { class_name: cls, confidence }, top_predictions: [] }, checks: { leaf_validation: 'passed', field_validated: false } },
});
let mlReply = () => mlOk();

let api;
let ml;
let plantnet;
before(async () => {
  ml = await fakeMlService((req, raw) => mlReply(req, raw));
  api = await bootApp({ mlUrl: ml.url });
  plantnet = await import('../src/services/plantnet.js');
});
after(() => {
  api?.close();
  ml?.close();
  pn.close();
});
beforeEach(() => {
  pnCalls = [];
  plantnet.resetPlantnetBudget();
  process.env.PLANTNET_DAILY_LIMIT = '1000';
});

const tinyImage = Buffer.alloc(64, 7).toString('base64');
const predict = (crop) => api.call('POST', '/api/ai/predict/ml-json', { json: { imageBase64: tinyImage, ...(crop ? { crop } : {}) } });
const pnSays = (...results) => () => ({ status: 200, body: { results: results.map(([name, score]) => ({ name, score })) } });

test("a confident Pl@ntNet answer within the farmer's crop is the diagnosis", async () => {
  mlReply = () => mlOk('Tomato___Septoria_leaf_spot', 0.61);
  pnReply = pnSays(['PLASVI', 0.4], ['PHYTIN', 0.31], ['ALTESO', 0.12]); // grape downy mildew first: not a tomato disease
  const res = await predict('tomato');
  assert.equal(res.status, 200);
  const r = res.body.result;
  assert.equal(r.source, 'plantnet');
  assert.equal(r.prediction.class_name, 'Tomato___Late_blight');
  assert.equal(r.prediction.confidence, 0.31);
  assert.equal(r.prediction.plant, 'Tomato');
  assert.equal(r.prediction.is_healthy, false);
  assert.deepEqual(r.top_predictions.map((p) => p.class_name), ['Tomato___Late_blight', 'Tomato___Early_blight']);
  assert.equal(r.model_top, 'Tomato___Septoria_leaf_spot', "our model's answer is kept for review");
  assert.equal(res.body.checks.second_opinion.provider, 'plantnet');
  assert.equal(res.body.checks.field_validated, false);
  // asked as a leaf, key in the query, never echoed back
  assert.match(pnCalls[0].url, /^\/v2\/diseases\/identify\?api-key=test-plantnet-key&lang=fr/);
  assert.match(pnCalls[0].body, /name="organs"\r\n\r\nleaf/);
  assert.doesNotMatch(JSON.stringify(res.body), /test-plantnet-key/);
});

test('Pl@ntNet also answers when our model refused for crop or confidence', async () => {
  for (const reason of ['low_confidence', 'not_this_crop']) {
    mlReply = () => ({ status: 400, body: { valid: false, reason } });
    pnReply = pnSays(['TYLCV0', 0.55]);
    const res = await predict('tomato');
    assert.equal(res.status, 200, reason);
    assert.equal(res.body.result.prediction.class_name, 'Tomato___Tomato_Yellow_Leaf_Curl_Virus');
    assert.equal(res.body.checks.second_opinion.ours, reason);
  }
});

test('"not a leaf" stays a bad photo, whatever Pl@ntNet says', async () => {
  mlReply = () => ({ status: 400, body: { valid: false, reason: 'not_leaf', message: 'x' } });
  pnReply = pnSays(['PHYTIN', 0.9]);
  const res = await predict('tomato');
  assert.equal(res.status, 400);
  assert.equal(res.body.reason, 'not_leaf');
  assert.equal(pnCalls.length, 0, 'no free request spent on a photo that is not a leaf');
});

test('below the score threshold, or nothing for this crop: "unsure", not a guess', async () => {
  mlReply = () => mlOk('Tomato___Early_blight', 0.95);
  for (const reply of [pnSays(['PHYTIN', 0.06]), pnSays(['PLASVI', 0.8]), () => ({ status: 404, body: { message: 'Species not found' } })]) {
    pnReply = reply;
    const res = await predict('tomato');
    assert.equal(res.status, 400);
    assert.equal(res.body.valid, false);
    assert.equal(res.body.reason, 'unsure');
  }
});

test('"not this crop" from our model is kept when Pl@ntNet finds nothing for the crop', async () => {
  mlReply = () => ({ status: 400, body: { valid: false, reason: 'not_this_crop' } });
  pnReply = pnSays(['PLASVI', 0.7]); // a grape disease, nothing for tomato
  let res = await predict('tomato');
  assert.equal(res.status, 400);
  assert.equal(res.body.reason, 'not_this_crop');
  pnReply = pnSays(['PHYTIN', 0.05]); // a tomato disease, but unsure
  res = await predict('tomato');
  assert.equal(res.body.reason, 'unsure');
});

test('olive and requests without a crop never go to Pl@ntNet', async () => {
  mlReply = () => mlOk('olive___peacock_spot', 0.8);
  let res = await predict('olive');
  assert.equal(res.status, 200);
  assert.equal(res.body.result.prediction.class_name, 'olive___peacock_spot');
  res = await predict(null);
  assert.equal(res.status, 200);
  assert.equal(pnCalls.length, 0);
});

test('Pl@ntNet failing, rate-limiting us or over our daily limit: our model, exactly as before', async () => {
  mlReply = () => mlOk('Potato___Late_blight', 0.83);
  pnReply = () => ({ status: 500, body: {} });
  let res = await predict('potato');
  assert.equal(res.status, 200);
  assert.equal(res.body.result.prediction.class_name, 'Potato___Late_blight');
  assert.equal(res.body.result.source, undefined);

  pnReply = () => ({ status: 429, body: {} });
  res = await predict('potato');
  assert.equal(res.status, 200);
  const before = pnCalls.length;
  res = await predict('potato'); // quota reached: not asked again today
  assert.equal(pnCalls.length, before);
  assert.equal(res.body.result.prediction.class_name, 'Potato___Late_blight');

  plantnet.resetPlantnetBudget();
  process.env.PLANTNET_DAILY_LIMIT = '1';
  pnReply = pnSays(['PHYTIN', 0.5]);
  assert.equal((await predict('potato')).body.result.source, 'plantnet');
  const used = pnCalls.length;
  assert.equal((await predict('potato')).body.result.source, undefined, 'our own daily limit');
  assert.equal(pnCalls.length, used);
});

test('our ML service down: a confident Pl@ntNet answer still helps; otherwise 503', async () => {
  mlReply = () => ({ status: 500, body: {} });
  pnReply = pnSays(['VENTIN', 0.7]);
  let res = await predict('apple');
  assert.equal(res.status, 200);
  assert.equal(res.body.result.prediction.class_name, 'Apple___Apple_scab');
  assert.equal(res.body.checks.leaf_validation, 'plantnet');

  pnReply = () => ({ status: 500, body: {} });
  res = await predict('apple');
  assert.equal(res.status, 503);
});

test('health shows the Pl@ntNet set-up without the key', async () => {
  const res = await api.call('GET', '/api/ai/ml/health');
  assert.equal(res.body.plantnet.configured, true);
  assert.deepEqual(res.body.plantnet.crops, ['olive', 'citrus', 'date_palm', 'almond', 'tomato', 'pepper', 'potato', 'grape', 'apple', 'peach', 'wheat', 'melon', 'onion', 'legumes', 'strawberry', 'apricot']);
  assert.doesNotMatch(JSON.stringify(res.body), /test-plantnet-key/);
});

test('every code maps to a real model class of a covered crop', async () => {
  const classes = (await import('node:fs')).readFileSync(new URL('../../ml/models/class_names.json', import.meta.url), 'utf8');
  for (const cls of Object.keys(plantnet.PLANTNET_CODES)) {
    assert.ok(JSON.parse(classes).includes(cls), cls);
    assert.ok(Object.values(plantnet.PLANTNET_CROPS).includes(cls.split('___')[0]), cls);
  }
  assert.ok(!plantnet.PLANTNET_CODES.Pepper___Bacterial_spot.includes('XANTAA'), 'onion pathogen excluded');
});
