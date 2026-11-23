import dotenv from 'dotenv';

dotenv.config();

const { app } = await import('./app.js');

const PORT = process.env.PORT || 4000;

app.listen(PORT, '0.0.0.0', () => {
  console.log(`AgriSmart backend listening on http://0.0.0.0:${PORT}`);
});

// Live news: read the feeds every 30 minutes and send the daily digest when due
// (services/news.js, services/push.js). Render's free plan sleeps between requests,
// so GET /api/news also refreshes when stale and POST /api/news/poll can be called
// by an outside scheduler. NEWS_AUTO_REFRESH=0 turns the timer off.
if (process.env.NEWS_AUTO_REFRESH !== '0') {
  const { refreshNews } = await import('./services/news.js');
  const { maybeSendDigest } = await import('./services/push.js');
  const tick = () =>
    refreshNews()
      .then(() => maybeSendDigest())
      .catch((e) => console.error('news timer failed:', e.message));
  setTimeout(tick, 10_000).unref();
  setInterval(tick, 30 * 60 * 1000).unref();
}
