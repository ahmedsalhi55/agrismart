import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_QUEUED, addToQueue, markBadPhoto, markTried, queueNotice, removeFromQueue, waitingCount, waitingItems } from '../src/agri/queue.js';

const item = (id, takenAt) => ({ id, takenAt, crop: 'olive', imageUri: `file:///${id}.jpg` });

describe('photos waiting for signal', () => {
  test('a queued photo starts waiting, with no attempts', () => {
    const { ok, queue } = addToQueue([], item('a', '2026-11-17T08:00:00Z'));
    assert.equal(ok, true);
    assert.deepEqual(queue[0], { status: 'waiting', attempts: 0, ...item('a', '2026-11-17T08:00:00Z') });
  });

  test(`at most ${MAX_QUEUED} photos wait; refused photos do not take a place`, () => {
    let q = [];
    for (let i = 0; i < MAX_QUEUED; i += 1) q = addToQueue(q, item(`p${i}`, `2026-11-17T08:0${i}:00Z`)).queue;
    assert.equal(addToQueue(q, item('x', '2026-11-17T09:00:00Z')).ok, false);
    q = markBadPhoto(q, 'p0', 'not_leaf');
    assert.equal(waitingCount(q), MAX_QUEUED - 1);
    assert.equal(addToQueue(q, item('x', '2026-11-17T09:00:00Z')).ok, true);
  });

  test('analysed oldest first; refused photos are skipped', () => {
    let q = [];
    q = addToQueue(q, item('late', '2026-11-17T10:00:00Z')).queue;
    q = addToQueue(q, item('early', '2026-11-17T07:00:00Z')).queue;
    q = addToQueue(q, item('bad', '2026-11-17T06:00:00Z')).queue;
    q = markBadPhoto(q, 'bad', 'not_this_crop');
    assert.deepEqual(waitingItems(q).map((x) => x.id), ['early', 'late']);
    assert.equal(q.find((x) => x.id === 'bad').reason, 'not_this_crop');
  });

  test('attempts are counted and items removed by id', () => {
    let q = addToQueue([], item('a', 't')).queue;
    q = markTried(markTried(q, 'a'), 'a');
    assert.equal(q[0].attempts, 2);
    assert.deepEqual(removeFromQueue(q, 'a'), []);
  });

  test('one notification per run says what happened', () => {
    assert.equal(queueNotice(0, 0), null);
    assert.deepEqual(queueNotice(1, 0), { titleKey: 'queue.readyTitle', params: { n: 1 }, bodyKeys: ['queue.readyBody'] });
    assert.deepEqual(queueNotice(3, 1), { titleKey: 'queue.readyTitleMany', params: { n: 3 }, bodyKeys: ['queue.readyBody', 'queue.badBody'] });
    assert.deepEqual(queueNotice(0, 2), { titleKey: 'queue.badTitle', params: { n: 0 }, bodyKeys: ['queue.badBody'] });
  });
});
