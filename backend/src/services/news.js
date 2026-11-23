import { pool } from '../db.js';

/**
 * Live farming news (2026-11-19). No Tunisian ministry or institute publishes a feed,
 * so the server reads general Tunisian media feeds every 30 minutes and keeps the
 * farming headlines: title, source, date and link. The article itself stays on the
 * publisher's site (the app opens it there); nothing else is copied.
 *
 * Feeds were checked on 2026-11-19. TAP (state agency) times out from some networks;
 * each feed fails on its own and the others still count.
 */
export const FEEDS = [
  { id: 'mosaique', name: 'Mosaïque FM', url: 'https://www.mosaiquefm.net/ar/rss', lang: 'ar' },
  { id: 'babnet', name: 'Babnet', url: 'https://www.babnet.net/rss.php', lang: 'ar' },
  { id: 'tap_ar', name: 'TAP', url: 'https://www.tap.info.tn/ar/rss', lang: 'ar' },
  { id: 'africanmanager', name: 'African Manager', url: 'https://africanmanager.com/feed/', lang: 'fr' },
  { id: 'webdo', name: 'Webdo', url: 'https://www.webdo.tn/fr/feed/', lang: 'fr' },
  { id: 'allafrica', name: 'AllAfrica', url: 'https://fr.allafrica.com/tools/headlines/rdf/tunisia/headlines.rdf', lang: 'fr' },
  { id: 'lapresse', name: 'La Presse', url: 'https://www.lapresse.tn/feed/', lang: 'fr' },
  { id: 'tap_fr', name: 'TAP', url: 'https://www.tap.info.tn/fr/rss', lang: 'fr' },
];

const REFRESH_MS = 30 * 60 * 1000;
const KEEP_DAYS = 30;
const MAX_AGE_DAYS = 14; // older items in a feed are not news any more
const FEED_TIMEOUT_MS = 12000;
const MAX_ITEMS_PER_FEED = 100;

// ------------------------------------------------------------------ parsing

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', hellip: '…', ndash: '–', mdash: '—' };

function decode(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}

/** RSS 2.0, RSS 1.0 (RDF) and Atom: [{ title, url, published }] (published: Date|null). */
export function parseFeed(xml) {
  const text = String(xml || '');
  const blocks = text.match(/<item[\s>][\s\S]*?<\/item>/gi) || text.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  const out = [];
  for (const b of blocks.slice(0, MAX_ITEMS_PER_FEED)) {
    const title = decode(tag(b, 'title'));
    let url = decode(tag(b, 'link'));
    if (!url) {
      const href = b.match(/<link[^>]*href="([^"]+)"/i);
      url = href ? decode(href[1]) : '';
    }
    if (!url) url = decode(tag(b, 'guid'));
    const when = decode(tag(b, 'pubDate') || tag(b, 'dc:date') || tag(b, 'published') || tag(b, 'updated'));
    const t = Date.parse(when);
    if (!title || !/^https?:\/\/[^\s]+$/i.test(url)) continue;
    out.push({ title: title.slice(0, 400), url: url.slice(0, 600), published: Number.isFinite(t) ? new Date(t) : null });
  }
  return out;
}

// ------------------------------------------------------------------ the farming filter

/*
 * Whole words, not substrings: "الري" (irrigation) is inside "الرياضة" (sport) and
 * "orge" (barley) inside "Borges". Arabic words lose their attached prefixes first
 * (و ف, then ب ل ك, then ال), so "والفلاحين" is checked as "فلاحين".
 * STEMS match the start of a word; WORDS must match the whole word.
 */
const AR_STEMS = ['فلاح', 'زراع', 'مزارع', 'حبوب', 'قمح', 'شعير', 'تمور', 'قوارص', 'غلال', 'جفاف', 'سدود', 'بذور', 'اسمده', 'اعلاف', 'مواشي', 'جراد', 'محاصيل', 'محصول', 'زياتين', 'نخيل', 'بيطري'];
const AR_WORDS = ['زيتون', 'زيت', 'ري', 'خضر', 'سد', 'صابه', 'حصاد', 'امطار', 'قطيع', 'بطاطا', 'طماطم', 'فراوله', 'دلاع', 'لوز', 'عنب', 'ماشيه', 'دواجن'];
const FR_STEMS = ['agricol', 'agricult', 'agro', 'cereal', 'oleicol', 'olivi', 'phoenicicol', 'phenicicol', 'agrume', 'maraich', 'irrig', 'secheresse', 'barrage', 'recolte', 'moisson', 'semence', 'engrais', 'elevage', 'cheptel', 'fourrag', 'onagri', 'crda', 'ravageur', 'phytosanit', 'criquet', 'fellah', 'pluviometr', 'arboricult', 'viticult', 'dattier', 'palmeraie', 'oliveraie'];
const FR_WORDS = ['ble', 'bles', 'orge', 'olive', 'olives', 'datte', 'dattes', 'semis', 'tomate', 'tomates', 'veterinaire', 'betail'];

