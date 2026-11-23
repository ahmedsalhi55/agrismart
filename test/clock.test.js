import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatClock, greetingKey } from '../src/agri/clock.js';

const at = (h, m = 0) => new Date(2026, 10, 17, h, m);

test('clock is 24-hour, zero-padded, from the phone time', () => {
  assert.equal(formatClock(at(7, 5)), '07:05');
  assert.equal(formatClock(at(23, 59)), '23:59');
});

test('greeting follows the phone hour per language', () => {
  assert.equal(greetingKey(at(0, 30), 'fr'), 'today.evening');
  assert.equal(greetingKey(at(4, 59), 'ar'), 'today.evening');
  assert.equal(greetingKey(at(5), 'ar'), 'today.morning');
  assert.equal(greetingKey(at(12), 'ar'), 'today.evening');
  assert.equal(greetingKey(at(12), 'fr'), 'today.morning');
  assert.equal(greetingKey(at(18), 'fr'), 'today.evening');
});
