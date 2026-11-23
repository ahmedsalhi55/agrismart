import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  toSyncPayload,
  pendingBatches,
  mergeRestored,
  buildTimeline,
  isSyncableId,
  tunisDate,
  daysBetween,
  isoDaysAgo,
  newLocalId,
  SYNC_BATCH,
  queueDeletion,
  afterDeletionSent,
  hasDeletions,
  calendarWeeks,
  entriesByDay,
  tunisTime,
} from '../src/agri/notebook.js';
import { agriStrings } from '../src/i18n/agri.js';

const diag = (id, createdAt, extra = {}) => ({
  id,
  createdAt,
  imageUri: 'file:///data/user/0/photo.jpg',
  diseaseInfo: { big: 'x'.repeat(500) },
  mlPrediction: { class_name: 'olive___peacock_spot', confidence: 0.92 },
  plantName: { ar: 'زيتون', fr: 'Olivier' },
  crop: 'olive',
  ...extra,
});

describe('sync payload', () => {
  test('drops the device photo path and the disease-sheet copy', () => {
    const p = toSyncPayload(diag('diag-0001', '2026-11-15T09:00:00.000Z', { syncState: 'pending', feedback: 'wrong' }));
    assert.equal(p.clientId, 'diag-0001');
    assert.equal(p.confidence, 0.92);
    assert.equal(p.feedback, 'wrong');
    assert.equal(p.diagnosedAt, '2026-11-15T09:00:00.000Z');
    assert.equal('imageUri' in p.diagnosis, false);
    assert.equal('diseaseInfo' in p.diagnosis, false);
    assert.equal('syncState' in p.diagnosis, false);
    assert.ok(JSON.stringify(p.diagnosis).length < 32 * 1024, 'fits the backend limit');
  });

  test('legacy ids from the old app (diag-<ms>) are syncable', () => {
    assert.equal(isSyncableId(`diag-${Date.parse('2025-03-01T00:00:00Z')}`), true);
    assert.equal(isSyncableId('short'), false);
    assert.equal(isSyncableId(undefined), false);
  });

  test('pending batches skip synced items, oldest first, split at the backend limit', () => {
    const history = Array.from({ length: SYNC_BATCH + 3 }, (_, i) =>
      diag(`diag-${String(i).padStart(6, '0')}`, `2026-11-${String((i % 28) + 1).padStart(2, '0')}T08:00:00.000Z`)
    );
    history[0].syncState = 'synced';
    const batches = pendingBatches(history);
    assert.equal(batches.length, 2);
    assert.equal(batches[0].length, SYNC_BATCH);
    assert.equal(batches.flat().length, SYNC_BATCH + 2);
    const flat = batches.flat();
    for (let i = 1; i < flat.length; i += 1) assert.ok(flat[i - 1].createdAt <= flat[i].createdAt);
  });
});

describe('restore', () => {
  test('server-only reports are added; local copies win', () => {
    const local = [diag('diag-local1', '2026-11-10T08:00:00.000Z', { feedback: 'confirmed' })];
    const server = [
      { client_id: 'diag-local1', diagnosis_json: { stale: true }, feedback: null, diagnosed_at: '2026-11-10T08:00:00.000Z' },
      { client_id: 'diag-remote', diagnosis_json: { plantName: { fr: 'Tomate' } }, crop: 'tomato', feedback: 'wrong', diagnosed_at: '2026-11-12T08:00:00.000Z' },
    ];
    const { merged, addedCount } = mergeRestored(local, server);
    assert.equal(addedCount, 1);
    assert.deepEqual(merged.map((d) => d.id), ['diag-remote', 'diag-local1']);
    assert.equal(merged[1].feedback, 'confirmed', 'local edit kept');
    assert.equal(merged[0].syncState, 'synced');
    assert.equal(merged[0].imageUri, null, 'no photo after restore');
    assert.equal(merged[0].crop, 'tomato');
  });

  test('restore is idempotent', () => {
    const server = [{ client_id: 'diag-remote', diagnosis_json: {}, diagnosed_at: '2026-11-12T08:00:00.000Z' }];
    const once = mergeRestored([], server).merged;
    const twice = mergeRestored(once, server);
    assert.equal(twice.addedCount, 0);
    assert.equal(twice.merged.length, 1);
  });
});

describe('timeline and dates', () => {
  test('diagnoses and activities interleave newest first', () => {
    const tl = buildTimeline(
      [diag('diag-a', '2026-11-10T08:00:00.000Z'), diag('diag-b', '2026-11-14T08:00:00.000Z')],
      [{ id: 'act-1', at: '2026-11-12T08:00:00.000Z', type: 'irrigation' }]
    );
    assert.deepEqual(tl.map((e) => e.id), ['diag-b', 'act-1', 'diag-a']);
  });

  test('Tunisian date rolls over at 23:00 UTC', () => {
    assert.equal(tunisDate('2026-11-15T22:30:00.000Z'), '2026-11-15');
    assert.equal(tunisDate('2026-11-15T23:30:00.000Z'), '2026-11-16');
    assert.equal(tunisDate('nonsense'), null);
  });

  test('day arithmetic and "N days ago" timestamps', () => {
    assert.equal(daysBetween('2026-11-13', '2026-11-15'), 2);
    assert.equal(tunisDate(isoDaysAgo('2026-11-15', 1)), '2026-11-14');
    assert.equal(tunisDate(isoDaysAgo('2026-11-15', 0)), '2026-11-15');
  });

  test('local ids satisfy the backend clientId rule', () => {
    for (let i = 0; i < 50; i += 1) assert.equal(isSyncableId(newLocalId('diag')), true);
  });
});

