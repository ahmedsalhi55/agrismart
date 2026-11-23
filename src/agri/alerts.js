/**
 * Which of the Today screen's insights become a phone notification.
 *
 * The background check reads the same Open-Meteo forecast and the same engine rules
 * as Today, so a notification never says something the app itself doesn't. Only what
 * a farmer must act on ahead of time is pushed:
 *   - severity "act" or "urgent" (heat wave, frost at or below 0°, strong wind, late
 *     blight from the validated Hutton model) — research-basis risks are capped below
 *     "act" by the engine and so are never pushed;
 *   - any frost warning (≤ 3° at night): one cold night kills seedlings and blossom.
 * Within the next ALERT_LOOKAHEAD_DAYS days only — further out, forecasts change.
 *
 * Each alert is sent once. The ledger remembers what was sent ({ key: { severity,
 * until } }); the same alert comes again only if it gets more severe. Entries are
 * dropped once their day has passed.
 */
export const ALERT_LOOKAHEAD_DAYS = 3;

/** Late blight's date is the first risky day, which moves as the risk continues. */
const BLIGHT_QUIET_DAYS = 3;

function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function alertWorthy(insight) {
  return insight.severity >= 2 || insight.kind === 'frost';
}

/** Ledger key and how long the entry stays. */
function ledgerEntry(insight) {
  if (insight.kind === 'lateBlight') return { key: 'lateBlight', until: addDays(insight.date, BLIGHT_QUIET_DAYS) };
  return { key: insight.id, until: insight.date };
}

/**
 * @param insights  buildInsights() output
 * @param ledger    what was sent before (may be null)
 * @param today     'YYYY-MM-DD' in Tunisia (tunisNow().date)
 * @returns {{ send: object[], ledger: object }}
 */
export function pickAlerts(insights, ledger, today) {
  const next = {};
  for (const [k, v] of Object.entries(ledger || {})) {
    if (v && typeof v.until === 'string' && v.until >= today) next[k] = v;
  }
  const last = addDays(today, ALERT_LOOKAHEAD_DAYS - 1);
  const send = [];
  for (const ins of insights || []) {
    if (!alertWorthy(ins) || !ins.date || ins.date < today || ins.date > last) continue;
    const { key, until } = ledgerEntry(ins);
    const before = next[key];
    if (before && before.severity >= ins.severity) continue;
    next[key] = { severity: ins.severity, until };
    send.push(ins);
  }
  send.sort((a, b) => a.date.localeCompare(b.date) || b.severity - a.severity);
  return { send, ledger: next };
}
