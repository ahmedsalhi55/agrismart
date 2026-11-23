import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { bootApp } from './helpers.js';

/** Fake Expo push service: records every batch, answers one ticket per message. */
const pushed = [];
let ticketFor = () => ({ status: 'ok', id: 'x' });
const expo = createServer((req, res) => {
  let s = '';
  req.on('data', (c) => (s += c));
  req.on('end', () => {
    const msgs = JSON.parse(s);
    pushed.push(...msgs);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ data: msgs.map((m) => ticketFor(m)) }));
  });
});

const ADMIN = 'test-admin-key-0123456789abcdef';
let ctx;
let news;
let push;

before(async () => {
  await new Promise((r) => expo.listen(0, '127.0.0.1', r));
  process.env.EXPO_PUSH_URL = `http://127.0.0.1:${expo.address().port}/push`;
  ctx = await bootApp();
  news = await import('../src/services/news.js');
  push = await import('../src/services/push.js');
});

after(() => {
  ctx.close();
  expo.close();
});

const admin = (method, url, json) =>
  fetch(ctx.baseUrl + url, {
    method,
    headers: { 'content-type': 'application/json', 'x-admin-key': ADMIN },
    body: json ? JSON.stringify(json) : undefined,
  }).then(async (r) => ({ status: r.status, body: await r.json() }));

const rss = (items) =>
  `<?xml version="1.0"?><rss><channel>${items
    .map((i) => `<item><title><![CDATA[${i.title}]]></title><link>${i.url}</link>${i.date ? `<pubDate>${i.date}</pubDate>` : ''}</item>`)
    .join('')}</channel></rss>`;

function fakeFeeds(map) {
  return async (url) => {
    const body = map[url];
    if (body instanceof Error) throw body;
    return { ok: true, status: 200, text: async () => body };
  };
}

// ------------------------------------------------------------------ parsing and filter

test('parseFeed reads RSS 2.0 (CDATA, entities) and Atom', () => {
  const r = news.parseFeed(rss([{ title: 'Huile d&#8217;olive &amp; dattes', url: 'https://a.tn/1', date: 'Wed, 18 Nov 2026 12:34:00 +0100' }]));
  assert.equal(r.length, 1);
  assert.equal(r[0].title, 'Huile d’olive & dattes');
  assert.equal(r[0].published.toISOString(), '2026-11-18T11:34:00.000Z');
  const atom = news.parseFeed('<feed><entry><title>Récolte record</title><link href="https://b.tn/2"/><updated>2026-11-18T10:00:00Z</updated></entry></feed>');
  assert.deepEqual(atom.map((x) => x.url), ['https://b.tn/2']);
  assert.equal(news.parseFeed('<rss><item><title>no link</title></item></rss>').length, 0, 'items without a link are dropped');
});

test('the farming filter matches whole words, Arabic prefixes stripped', () => {
  const yes = [
    ['ar', 'المجلس المحلي يبحث عن أسواق للمنتجات الفلاحية'],
    ['ar', 'صادرات زيت الزيتون ترتفع'],
    ['ar', 'وزير الفلاحة يلتقي الفلاحين'],
    ['ar', 'تلقيح كامل قطيع الأبقار'],
    ['fr', 'Le blé dur à la hausse'],
    ['fr', "Huile d'olive : exportations record"],
    ['fr', 'Six barrages stratégiques prévus'],
    ['fr', 'La CRDA de Sfax alerte sur les ravageurs'],
  ];
  const no = [
    ['ar', 'وزير الشباب والرياضة: قطاعنا منخرط'],
    ['ar', 'انطلاق ملتقى بجامعة الزيتونة'],
    ['fr', 'Beit El Hikma : une rencontre autour de Jorge Luis Borges'],
    ['fr', 'Le Club Africain bat l’Espérance'],
  ];
  for (const [l, t] of yes) assert.equal(news.isFarmingTitle(t, l), true, t);
  for (const [l, t] of no) assert.equal(news.isFarmingTitle(t, l), false, t);
});

// ------------------------------------------------------------------ collecting

