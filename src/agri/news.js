/**
 * Pure helpers for the news (no React, no network) — tested in test/news.test.js.
 */

/**
 * How old an article is, as an i18n key + params:
 * now · {n} min · {n} h · yesterday · 2 days · {n} days. Arabic needs the dual
 * ("قبل يومين") and the plural of 3–10 ("أيام") apart from 11+ ("يوما").
 */
export function newsAge(iso, nowMs = Date.now()) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return null;
  const min = Math.max(0, Math.round((nowMs - t) / 60000));
  if (min < 2) return { key: 'news.ageNow', params: {} };
  if (min < 60) return { key: 'news.ageMin', params: { n: min } };
  const h = Math.floor(min / 60);
  if (h < 24) return { key: 'news.ageHours', params: { n: h } };
  const d = Math.floor(h / 24);
  if (d === 1) return { key: 'news.ageYesterday', params: {} };
  if (d === 2) return { key: 'news.ageTwoDays', params: {} };
  if (d <= 10) return { key: 'news.ageDays', params: { n: d } };
  return { key: 'news.ageDaysMany', params: { n: d } };
}

/** The announcement the spoken briefing reads: the newest one from the last 3 days. */
export function briefingAnnouncement(announcements, nowMs = Date.now()) {
  const fresh = (announcements || []).filter((a) => {
    const t = Date.parse(a?.publishedAt || '');
    return a?.title && Number.isFinite(t) && nowMs - t <= 3 * 86400000;
  });
  fresh.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return fresh[0] || null;
}

/** Only links the app may open: http(s) URLs. */
export function openableUrl(url) {
  return typeof url === 'string' && /^https?:\/\/[^\s]+$/i.test(url) ? url : null;
}
