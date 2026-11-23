/**
 * Photos taken without signal (pure helpers; storage and network live in
 * services/photoQueue.js).
 *
 * A queued photo is { id, takenAt, crop, imageUri, status, reason?, attempts }:
 *   status 'waiting'   kept until the network (or the service) answers;
 *   status 'bad_photo' the server refused it (not a leaf / unclear / not this crop) —
 *                      shown with what to do, until the farmer removes it.
 * Successful analyses leave the queue and become ordinary notebook diagnoses.
 */
export const MAX_QUEUED = 10;

export const waitingCount = (queue) => (queue || []).filter((q) => q.status === 'waiting').length;

/** Room for one more? Refused photos don't count: they wait for nothing. */
export function addToQueue(queue, item) {
  const list = queue || [];
  if (waitingCount(list) >= MAX_QUEUED) return { ok: false, queue: list };
  return { ok: true, queue: [...list, { status: 'waiting', attempts: 0, ...item }] };
}

/** Oldest first — the farmer sees results in the order the photos were taken. */
export const waitingItems = (queue) =>
  (queue || []).filter((q) => q.status === 'waiting').sort((a, b) => String(a.takenAt).localeCompare(String(b.takenAt)));

export const removeFromQueue = (queue, id) => (queue || []).filter((q) => q.id !== id);

export const markBadPhoto = (queue, id, reason) =>
  (queue || []).map((q) => (q.id === id ? { ...q, status: 'bad_photo', reason } : q));

export const markTried = (queue, id) => (queue || []).map((q) => (q.id === id ? { ...q, attempts: (q.attempts || 0) + 1 } : q));

/** What the one notification says after a run: null when there is nothing to tell. */
export function queueNotice(doneCount, badCount) {
  if (!doneCount && !badCount) return null;
  return {
    titleKey: doneCount > 1 ? 'queue.readyTitleMany' : doneCount === 1 ? 'queue.readyTitle' : 'queue.badTitle',
    params: { n: doneCount },
    bodyKeys: [doneCount ? 'queue.readyBody' : null, badCount ? 'queue.badBody' : null].filter(Boolean),
  };
}
