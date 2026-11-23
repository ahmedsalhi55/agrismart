import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_LOOKAHEAD_DAYS, alertWorthy, pickAlerts } from '../src/agri/alerts.js';
import { buildInsights } from '../src/agri/engine.js';

const TODAY = '2026-11-17';
const ins = (kind, date, severity, extra = {}) => ({ id: `${kind}-${date}`, kind, date, severity, crops: [], basis: 'guidance', params: {}, ...extra });

describe('background weather alerts', () => {
  test('only what needs action ahead of time is pushed', () => {
    assert.equal(alertWorthy(ins('heat', TODAY, 2)), true);
    assert.equal(alertWorthy(ins('wind', TODAY, 3)), true);
    assert.equal(alertWorthy(ins('frost', TODAY, 1)), true, 'a frost watch (≤ 3°) is pushed');
    assert.equal(alertWorthy(ins('peacock', TODAY, 1, { basis: 'research' })), false);
    assert.equal(alertWorthy(ins('spray', TODAY, 0)), false);
    assert.equal(alertWorthy(ins('irrigation', TODAY, 0)), false);
    assert.equal(alertWorthy(ins('rain', TODAY, 0)), false);
  });

  test(`within ${ALERT_LOOKAHEAD_DAYS} days only, never for past days`, () => {
    const { send } = pickAlerts(
      [ins('heat', '2026-11-16', 2), ins('heat', TODAY, 2), ins('frost', '2026-11-19', 1), ins('wind', '2026-11-20', 3)],
      null,
      TODAY
    );
    assert.deepEqual(send.map((a) => a.id), ['heat-2026-11-17', 'frost-2026-11-19']);
  });

  test('each alert is sent once, again only if it gets worse', () => {
    const first = pickAlerts([ins('frost', '2026-11-18', 1)], null, TODAY);
    assert.equal(first.send.length, 1);
    const again = pickAlerts([ins('frost', '2026-11-18', 1)], first.ledger, TODAY);
    assert.equal(again.send.length, 0, 'no repeat every 30 minutes');
    const worse = pickAlerts([ins('frost', '2026-11-18', 2)], again.ledger, TODAY);
    assert.equal(worse.send.length, 1, 'frost watch → frost below 0° is news');
    const milder = pickAlerts([ins('frost', '2026-11-18', 1)], worse.ledger, TODAY);
    assert.equal(milder.send.length, 0);
  });

  test('a continuing late-blight risk does not re-alert as its first day moves', () => {
    const blight = (date) => ins('lateBlight', date, 2, { id: `blight-${date}`, basis: 'model' });
    const d1 = pickAlerts([blight('2026-11-17')], null, '2026-11-17');
    assert.equal(d1.send.length, 1);
    const d2 = pickAlerts([blight('2026-11-18')], d1.ledger, '2026-11-18');
    assert.equal(d2.send.length, 0);
    const later = pickAlerts([blight('2026-11-22')], d2.ledger, '2026-11-21');
    assert.equal(later.send.length, 1, 'a new spell after the quiet period alerts again');
  });

  test('past entries leave the ledger; junk ledgers are ignored', () => {
    const { ledger } = pickAlerts([], { 'heat-2026-11-10': { severity: 2, until: '2026-11-10' }, x: null, y: 3 }, TODAY);
    assert.deepEqual(ledger, {});
  });

  test('end to end: a frosty forecast for an olive farm raises one frost alert', () => {
    const day = (date, tmin) => ({ date, tmin, tmax: 15, windMax: 10, rain: 0, et0: 1 });
    const forecast = { hours: [], days: [day('2026-11-17', 8), day('2026-11-18', -1), day('2026-11-19', 6)] };
    const insights = buildInsights({ crops: ['olive'], irrigated: false }, forecast, { date: TODAY, hour: 9 });
    const { send } = pickAlerts(insights, null, TODAY);
    assert.deepEqual(send.map((a) => [a.kind, a.date, a.severity]), [['frost', '2026-11-18', 2]]);
  });
});
