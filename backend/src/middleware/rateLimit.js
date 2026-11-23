import rateLimit from 'express-rate-limit';

/** Positive integer from env, else the default. Lets tests raise ceilings; production uses defaults. */
function envInt(name, fallback) {
  const n = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: envInt('AUTH_RATE_LIMIT_MAX', 10),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: envInt('AI_RATE_LIMIT_MAX', 25),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
});

/** Read-aloud: a Today briefing is ~20 sentences, each a POST and a GET. */
export const ttsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: envInt('TTS_RATE_LIMIT_MAX', 160),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
});

/** Satellite reports and pictures: each new report reads dozens of dates upstream. */
export const satelliteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: envInt('SATELLITE_RATE_LIMIT_MAX', 30),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
});

/** News list, phone registration and the team's announcement endpoints. */
export const newsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: envInt('NEWS_RATE_LIMIT_MAX', 60),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
});

/**
 * Photo analysis without an account (2026-11-17). Many farmers have no e-mail, so the
 * diagnosis is open to guests; this cap keeps the free ML host from being swamped. It
 * counts guest analyses per IP per hour — generous, because mobile operators put many
 * phones behind one address. Signed-in farmers are not counted here (aiLimiter still
 * applies to everyone). Over the cap: 429 { error: 'guest_limit' } — the app suggests
 * trying later or creating an account.
 */
export const guestAnalysisLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: envInt('GUEST_AI_RATE_LIMIT_MAX', 40),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  skip: (req) => Boolean(req.user),
  handler: (req, res) => res.status(429).json({ error: 'guest_limit' }),
});