function normAr(w) {
  return w
    .replace(/[ً-ْٰـ]/g, '') // harakat, dagger alef, tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

function stripArPrefixes(w) {
  let s = w;
  if (s.length > 3 && /^[وف]/.test(s)) s = s.slice(1);
  if (s.length > 3 && s.startsWith('لل')) return s.slice(2);
  if (s.length > 3 && /^[بلك]/.test(s)) s = s.slice(1);
  if (s.length > 3 && s.startsWith('ال')) s = s.slice(2);
  return s;
}

const AR_STEMS_N = AR_STEMS.map(normAr);
const AR_WORDS_N = new Set(AR_WORDS.map(normAr));
const FR_WORDS_S = new Set(FR_WORDS);

function frWord(w) {
  return w.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').toLowerCase();
}

/** Is this headline about farming? */
export function isFarmingTitle(title, lang) {
  const words = String(title || '').match(/[\p{L}\p{M}]+/gu) || [];
  if (lang === 'ar') {
    return words.some((raw) => {
      const w = stripArPrefixes(normAr(raw));
      return AR_WORDS_N.has(w) || AR_STEMS_N.some((s) => w.startsWith(s));
    });
  }
  return words.some((raw) => {
    const w = frWord(raw);
    return FR_WORDS_S.has(w) || FR_STEMS.some((s) => w.startsWith(s));
  });
}

// ------------------------------------------------------------------ collecting

async function fetchFeed(feed, fetchImpl) {
  const res = await fetchImpl(feed.url, {
    headers: { 'user-agent': 'AgriSmart news reader (headlines only)', accept: 'application/rss+xml, application/xml, text/xml' },
    signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`feed ${feed.id}: HTTP ${res.status}`);
  return parseFeed(await res.text());
}

let lastRefresh = 0;
let inFlight = null;

/**
 * Read every feed, keep new farming headlines. Returns { added, feeds: {id: count|'error'} }.
 * One run at a time; a second caller gets the same promise.
 */
export function refreshNews({ fetchImpl = fetch, feeds = FEEDS, now = new Date() } = {}) {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const report = {};
    let added = 0;
    const oldest = now.getTime() - MAX_AGE_DAYS * 86400000;
    const results = await Promise.allSettled(feeds.map((f) => fetchFeed(f, fetchImpl)));
    for (let i = 0; i < feeds.length; i += 1) {
      const feed = feeds[i];
      const r = results[i];
      if (r.status !== 'fulfilled') {
        report[feed.id] = 'error';
        continue;
      }
      let kept = 0;
      for (const item of r.value) {
        if (!isFarmingTitle(item.title, feed.lang)) continue;
        // no date, or a date in the future: use the time we saw it
        const published = item.published && item.published.getTime() <= now.getTime() + 3600000 ? item.published : now;
        if (published.getTime() < oldest) continue;
        kept += 1;
        // Looked up first: "ON CONFLICT DO NOTHING RETURNING" can't tell new from old
        // in pg-mem (tests); the unique index still guards a race between two servers.
        const seen = await pool.query('SELECT 1 FROM news_items WHERE url = $1', [item.url]);
        if (seen.rows.length) continue;
        await pool.query(
          `INSERT INTO news_items (url, title, source, lang, published_at, fetched_at)
           VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (url) DO NOTHING`,
          [item.url, item.title, feed.name, feed.lang, published, now]
        );
        added += 1;
      }
      report[feed.id] = kept;
    }
    await pool.query('DELETE FROM news_items WHERE published_at < $1', [new Date(now.getTime() - KEEP_DAYS * 86400000)]);
    lastRefresh = now.getTime();
    return { added, feeds: report };
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/**
 * Refresh when the last run is older than 30 minutes (Render's free plan sleeps, so
 * the timer alone can't be trusted). Waits at most `waitMs`, then answers with what
 * is stored; the refresh finishes in the background.
 */
export async function ensureFresh({ waitMs = 4000 } = {}) {
  if (process.env.NEWS_AUTO_REFRESH === '0') return;
  if (Date.now() - lastRefresh < REFRESH_MS) return;
  const run = refreshNews().catch((e) => console.error('news refresh failed:', e.message));
  await Promise.race([run, new Promise((r) => setTimeout(r, waitMs))]);
}

/** For tests. */
export function resetNewsState() {
  lastRefresh = 0;
  inFlight = null;
}

// ------------------------------------------------------------------ reading

const iso = (d) => (d ? new Date(d).toISOString() : null);

export async function latestNews(lang, limit = 30) {
  const r = await pool.query(
    'SELECT id, url, title, source, published_at FROM news_items WHERE lang = $1 ORDER BY published_at DESC LIMIT $2',
    [lang, limit]
  );
  return r.rows.map((x) => ({ id: `n${x.id}`, title: x.title, url: x.url, source: x.source, publishedAt: iso(x.published_at) }));
}

export async function activeAnnouncements(lang, { days = 30, limit = 5 } = {}) {
  const r = await pool.query(
    `SELECT id, title_ar, title_fr, body_ar, body_fr, url, created_at FROM announcements
     WHERE deleted_at IS NULL AND created_at >= $1 ORDER BY created_at DESC LIMIT $2`,
    [new Date(Date.now() - days * 86400000), limit]
  );
  return r.rows.map((a) => announcementView(a, lang));
}

export function announcementView(a, lang) {
  return {
    id: `a${a.id}`,
    title: lang === 'ar' ? a.title_ar : a.title_fr,
    body: (lang === 'ar' ? a.body_ar : a.body_fr) || '',
    url: a.url || null,
    publishedAt: iso(a.created_at),
  };
}

export function lastNewsRefresh() {
  return lastRefresh ? new Date(lastRefresh).toISOString() : null;
}