describe('i18n parity', () => {
  test('Arabic and French define exactly the same keys', () => {
    const ar = Object.keys(agriStrings.ar).sort();
    const fr = Object.keys(agriStrings.fr).sort();
    assert.deepEqual(ar.filter((k) => !fr.includes(k)), [], 'missing in French');
    assert.deepEqual(fr.filter((k) => !ar.includes(k)), [], 'missing in Arabic');
  });

  test('placeholders match between languages', () => {
    const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
    for (const k of Object.keys(agriStrings.ar)) {
      assert.equal(ph(agriStrings.ar[k]), ph(agriStrings.fr[k]), `placeholder mismatch in ${k}`);
    }
  });
});

// ---------------------------------------------------------------- deletions

test('a restore never brings back a diagnosis deleted on the phone', () => {
  const local = [{ id: 'keep-0001', createdAt: '2026-11-19T08:00:00Z' }];
  const remote = [
    { client_id: 'keep-0001', diagnosis_json: {} },
    { client_id: 'gone-0001', diagnosis_json: {}, created_at: '2026-11-18T08:00:00Z' },
    { client_id: 'other-001', diagnosis_json: {}, created_at: '2026-11-17T08:00:00Z' },
  ];
  const r = mergeRestored(local, remote, { ids: ['gone-0001'], all: false });
  assert.deepEqual(r.merged.map((d) => d.id), ['keep-0001', 'other-001']);
  assert.equal(r.addedCount, 1);
  const cleared = mergeRestored([], remote, { ids: [], all: true });
  assert.deepEqual(cleared, { merged: [], addedCount: 0 }, 'notebook erased: nothing restored until the account is cleared');
  assert.equal(mergeRestored(local, remote).addedCount, 2, 'no pending deletions: restore as before');
});

test('pending deletions: ids accumulate once, "all" replaces them, sent ones leave', () => {
  let p = queueDeletion(undefined, { ids: ['a-000001'] });
  p = queueDeletion(p, { ids: ['b-000001', 'a-000001'] });
  assert.deepEqual(p, { ids: ['a-000001', 'b-000001'], all: false });
  assert.deepEqual(queueDeletion(p, { all: true }), { ids: [], all: true });
  // a deletion added while the first batch was on its way stays queued
  const meanwhile = queueDeletion(p, { ids: ['c-000001'] });
  assert.deepEqual(afterDeletionSent(meanwhile, p), { ids: ['c-000001'], all: false });
  assert.equal(hasDeletions(afterDeletionSent(p, p)), false);
  const all = { ids: [], all: true };
  assert.equal(hasDeletions(afterDeletionSent(all, all)), false);
  assert.equal(hasDeletions(null), false);
});

// ---------------------------------------------------------------- calendar page

test('calendar: 4 weeks Monday-first ending with today’s week, future days marked', () => {
  const w = calendarWeeks('2026-11-19'); // a Thursday
  assert.equal(w.length, 4);
  assert.ok(w.every((row) => row.length === 7));
  assert.equal(w[3][0].date, '2026-11-16', 'last row starts on Monday');
  assert.equal(w[0][0].date, '2026-10-26');
  assert.deepEqual(w[3].filter((x) => x.future).map((x) => x.day), [20, 21, 22]);
  assert.equal(w[3][3].date, '2026-11-19');
  assert.equal(w[3][3].future, false);
  // a Monday: today is the first cell of the last row
  assert.equal(calendarWeeks('2026-11-16')[3][0].date, '2026-11-16');
  // a Sunday: the whole last row is past or today
  assert.equal(calendarWeeks('2026-11-22')[3].filter((x) => x.future).length, 0);
});

test('entries per day and time use Tunisian local time', () => {
  const byDay = entriesByDay([
    { kind: 'diagnosis', at: '2026-11-18T23:30:00Z' }, // 00:30 on the 19th in Tunis
    { kind: 'activity', at: '2026-11-19T08:00:00Z' },
    { kind: 'diagnosis', at: '2026-11-19T09:00:00Z' },
    { kind: 'diagnosis', at: 'bad' },
  ]);
  assert.deepEqual(byDay, { '2026-11-19': { diagnoses: 2, activities: 1 } });
  assert.equal(tunisTime('2026-11-19T08:05:00Z'), '09:05');
  assert.equal(tunisTime(null), '');
});
