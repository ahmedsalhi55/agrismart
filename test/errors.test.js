import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysisFailure, retryLater } from '../src/utils/analysisErrors.js';

const leaf = (body) => ({ isLeafValidation: true, mlErrorBody: { valid: false, ...body } });

test('a refused photo keeps its reason (400 = bad photo, never "service problem")', () => {
  assert.deepEqual(analysisFailure(leaf({ reason: 'not_leaf' })), { kind: 'photo', reason: 'not_leaf' });
  assert.deepEqual(analysisFailure(leaf({ reason: 'not_this_crop' })), { kind: 'photo', reason: 'not_this_crop' });
  assert.deepEqual(analysisFailure(leaf({ message: 'Image peu claire' })), { kind: 'photo', reason: 'low_confidence' });
  assert.deepEqual(analysisFailure(leaf({})), { kind: 'photo', reason: 'not_leaf' });
});

test('no answer at all (no signal, timeout) means "keep it for later"', () => {
  assert.equal(analysisFailure({ message: 'Network Error' }).kind, 'offline');
  assert.equal(analysisFailure({ code: 'ECONNABORTED', message: 'timeout of 120000ms exceeded' }).kind, 'offline');
  assert.equal(analysisFailure(undefined).kind, 'offline');
});

test('a server fault (503 etc.) is the service, not the photo', () => {
  assert.equal(analysisFailure({ message: 'ML prediction failed', response: { status: 503 } }).kind, 'server');
  assert.equal(analysisFailure({ response: { status: 500 } }).kind, 'server');
});

test('the guest cap is told apart from a general rate limit', () => {
  assert.equal(analysisFailure({ response: { status: 429, data: { error: 'guest_limit' } } }).kind, 'guestLimit');
  assert.equal(analysisFailure({ response: { status: 429, data: 'Too many requests' } }).kind, 'busy');
});

test('only offline and server failures are retried automatically', () => {
  assert.equal(retryLater({ kind: 'offline' }), true);
  assert.equal(retryLater({ kind: 'server' }), true);
  assert.equal(retryLater({ kind: 'photo', reason: 'not_leaf' }), false);
  assert.equal(retryLater({ kind: 'guestLimit' }), false);
  assert.equal(retryLater({ kind: 'busy' }), false);
});
