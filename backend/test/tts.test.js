import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { bootApp } from './helpers.js';

// A fake Azure endpoint: records requests, answers with fake mp3 bytes.
let azure;
let calls = [];
let reply = () => ({ status: 200, body: Buffer.from('ID3fake-mp3') });
let api;

before(async () => {
  azure = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      calls.push({ headers: req.headers, body });
      const r = reply();
      res.writeHead(r.status, { 'content-type': 'audio/mpeg' });
      res.end(r.body);
    });
  });
  await new Promise((r) => azure.listen(0, '127.0.0.1', r));
  process.env.AZURE_SPEECH_KEY = 'test-key';
  process.env.AZURE_TTS_ENDPOINT = `http://127.0.0.1:${azure.address().port}/cognitiveservices/v1`;
  process.env.TTS_DAILY_CHAR_BUDGET = '200';
  api = await bootApp();
});

after(() => {
  api?.close();
  azure?.close();
});

test('speaks a sentence once, then serves it from cache', async () => {
  calls = [];
  const a = await api.call('POST', '/api/tts', { json: { lang: 'ar', text: 'مساء الخير.' } });
  assert.equal(a.status, 200);
  assert.match(a.body.url, /^\/api\/tts\/[0-9a-f]{32}\.mp3$/);
  const b = await api.call('POST', '/api/tts', { json: { lang: 'ar', text: 'مساء الخير.' } });
  assert.equal(b.body.id, a.body.id);
  assert.equal(calls.length, 1, 'second request must not reach Azure');

  const audio = await fetch(api.baseUrl + a.body.url);
  assert.equal(audio.status, 200);
  assert.equal(audio.headers.get('content-type'), 'audio/mpeg');
  assert.equal(Buffer.from(await audio.arrayBuffer()).toString(), 'ID3fake-mp3');
});

test('sends Tunisian Arabic SSML with the key, text escaped', async () => {
  calls = [];
  await api.call('POST', '/api/tts', { json: { lang: 'ar', text: 'رطوبة <93> & رياح' } });
  const c = calls[0];
  assert.equal(c.headers['ocp-apim-subscription-key'], 'test-key');
  assert.match(c.headers['x-microsoft-outputformat'], /mp3/);
  assert.match(c.body, /xml:lang="ar-TN"/);
  assert.match(c.body, /ar-TN-ReemNeural/);
  assert.match(c.body, /رطوبة &lt;93&gt; &amp; رياح/);
});

test('French uses the French voice', async () => {
  calls = [];
  await api.call('POST', '/api/tts', { json: { lang: 'fr', text: 'Bonsoir.' } });
  assert.match(calls[0].body, /fr-FR-DeniseNeural/);
});

test('Azure: a message in one request, sentence starts estimated from its length', async () => {
  calls = [];
  const r = await api.call('POST', '/api/tts', { json: { lang: 'fr', sentences: ['Un.', 'Deux.'] } });
  assert.equal(r.status, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0].body, /Un\. Deux\./);
  assert.equal(r.body.marks.length, 2);
  assert.equal(r.body.marks[0], 0);
  assert.ok(r.body.marks[1] > 0, 'second sentence starts later');
});

test('rejects bad input', async () => {
  for (const json of [{ lang: 'en', text: 'hi' }, { lang: 'fr', text: '' }, { lang: 'fr', text: 'x'.repeat(401) }, { lang: 'fr' }]) {
    assert.equal((await api.call('POST', '/api/tts', { json })).status, 400);
  }
});

test('unknown audio id is a 404, not an error page', async () => {
  const res = await fetch(`${api.baseUrl}/api/tts/${'0'.repeat(32)}.mp3`);
  assert.equal(res.status, 404);
});

test('upstream quota (429) and faults become codes the app can act on', async () => {
  reply = () => ({ status: 429, body: '' });
  const q = await api.call('POST', '/api/tts', { json: { lang: 'fr', text: 'Quota épuisé ?' } });
  assert.equal(q.status, 503);
  assert.equal(q.body.error, 'tts_budget');
  reply = () => ({ status: 500, body: 'boom' });
  const f = await api.call('POST', '/api/tts', { json: { lang: 'fr', text: 'Panne du service.' } });
  assert.equal(f.status, 502);
  assert.deepEqual(f.body, { error: 'tts_failed' });
  reply = () => ({ status: 200, body: Buffer.from('ID3fake-mp3') });
});

test('the daily character budget stops synthesis before the free quota', async () => {
  const long = 'Une phrase assez longue pour épuiser le budget quotidien de caractères. ';
  let last;
  for (let i = 0; i < 6; i += 1) last = await api.call('POST', '/api/tts', { json: { lang: 'fr', text: `${long}${i}` } });
  assert.equal(last.status, 503);
  assert.equal(last.body.error, 'tts_budget');
});
