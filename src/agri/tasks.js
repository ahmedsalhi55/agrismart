/**
 * Farm tasks and reminders — pure logic (storage and notifications live elsewhere).
 * A task: { id, title, due: 'YYYY-MM-DD', plotId|null, done: boolean,
 *           source: 'manual'|'recheck', diagnosisId|null, notificationId|null }
 */
import { daysBetween } from './notebook.js';

/** 'overdue' | 'today' | 'upcoming' | 'done' relative to `today` ('YYYY-MM-DD'). */
export function taskStatus(task, today) {
  if (task.done) return 'done';
  const d = daysBetween(today, task.due);
  if (d < 0) return 'overdue';
  if (d === 0) return 'today';
  return 'upcoming';
}

const ORDER = { overdue: 0, today: 1, upcoming: 2, done: 3 };

/** Overdue first, then today, then upcoming by date; done last. */
export function sortTasks(tasks, today) {
  return [...tasks].sort(
    (a, b) => ORDER[taskStatus(a, today)] - ORDER[taskStatus(b, today)] || String(a.due).localeCompare(String(b.due))
  );
}

/** Tasks that need attention today (overdue or due today). */
export function tasksNeedingAttention(tasks, today) {
  return sortTasks(tasks, today).filter((t) => ['overdue', 'today'].includes(taskStatus(t, today)));
}

/** 'YYYY-MM-DD' n days after `date`. */
export function addDays(date, n) {
  return new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}
