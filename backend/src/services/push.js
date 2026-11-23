import { pool } from '../db.js';

/**
 * Server push (2026-11-19) through Expo's push service: the app sends its Expo push
 * token (POST /api/push/devices); the server sends to it when the AgriSmart team
 * publishes an announcement, and once a day with the day's farming news.
 *
 * Stored per phone: the token, its language, its platform. No user id, no location.
 * Tokens Expo reports as no longer registered (app removed) are deleted.
 *
 * EXPO_PUSH_URL overrides the endpoint (tests point it at a local fake);
 * EXPO_ACCESS_TOKEN is only needed if "enhanced push security" is on in the Expo project.
 */
const DEFAULT_URL = 'https://exp.host/--/api/v2/push/send';
const CHUNK = 100; // Expo's limit per request
export const NEWS_CHANNEL_ID = 'news'; // created by the app on Android (src/services/push.js)

export const TOKEN_RE = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$/;

export async function saveDevice({ token, language, platform }) {
  await pool.query(
    `INSERT INTO push_devices (token, language, platform, created_at, last_seen) VALUES ($1, $2, $3, NOW(), NOW())
     ON CONFLICT (token) DO UPDATE SET language = EXCLUDED.language, platform = EXCLUDED.platform, last_seen = NOW()`,
    [token, language, platform]
  );
}

export async function removeDevice(token) {
  await pool.query('DELETE FROM push_devices WHERE token = $1', [token]);
}

export async function devicesByLanguage() {
  const r = await pool.query('SELECT token, language FROM push_devices');
  const out = { ar: [], fr: [] };
  for (const d of r.rows) (out[d.language === 'fr' ? 'fr' : 'ar']).push(d.token);
  return out;
}

/**
 * Send one message to many tokens. Returns { sent, failed, removed }.
 * Never throws for a delivery problem: a push is a bonus, the app shows news anyway.
 */
export async function sendPush(tokens, { title, body, data = {} }, { fetchImpl = fetch } = {}) {
  const url = process.env.EXPO_PUSH_URL || DEFAULT_URL;
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (process.env.EXPO_ACCESS_TOKEN) headers.authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  let sent = 0;
  let failed = 0;
  const gone = [];
  for (let i = 0; i < tokens.length; i += CHUNK) {
    const chunk = tokens.slice(i, i + CHUNK);
    const messages = chunk.map((to) => ({ to, title, body, data, sound: 'default', channelId: NEWS_CHANNEL_ID, priority: 'default' }));
    try {
      const res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(messages), signal: AbortSignal.timeout(15000) });
      const json = await res.json().catch(() => ({}));
      const tickets = Array.isArray(json?.data) ? json.data : [];
      if (!res.ok || tickets.length !== chunk.length) {
        failed += chunk.length;
        continue;
      }
      tickets.forEach((tk, k) => {
        if (tk?.status === 'ok') sent += 1;
        else {
          failed += 1;
          if (tk?.details?.error === 'DeviceNotRegistered') gone.push(chunk[k]);
        }
      });
    } catch (e) {
      console.error('push send failed:', e.message);
      failed += chunk.length;
    }
  }
  for (const t of gone) await removeDevice(t).catch(() => {});
  return { sent, failed, removed: gone.length };
}

/** One announcement to every phone, each in its own language. */
export async function pushAnnouncement(a, opts) {
  const byLang = await devicesByLanguage();
  let total = 0;
  for (const lang of ['ar', 'fr']) {
    if (!byLang[lang].length) continue;
    const title = lang === 'ar' ? a.title_ar : a.title_fr;
    const body = (lang === 'ar' ? a.body_ar : a.body_fr) || COPY[lang].announceBody;
    const r = await sendPush(byLang[lang], { title, body: clip(body, 180), data: { type: 'news', id: `a${a.id}` } }, opts);
    total += r.sent;
  }
  return total;
}

const COPY = {
  ar: {
    announceBody: 'افتح AgriSmart باش تقرا الإعلان.',
    digestOne: 'خبر فلاحي اليوم',
    digestMany: '{n} أخبار فلاحية اليوم',
  },
  fr: {
    announceBody: 'Ouvrez AgriSmart pour lire l’annonce.',
    digestOne: 'Une nouvelle agricole aujourd’hui',
    digestMany: '{n} nouvelles agricoles aujourd’hui',
  },
};

function clip(s, n) {
  const t = String(s || '').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
}

// ------------------------------------------------------------------ daily digest

/** Tunisia is UTC+1 all year (no daylight saving since 2009). */
export function tunisDay(d) {
  const t = new Date(d.getTime() + 3600000);
  return { date: t.toISOString().slice(0, 10), hour: t.getUTCHours() };
}

export const DIGEST_HOUR = 18;

/**
 * At most one news push a day, from 18:00 Tunis time, in each phone's language:
 * "{n} farming news today" + the latest headline. Nothing new → no push.
 * The day is claimed before sending, so two servers or two timers can't both send.
 */
export async function maybeSendDigest({ now = new Date(), fetchImpl } = {}) {
  const { date, hour } = tunisDay(now);
  if (hour < DIGEST_HOUR) return { sent: false, reason: 'too_early' };
  const prev = await pool.query("SELECT value FROM news_state WHERE key = 'digest_date'");
  if (prev.rows[0]?.value === date) return { sent: false, reason: 'already_sent' };
  await pool.query(
    `INSERT INTO news_state (key, value, updated_at) VALUES ('digest_date', $1, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [date]
  );
  const since = new Date(now.getTime() - 24 * 3600000);
  const byLang = await devicesByLanguage();
  let total = 0;
  for (const lang of ['ar', 'fr']) {
    if (!byLang[lang].length) continue;
    const r = await pool.query(
      'SELECT title FROM news_items WHERE lang = $1 AND published_at >= $2 ORDER BY published_at DESC LIMIT 50',
      [lang, since]
    );
    const n = r.rows.length;
    if (!n) continue;
    const title = n === 1 ? COPY[lang].digestOne : COPY[lang].digestMany.replace('{n}', String(n));
    const res = await sendPush(byLang[lang], { title, body: clip(r.rows[0].title, 180), data: { type: 'news' } }, { fetchImpl });
    total += res.sent;
  }
  return { sent: true, devices: total };
}
