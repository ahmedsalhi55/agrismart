import { Router } from 'express';
import { MAX_TTS_CHARS, MAX_TTS_SENTENCES, MAX_TTS_TOTAL, TTS_LANGS, TtsError, cachedAudio, speech, ttsInfo } from '../services/tts.js';

/**
 * Read-aloud audio for the app. Works signed out (farmers use the app without an
 * account); abuse is bounded by the rate limiter, the per-sentence length cap and the
 * daily character budget in services/tts.js.
 *
 *   POST /api/tts            { lang: 'ar'|'fr', text | sentences[], prev?, next? }
 *                            →  { id, url, marks }
 *                            sentences: one message read in one go (no join between its
 *                            sentences); marks: when each sentence starts (s);
 *                            prev/next: the text around it, for smooth joins
 *   GET  /api/tts/:id.mp3    audio/mpeg, immutable (same id = same words, same voice)
 *   GET  /api/tts/info       which provider, model and voices the server uses (no keys)
 *
 * The text goes in the POST body, never in a URL, so farmers' own words (task titles)
 * don't land in access logs. Errors are codes only: 400 bad input, 503 unavailable
 * (not configured / quota) — the app then uses the phone's voice — 502 upstream fault.
 */
const router = Router();

router.post('/', async (req, res) => {
  const lang = req.body?.lang;
  const clean = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');
  const raw = Array.isArray(req.body?.sentences) ? req.body.sentences : [req.body?.text];
  const sentences = raw.map(clean);
  const valid =
    TTS_LANGS.includes(lang) &&
    sentences.length >= 1 &&
    sentences.length <= MAX_TTS_SENTENCES &&
    sentences.every((s) => s && s.length <= MAX_TTS_CHARS) &&
    sentences.join(' ').length <= MAX_TTS_TOTAL;
  if (!valid) return res.status(400).json({ error: 'invalid_tts_request' });
  try {
    const { id, marks } = await speech(lang, sentences, { prev: req.body?.prev, next: req.body?.next });
    return res.json({ id, url: `/api/tts/${id}.mp3`, marks });
  } catch (err) {
    if (err instanceof TtsError) return res.status(err.status).json({ error: err.code });
    console.error('tts failed:', err?.name || 'error');
    return res.status(502).json({ error: 'tts_failed' });
  }
});

router.get('/info', (req, res) => res.json(ttsInfo()));

router.get('/:id([0-9a-f]{32}).mp3', (req, res) => {
  const audio = cachedAudio(req.params.id);
  if (!audio) return res.status(404).json({ error: 'not_found' });
  res.set({
    'Content-Type': 'audio/mpeg',
    'Content-Length': String(audio.length),
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  return res.send(audio);
});

export default router;