test('refreshNews keeps farming headlines once, skips old ones, survives a broken feed', async () => {
  news.resetNewsState();
  const now = new Date('2026-11-19T09:00:00Z');
  const feeds = [
    { id: 'a', name: 'Source A', url: 'https://a.test/rss', lang: 'fr' },
    { id: 'b', name: 'Source B', url: 'https://b.test/rss', lang: 'ar' },
    { id: 'c', name: 'Source C', url: 'https://c.test/rss', lang: 'fr' },
  ];
  const fetchImpl = fakeFeeds({
    'https://a.test/rss': rss([
      { title: 'Moisson : 20 millions de quintaux de céréales', url: 'https://a.test/1', date: 'Thu, 19 Nov 2026 07:00:00 GMT' },
      { title: 'Match nul au stade de Radès', url: 'https://a.test/2', date: 'Thu, 19 Nov 2026 07:10:00 GMT' },
      { title: 'Irrigation : vieille nouvelle', url: 'https://a.test/3', date: 'Thu, 01 Oct 2026 07:00:00 GMT' },
    ]),
    'https://b.test/rss': rss([{ title: 'انطلاق موسم جني الزيتون في صفاقس', url: 'https://b.test/1' }]),
    'https://c.test/rss': new Error('timeout'),
  });
  const r1 = await news.refreshNews({ fetchImpl, feeds, now });
  assert.deepEqual(r1, { added: 2, feeds: { a: 1, b: 1, c: 'error' } });
  const r2 = await news.refreshNews({ fetchImpl, feeds, now });
  assert.equal(r2.added, 0, 'the same article is stored once');

  const fr = await news.latestNews('fr');
  assert.deepEqual(fr.map((x) => [x.title, x.source]), [['Moisson : 20 millions de quintaux de céréales', 'Source A']]);
  const [ar] = await news.latestNews('ar');
  assert.equal(ar.publishedAt, now.toISOString(), 'an undated item gets the time it was seen');
});

// ------------------------------------------------------------------ the public list

test('GET /api/news returns the language’s headlines and announcements', async () => {
  const r = await ctx.call('GET', '/api/news?lang=fr');
  assert.equal(r.status, 200);
  assert.equal(r.body.items.length, 1);
  assert.equal(r.body.items[0].url, 'https://a.test/1');
  assert.deepEqual(r.body.announcements, []);
  const ar = await ctx.call('GET', '/api/news?lang=ar');
  assert.equal(ar.body.items[0].title, 'انطلاق موسم جني الزيتون في صفاقس');
});

// ------------------------------------------------------------------ phones

test('phones register with a valid Expo token only, and can leave', async () => {
  assert.equal((await ctx.call('POST', '/api/push/devices', { json: { token: 'nope', language: 'ar' } })).status, 400);
  assert.equal((await ctx.call('POST', '/api/push/devices', { json: { token: 'ExponentPushToken[abcdefghij12]', language: 'en' } })).status, 400);
  for (const [token, language] of [
    ['ExponentPushToken[arPhone000001]', 'ar'],
    ['ExponentPushToken[frPhone000001]', 'fr'],
    ['ExponentPushToken[gonePhone0001]', 'ar'],
    ['ExponentPushToken[leaving000001]', 'fr'],
  ]) {
    const r = await ctx.call('POST', '/api/push/devices', { json: { token, language, platform: 'android' } });
    assert.equal(r.status, 200);
  }
  // registering again only updates it
  await ctx.call('POST', '/api/push/devices', { json: { token: 'ExponentPushToken[leaving000001]', language: 'ar', platform: 'android' } });
  assert.equal((await ctx.call('POST', '/api/push/devices/remove', { json: { token: 'ExponentPushToken[leaving000001]' } })).status, 200);
  const rows = (await ctx.pool.query('SELECT token FROM push_devices ORDER BY token')).rows.map((x) => x.token);
  assert.deepEqual(rows, ['ExponentPushToken[arPhone000001]', 'ExponentPushToken[frPhone000001]', 'ExponentPushToken[gonePhone0001]']);
});

// ------------------------------------------------------------------ announcements

