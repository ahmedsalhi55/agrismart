import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { bootApp } from './helpers.js';

// A fake ElevenLabs endpoint: records requests, tracks how many run at once.
let server;
let calls = [];
let active = 0;
let peak = 0;
let status = 200;
let refuseNext = 0; // answer the next N requests with 402, like the free plan for library voices
let api;

before(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const st = refuseNext > 0 ? (refuseNext--, 402) : status;
      active += 1;
      peak = Math.max(peak, active);
      calls.push({ url: req.url, headers: req.headers, body: JSON.parse(body || '{}') });
      setTimeout(() => {
        active -= 1;
        res.writeHead(st, { 'content-type': 'application/json' });
        if (st !== 200) return res.end(JSON.stringify({ detail: { status: st === 402 ? 'payment_required' : 'quota_exceeded' } }));
        // like /with-timestamps: audio + when each character starts (0.05 s per character)
        const chars = [...(JSON.parse(body || '{}').text || '')];
        return res.end(
          JSON.stringify({
            audio_base64: Buffer.from('ID3eleven').toString('base64'),
            alignment: {
              characters: chars,
              character_start_times_seconds: chars.map((_, i) => i * 0.05),
              character_end_times_seconds: chars.map((_, i) => i * 0.05 + 0.05),
            },
          })
        );
      }, 60);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  // Both keys set on purpose: TTS_PROVIDER must win over "Azure first".
  process.env.AZURE_SPEECH_KEY = 'azure-key-unused';
  process.env.AZURE_SPEECH_REGION = 'westeurope';
  process.env.TTS_PROVIDER = 'elevenlabs';
  process.env.ELEVENLABS_API_KEY = 'eleven-key';
  process.env.ELEVENLABS_VOICE_AR = 'arabicVoice123';
  process.env.ELEVENLABS_ENDPOINT = `http://127.0.0.1:${server.address().port}`;
  delete process.env.TTS_DAILY_CHAR_BUDGET; // use the ElevenLabs default (3000/day)
  api = await bootApp();
});

after(() => {
  api?.close();
  server?.close();
});

test('calls ElevenLabs with the key, the voice, Multilingual v2, clean audio and the neighbours', async () => {
  calls = [];
  const r = await api.call('POST', '/api/tts', {
    json: { lang: 'ar', text: 'مساء الخير.', prev: '', next: 'الطقس الآن 20 درجة.' },
  });
  assert.equal(r.status, 200);
  const c = calls[0];
  assert.match(c.url, /^\/v1\/text-to-speech\/arabicVoice123\/with-timestamps\?output_format=mp3_44100_64$/);
  assert.equal(c.headers['xi-api-key'], 'eleven-key');
  assert.equal(c.body.text, 'مساء الخير.');
  assert.equal(c.body.model_id, 'eleven_multilingual_v2');
  assert.equal(c.body.language_code, undefined, 'Multilingual v2 rejects language_code');
  assert.equal(c.body.next_text, 'الطقس الآن 20 درجة.');
  assert.equal(c.body.previous_text, undefined, 'empty context is not sent');
  assert.equal(c.body.voice_settings.speed, 1);
  const audio = await fetch(api.baseUrl + r.body.url);
  assert.equal(Buffer.from(await audio.arrayBuffer()).toString(), 'ID3eleven');
});

test('French falls back to the default multilingual voice', async () => {
  calls = [];
  await api.call('POST', '/api/tts', { json: { lang: 'fr', text: 'Bonsoir.' } });
  assert.match(calls[0].url, /text-to-speech\/EXAVITQu4vr4xnSDxMaL\/with-timestamps\?/);
});

test('the same words in another place are synthesised again (context changes the id)', async () => {
  calls = [];
  const a = await api.call('POST', '/api/tts', { json: { lang: 'fr', text: 'Vent faible.', prev: 'Bonjour.' } });
  const b = await api.call('POST', '/api/tts', { json: { lang: 'fr', text: 'Vent faible.', prev: 'Bonjour.' } });
  const c = await api.call('POST', '/api/tts', { json: { lang: 'fr', text: 'Vent faible.', prev: 'Au revoir.' } });
  assert.equal(a.body.id, b.body.id, 'same context: served from cache');
  assert.notEqual(a.body.id, c.body.id);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.previous_text, 'Au revoir.');
});

test('Flash v2.5 (cheaper) gets the forced language instead', async () => {
  process.env.ELEVENLABS_MODEL = 'eleven_flash_v2_5';
  calls = [];
  await api.call('POST', '/api/tts', { json: { lang: 'fr', text: 'Pluie demain.' } });
  assert.equal(calls[0].body.model_id, 'eleven_flash_v2_5');
  assert.equal(calls[0].body.language_code, 'fr');
  delete process.env.ELEVENLABS_MODEL;
});

