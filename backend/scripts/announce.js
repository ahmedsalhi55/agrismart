/**
 * Publish an AgriSmart announcement (shown pinned in the app, pushed to phones).
 *
 *   NEWS_ADMIN_KEY=… node scripts/announce.js \
 *     --title-ar "حملة مداواة الزيتون" --title-fr "Campagne de traitement des oliviers" \
 *     [--body-ar "…"] [--body-fr "…"] [--url https://…] [--no-push] [--api https://…]
 *
 *   NEWS_ADMIN_KEY=… node scripts/announce.js --delete a12
 *
 * --api defaults to API_URL, else http://localhost:4000. Both titles are required:
 * every farmer reads it in the language the app shows.
 */
import dotenv from 'dotenv';

dotenv.config();

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (k === 'no-push') out.noPush = true;
    else out[k] = argv[++i];
  }
  return out;
}

const o = args(process.argv.slice(2));
const api = (o.api || process.env.API_URL || 'http://localhost:4000').replace(/\/$/, '');
const key = process.env.NEWS_ADMIN_KEY;
if (!key) {
  console.error('Set NEWS_ADMIN_KEY (the same value as on the server).');
  process.exit(1);
}

const headers = { 'content-type': 'application/json', 'x-admin-key': key };
let res;
if (o.delete) {
  res = await fetch(`${api}/api/news/announcements/${encodeURIComponent(o.delete)}`, { method: 'DELETE', headers });
} else {
  if (!o['title-ar'] || !o['title-fr']) {
    console.error('Both --title-ar and --title-fr are required.');
    process.exit(1);
  }
  res = await fetch(`${api}/api/news/announcements`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: { ar: o['title-ar'], fr: o['title-fr'] },
      body: { ar: o['body-ar'] || '', fr: o['body-fr'] || '' },
      url: o.url || undefined,
      push: !o.noPush,
    }),
  });
}
const body = await res.json().catch(() => ({}));
console.log(res.status, JSON.stringify(body, null, 2));
process.exit(res.ok ? 0 : 1);
