import { test } from 'node:test';
import assert from 'node:assert/strict';
import { briefingAnnouncement, newsAge, openableUrl } from '../src/agri/news.js';
import { agriStrings } from '../src/i18n/agri.js';

// strings.js imports './agri' without an extension (fine for Metro, not for node):
// fill placeholders here the same way tf() does.
const tf = (lang, key, params) => (agriStrings[lang][key] || key).replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));

const NOW = Date.parse('2026-11-19T12:00:00Z');
const ago = (min) => new Date(NOW - min * 60000).toISOString();

test('newsAge: minutes, hours, yesterday, the Arabic dual, plural and 11+', () => {
  assert.equal(newsAge(ago(1), NOW).key, 'news.ageNow');
  assert.deepEqual(newsAge(ago(35), NOW), { key: 'news.ageMin', params: { n: 35 } });
  assert.deepEqual(newsAge(ago(5 * 60 + 10), NOW), { key: 'news.ageHours', params: { n: 5 } });
  assert.equal(newsAge(ago(30 * 60), NOW).key, 'news.ageYesterday');
  assert.equal(newsAge(ago(50 * 60), NOW).key, 'news.ageTwoDays');
  assert.deepEqual(newsAge(ago(5 * 1440), NOW), { key: 'news.ageDays', params: { n: 5 } });
  assert.deepEqual(newsAge(ago(12 * 1440), NOW), { key: 'news.ageDaysMany', params: { n: 12 } });
  assert.equal(newsAge('not a date', NOW), null);
  assert.equal(newsAge(new Date(NOW + 600000).toISOString(), NOW).key, 'news.ageNow', 'a clock slightly ahead is "now"');
});

test('every age reads in both languages', () => {
  for (const min of [1, 35, 300, 1800, 3000, 7200, 17280]) {
    const a = newsAge(ago(min), NOW);
    for (const lang of ['ar', 'fr']) {
      const s = tf(lang, a.key, a.params);
      assert.ok(s && !s.includes('{') && s !== a.key, `${lang} ${a.key}: ${s}`);
    }
  }
  assert.equal(tf('ar', 'news.ageTwoDays', {}), 'قبل يومين');
});

test('briefingAnnouncement: newest from the last 3 days, else none', () => {
  const list = [
    { id: 'a1', title: 'old', publishedAt: ago(5 * 1440) },
    { id: 'a2', title: 'recent', publishedAt: ago(2 * 1440) },
    { id: 'a3', title: 'newest', publishedAt: ago(60) },
    { id: 'a4', title: '', publishedAt: ago(10) },
  ];
  assert.equal(briefingAnnouncement(list, NOW).id, 'a3');
  assert.equal(briefingAnnouncement([list[0]], NOW), null);
  assert.equal(briefingAnnouncement(undefined, NOW), null);
});

test('only http(s) links are opened', () => {
  assert.equal(openableUrl('https://www.babnet.net/x'), 'https://www.babnet.net/x');
  assert.equal(openableUrl('javascript:alert(1)'), null);
  assert.equal(openableUrl('intent://x'), null);
  assert.equal(openableUrl(null), null);
});
