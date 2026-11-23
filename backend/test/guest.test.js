import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, fakeMlService } from './helpers.js';

// A small guest cap so the test can reach it. Must be set before the app is imported.
process.env.GUEST_AI_RATE_LIMIT_MAX = '3';

let api;
let ml;
let calls = 0;

before(async () => {
  ml = await fakeMlService(() => {
    calls += 1;
    return { status: 200, body: { success: true, result: { prediction: { confidence: 0.8 } }, checks: null } };
  });
  api = await bootApp({ mlUrl: ml.url });
});

after(() => {
  api?.close();
  ml?.close();
});

const tinyImage = Buffer.alloc(64, 7).toString('base64');
const predict = (opts = {}) => api.call('POST', '/api/ai/predict/ml-json', { json: { imageBase64: tinyImage, crop: 'olive' }, ...opts });

test('a farmer without an account can analyse a photo', async () => {
  const res = await predict();
  assert.equal(res.status, 200);
  assert.equal(res.body.result.prediction.confidence, 0.8);
});

test('an expired or broken token is treated as a guest, not refused', async () => {
  const res = await predict({ token: 'not-a-jwt' });
  assert.equal(res.status, 200);
});

test('guests are capped per hour with a code the app understands; ML is not called', async () => {
  const before = calls;
  const res = await predict(); // 3rd guest analysis: still allowed
  assert.equal(res.status, 200);
  const over = await predict();
  assert.equal(over.status, 429);
  assert.equal(over.body.error, 'guest_limit');
  assert.equal(calls, before + 1);
});

test('signed-in farmers are not held by the guest cap', async () => {
  const u = await api.createUser('member@test.tn', 'member');
  for (let i = 0; i < 3; i += 1) {
    assert.equal((await predict({ token: u.token })).status, 200);
  }
});

test('the notebook backup still needs an account', async () => {
  assert.equal((await api.call('GET', '/api/ai/reports')).status, 401);
});
