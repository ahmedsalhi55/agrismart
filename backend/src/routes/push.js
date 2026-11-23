import express from 'express';
import { TOKEN_RE, removeDevice, saveDevice } from '../services/push.js';

const router = express.Router();

/**
 * POST /api/push/devices { token, language: 'ar'|'fr', platform: 'android'|'ios' }
 * A phone that allows news notifications. Idempotent; refreshes the language.
 */
router.post('/devices', async (req, res) => {
  const { token, language, platform } = req.body || {};
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return res.status(400).json({ error: 'bad_token' });
  if (language !== 'ar' && language !== 'fr') return res.status(400).json({ error: 'bad_language' });
  const p = platform === 'ios' ? 'ios' : 'android';
  try {
    await saveDevice({ token, language, platform: p });
    res.json({ ok: true });
  } catch (e) {
    console.error('push register failed:', e.message);
    res.status(503).json({ error: 'push_unavailable' });
  }
});

/** POST /api/push/devices/remove { token } — the farmer turned news notifications off. */
router.post('/devices/remove', async (req, res) => {
  const { token } = req.body || {};
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return res.status(400).json({ error: 'bad_token' });
  try {
    await removeDevice(token);
    res.json({ ok: true });
  } catch (e) {
    console.error('push remove failed:', e.message);
    res.status(503).json({ error: 'push_unavailable' });
  }
});

export default router;
