import { test } from 'node:test';
import assert from 'node:assert/strict';
import { taskStatus, sortTasks, tasksNeedingAttention, addDays } from '../src/agri/tasks.js';
import { plotLitresPerDay } from '../src/agri/engine.js';

const task = (id, due, done = false) => ({ id, title: id, due, done });
const TODAY = '2026-11-16';

test('status is relative to today', () => {
  assert.equal(taskStatus(task('a', '2026-11-15'), TODAY), 'overdue');
  assert.equal(taskStatus(task('b', '2026-11-16'), TODAY), 'today');
  assert.equal(taskStatus(task('c', '2026-11-20'), TODAY), 'upcoming');
  assert.equal(taskStatus(task('d', '2026-11-01', true), TODAY), 'done');
});

test('sorting: overdue, today, upcoming by date, done last', () => {
  const sorted = sortTasks(
    [task('up2', '2026-11-25'), task('done', '2026-11-10', true), task('today', TODAY), task('up1', '2026-11-18'), task('late', '2026-11-12')],
    TODAY
  ).map((t) => t.id);
  assert.deepEqual(sorted, ['late', 'today', 'up1', 'up2', 'done']);
});

test('attention list only holds overdue and due-today tasks', () => {
  const list = tasksNeedingAttention([task('a', '2026-11-12'), task('b', TODAY), task('c', '2026-11-30'), task('d', '2026-11-01', true)], TODAY);
  assert.deepEqual(list.map((t) => t.id), ['a', 'b']);
});

test('addDays crosses month and year boundaries', () => {
  assert.equal(addDays('2026-11-28', 7), '2026-12-05');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
});

test('plot litres: 1 mm over 1 m² is 1 litre; no area means no number', () => {
  assert.equal(plotLitresPerDay(1.8, 500), 900);
  assert.equal(plotLitresPerDay(2.94, 120), 353);
  assert.equal(plotLitresPerDay(2, null), null);
  assert.equal(plotLitresPerDay(2, 0), null);
  assert.equal(plotLitresPerDay(2, 'abc'), null);
});