test('never more than 2 requests at once (free-plan limit)', async () => {
  peak = 0;
  await Promise.all(['Un.', 'Deux.', 'Trois.', 'Quatre.', 'Cinq.'].map((text) => api.call('POST', '/api/tts', { json: { lang: 'fr', text } })));
  assert.ok(peak <= 2, `peak concurrency ${peak}`);
});

test('quota exceeded (401) means "use the phone voice" (503)', async () => {
  status = 401;
  const r = await api.call('POST', '/api/tts', { json: { lang: 'fr', text: 'Plus de crédits.' } });
  assert.equal(r.status, 503);
  assert.equal(r.body.error, 'tts_budget');
  status = 200;
});

test('a whole message is read in one request, with when each sentence starts', async () => {
  calls = [];
  const sentences = ['Bonsoir.', 'Il fait vingt degrés.', 'Vent faible.'];
  const r = await api.call('POST', '/api/tts', { json: { lang: 'fr', sentences, next: 'Bonne soirée.' } });
  assert.equal(r.status, 200);
  assert.equal(calls.length, 1, 'one synthesis for the three sentences');
  assert.equal(calls[0].body.text, 'Bonsoir. Il fait vingt degrés. Vent faible.');
  // starts at characters 0, 9 and 31 → 0, 0.45 and 1.55 s with the fake timings
  assert.deepEqual(r.body.marks, [0, 0.45, 1.55]);
  const again = await api.call('POST', '/api/tts', { json: { lang: 'fr', sentences, next: 'Bonne soirée.' } });
  assert.deepEqual(again.body.marks, r.body.marks, 'marks come back from the cache too');
  assert.equal(calls.length, 1);
});

test('a message too long, or too many sentences, is refused', async () => {
  const many = Array.from({ length: 13 }, (_, i) => `Phrase ${i}.`);
  assert.equal((await api.call('POST', '/api/tts', { json: { lang: 'fr', sentences: many } })).status, 400);
  const big = Array.from({ length: 5 }, () => 'x'.repeat(390));
  assert.equal((await api.call('POST', '/api/tts', { json: { lang: 'fr', sentences: big } })).status, 400);
  assert.equal((await api.call('POST', '/api/tts', { json: { lang: 'fr', sentences: ['ok', ''] } })).status, 400);
});

test('the daily budget is large enough for a whole briefing, and still caps abuse', async () => {
  // a Today briefing is ~1 500 characters: it must not run out halfway (the old 300 did)
  for (let i = 0; i < 12; i += 1) {
    const r = await api.call('POST', '/api/tts', { json: { lang: 'fr', text: `Phrase ${i} du point du jour, avec la météo, le vent et le meilleur moment pour traiter les arbres.` } });
    assert.equal(r.status, 200, `sentence ${i}`);
  }
  let last;
  for (let i = 0; i < 40; i += 1) {
    last = await api.call('POST', '/api/tts', { json: { lang: 'fr', text: `Encore une longue phrase pour dépasser le plafond quotidien du service vocal, numéro ${i}.` } });
  }
  assert.equal(last.status, 503);
  assert.equal(last.body.error, 'tts_budget');
});

test('/api/tts/info says which voice and model are used, never the key', async () => {
  const r = await api.call('GET', '/api/tts/info');
  assert.equal(r.status, 200);
  assert.equal(r.body.provider, 'elevenlabs');
  assert.equal(r.body.model, 'eleven_multilingual_v2');
  assert.deepEqual(r.body.voices, { ar: 'arabicVoice123', fr: 'EXAVITQu4vr4xnSDxMaL' });
  assert.ok(!JSON.stringify(r.body).includes('eleven-key'));
});

test('a library voice refused on the free plan (402) falls back to the premade voice', async () => {
  // the fake server refuses the configured Arabic voice once, like ElevenLabs' free plan
  calls = [];
  refuseNext = 1;
  const r = await api.call('POST', '/api/tts', { json: { lang: 'ar', text: 'رياح خفيفة.' } });
  assert.equal(r.status, 200);
  assert.match(calls[0].url, /arabicVoice123/);
  assert.match(calls[calls.length - 1].url, /EXAVITQu4vr4xnSDxMaL/);
  const audio = await fetch(api.baseUrl + r.body.url);
  assert.equal(audio.status, 200, 'returned id must point at the audio actually cached');
  const info = await api.call('GET', '/api/tts/info');
  assert.equal(info.body.voices.ar, 'EXAVITQu4vr4xnSDxMaL');
  assert.equal(info.body.configuredVoices.ar, 'arabicVoice123');
  assert.match(info.body.note, /refused/);
});