test('announcement endpoints are off without a server key, and refuse a wrong key', async () => {
  delete process.env.NEWS_ADMIN_KEY;
  assert.equal((await admin('POST', '/api/news/announcements', { title: { ar: 'x', fr: 'y' } })).status, 503);
  process.env.NEWS_ADMIN_KEY = ADMIN;
  const wrong = await fetch(ctx.baseUrl + '/api/news/announcements', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-admin-key': 'guess' },
    body: '{}',
  });
  assert.equal(wrong.status, 401);
});

test('an announcement needs both languages, is pushed in each phone’s language, and drops dead tokens', async () => {
  process.env.NEWS_ADMIN_KEY = ADMIN;
  assert.equal((await admin('POST', '/api/news/announcements', { title: { ar: 'فقط بالعربية' } })).status, 400);
  assert.equal((await admin('POST', '/api/news/announcements', { title: { ar: 'a', fr: 'b' }, url: 'http://insecure.tn' })).status, 400);

  pushed.length = 0;
  ticketFor = (m) => (m.to.includes('gonePhone') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: 'x' });
  const r = await admin('POST', '/api/news/announcements', {
    title: { ar: 'حملة مداواة الزيتون', fr: 'Campagne de traitement des oliviers' },
    body: { ar: 'تبدأ الاثنين في صفاقس.', fr: 'Elle commence lundi à Sfax.' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.pushed, 2);
  const byTo = Object.fromEntries(pushed.map((m) => [m.to, m]));
  assert.equal(byTo['ExponentPushToken[arPhone000001]'].title, 'حملة مداواة الزيتون');
  assert.equal(byTo['ExponentPushToken[frPhone000001]'].body, 'Elle commence lundi à Sfax.');
  assert.equal(byTo['ExponentPushToken[frPhone000001]'].channelId, 'news');
  assert.deepEqual(byTo['ExponentPushToken[frPhone000001]'].data, { type: 'news', id: r.body.announcement.fr.id });
  const left = (await ctx.pool.query('SELECT token FROM push_devices')).rows.map((x) => x.token);
  assert.ok(!left.includes('ExponentPushToken[gonePhone0001]'), 'Expo said the app is gone: token removed');

  const list = await ctx.call('GET', '/api/news?lang=ar');
  assert.equal(list.body.announcements[0].title, 'حملة مداواة الزيتون');
  assert.equal(list.body.announcements[0].body, 'تبدأ الاثنين في صفاقس.');

  const del = await admin('DELETE', `/api/news/announcements/${r.body.announcement.ar.id}`);
  assert.equal(del.status, 200);
  assert.deepEqual((await ctx.call('GET', '/api/news?lang=ar')).body.announcements, []);
});

test('an announcement can be published without a push', async () => {
  pushed.length = 0;
  const r = await admin('POST', '/api/news/announcements', { title: { ar: 'ب', fr: 'b' }, push: false });
  assert.equal(r.status, 201);
  assert.equal(r.body.pushed, 0);
  assert.equal(pushed.length, 0);
});

// ------------------------------------------------------------------ daily digest

test('the daily digest waits for 18:00 Tunis time, sends once a day, per language', async () => {
  ticketFor = () => ({ status: 'ok', id: 'x' });
  pushed.length = 0;
  // 16:30 UTC = 17:30 in Tunis
  assert.deepEqual(await push.maybeSendDigest({ now: new Date('2026-11-19T16:30:00Z') }), { sent: false, reason: 'too_early' });
  const r = await push.maybeSendDigest({ now: new Date('2026-11-19T17:05:00Z') });
  assert.deepEqual(r, { sent: true, devices: 2 });
  const fr = pushed.find((m) => m.to === 'ExponentPushToken[frPhone000001]');
  assert.equal(fr.title, 'Une nouvelle agricole aujourd’hui');
  assert.equal(fr.body, 'Moisson : 20 millions de quintaux de céréales');
  const ar = pushed.find((m) => m.to === 'ExponentPushToken[arPhone000001]');
  assert.equal(ar.title, 'خبر فلاحي اليوم');
  assert.deepEqual(await push.maybeSendDigest({ now: new Date('2026-11-19T20:00:00Z') }), { sent: false, reason: 'already_sent' });
});
