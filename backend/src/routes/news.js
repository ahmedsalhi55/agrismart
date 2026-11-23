import express from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { pool } from '../db.js';
import { activeAnnouncements, announcementView, ensureFresh, lastNewsRefresh, latestNews, refreshNews } from '../services/news.js';
import { maybeSendDigest, pushAnnouncement } from '../services/push.js';

const router = express.Router();

const lang = (v) => (v === 'fr' ? 'fr' : 'ar');

/**
 * GET /api/news?lang=ar|fr&limit=30 — public, no account.
 * { announcements: [{id, title, body, url, publishedAt}], items: [{id, title, url, source, publishedAt}], updatedAt }
 * Refreshes the feeds first when the last run is older than 30 minutes.
 */
router.get('/', async (req, res) => {
  const l = lang(req.query.lang);
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 30, 1), 60);
  try {
    await ensureFresh();
    const [announcements, items] = await Promise.all([activeAnnouncements(l), latestNews(l, limit)]);
    res.json({ announcements, items, updatedAt: lastNewsRefresh() });
  } catch (e) {
    console.error('news list failed:', e.message);
    res.status(503).json({ error: 'news_unavailable' });
  }
});

// ------------------------------------------------------------------ team only

/**
 * NEWS_ADMIN_KEY (server env, ≥ 24 characters) in the x-admin-key header. Without
 * the env the endpoints are off (503), so a forgotten key can't be guessed empty.
 */
function requireAdmin(req, res, next) {
  const key = process.env.NEWS_ADMIN_KEY || '';
  if (key.length < 24) return res.status(503).json({ error: 'admin_disabled' });
  const given = String(req.get('x-admin-key') || '');
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(key).digest();
  if (!timingSafeEqual(a, b)) return res.status(401).json({ error: 'unauthorized' });
  next();
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * POST /api/news/announcements  { title: {ar, fr}, body?: {ar, fr}, url?, push?: true }
 * Both titles are required: a farmer must be able to read it in their language.
 */
router.post('/announcements', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const titleAr = str(b.title?.ar, 200);
  const titleFr = str(b.title?.fr, 200);
  if (!titleAr || !titleFr) return res.status(400).json({ error: 'title_ar_and_fr_required' });
  const url = str(b.url, 600);
  if (url && !/^https:\/\/[^\s]+$/i.test(url)) return res.status(400).json({ error: 'url_must_be_https' });
  try {
    const r = await pool.query(
      `INSERT INTO announcements (title_ar, title_fr, body_ar, body_fr, url, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW()) RETURNING *`,
      [titleAr, titleFr, str(b.body?.ar, 2000) || null, str(b.body?.fr, 2000) || null, url || null]
    );
    const row = r.rows[0];
    let pushed = 0;
    if (b.push !== false) {
      pushed = await pushAnnouncement(row);
      await pool.query('UPDATE announcements SET pushed_count = $1 WHERE id = $2', [pushed, row.id]);
    }
    res.status(201).json({ announcement: { ar: announcementView(row, 'ar'), fr: announcementView(row, 'fr') }, pushed });
  } catch (e) {
    console.error('announcement failed:', e.message);
    res.status(503).json({ error: 'news_unavailable' });
  }
});

/** DELETE /api/news/announcements/:id — hides it (kept for the record). */
router.delete('/announcements/:id', requireAdmin, async (req, res) => {
  const id = Number.parseInt(String(req.params.id).replace(/^a/, ''), 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'bad_id' });
  const r = await pool.query('UPDATE announcements SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL RETURNING id', [id]);
  if (!r.rows.length) return res.status(404).json({ error: 'not_found' });
  res.json({ ok: true });
});

/**
 * POST /api/news/poll — refresh the feeds and send the daily digest if it is due.
 * For an outside scheduler (e.g. a free cron service every 30 min): Render's free
 * plan sleeps, and a sleeping server can't send the 18:00 digest by itself.
 */
router.post('/poll', requireAdmin, async (_req, res) => {
  try {
    const refresh = await refreshNews();
    const digest = await maybeSendDigest();
    res.json({ refresh, digest });
  } catch (e) {
    console.error('news poll failed:', e.message);
    res.status(503).json({ error: 'news_unavailable' });
  }
});

export default router;
