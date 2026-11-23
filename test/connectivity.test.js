import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROBE_URL, internetReachable } from '../src/services/connectivity.js';

test('any answer from the probe means the internet works', async () => {
  let asked = null;
  assert.equal(await internetReachable({ fetchImpl: async (url) => { asked = url; return { status: 200 }; } }), true);
  assert.equal(asked, PROBE_URL);
  assert.equal(await internetReachable({ fetchImpl: async () => ({ status: 503 }) }), true);
});

test('no answer means no internet: network error, or silence past the time limit', async () => {
  assert.equal(await internetReachable({ fetchImpl: async () => { throw new TypeError('Network request failed'); } }), false);
  const started = Date.now();
  assert.equal(await internetReachable({ fetchImpl: () => new Promise(() => {}), timeoutMs: 50 }), false);
  assert.ok(Date.now() - started < 1000);
  assert.equal(await internetReachable({ fetchImpl: null }), false); // no fetch at all
});

test('the probe carries no farm or user data', () => {
  assert.equal(PROBE_URL, 'https://api.open-meteo.com/v1/forecast?latitude=36.8&longitude=10.2&current=temperature_2m');
});
