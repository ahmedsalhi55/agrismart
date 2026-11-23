/**
 * Notebook logic — pure, so it can be tested without a phone.
 *
 * Diagnoses (stored in history) and farm activities (stored in the journal) form one
 * timeline. Diagnoses sync to the account; activities stay on the device for now.
 */

export const ACTIVITY_TYPES = [
  { id: 'irrigation', icon: 'water' },
  { id: 'treatment', icon: 'flask' },
  { id: 'fertilizing', icon: 'leaf' },
  { id: 'pruning', icon: 'cut' },
  { id: 'harvest', icon: 'basket' },
  { id: 'planting', icon: 'flower' },
  { id: 'observation', icon: 'eye' },
];

/** Max reports per POST /api/ai/reports — mirrors the backend limit. */
export const SYNC_BATCH = 50;

/** Server-side ids must match ^[A-Za-z0-9_-]{8,64}$ (routes/ai.js). */
export const isSyncableId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(id);

/**
 * The part of a diagnosis worth keeping server-side. Drops `imageUri` (a path on this
 * phone, meaningless elsewhere and mildly private), `diseaseInfo` (a full copy of
 * the disease sheet, re-derivable from the class name) and `training` (the secret
 * token for a shared photo: it stays on this phone).
 */
export function toSyncPayload(d) {
  const { imageUri, diseaseInfo, syncState, training, ...rest } = d;
  return {
    clientId: d.id,
    crop: d.crop ?? null,
    confidence: typeof d.mlPrediction?.confidence === 'number' ? d.mlPrediction.confidence : null,
    diagnosedAt: d.createdAt ?? null,
    feedback: d.feedback ?? null,
    diagnosis: rest,
  };
}

/** Diagnoses that still need uploading, oldest first, in backend-sized batches. */
export function pendingBatches(history) {
  const pending = history
    .filter((d) => isSyncableId(d.id) && d.syncState !== 'synced')
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const batches = [];
  for (let i = 0; i < pending.length; i += SYNC_BATCH) batches.push(pending.slice(i, i + SYNC_BATCH));
  return batches;
}

/**
 * Merge server reports into local history. Local entries always win (they have the
 * photo and may hold unsynced edits); server-only reports are added, so a reinstalled
 * app gets its notebook back.
 */
export function mergeRestored(local, serverReports, deleted = null) {
  // Deleted on this phone but not yet in the account (no signal): don't bring back.
  if (deleted?.all) return { merged: local, addedCount: 0 };
  const have = new Set([...local.map((d) => String(d.id)), ...(deleted?.ids || []).map(String)]);
  const added = [];
  for (const r of serverReports || []) {
    if (!r?.client_id || have.has(String(r.client_id))) continue;
    const doc = r.diagnosis_json && typeof r.diagnosis_json === 'object' ? r.diagnosis_json : {};
    added.push({
      ...doc,
      id: r.client_id,
      createdAt: r.diagnosed_at || doc.createdAt || r.created_at,
      crop: r.crop ?? doc.crop ?? null,
      feedback: r.feedback ?? doc.feedback ?? null,
      imageUri: null,
      syncState: 'synced',
    });
    have.add(String(r.client_id));
  }
  const merged = [...local, ...added].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return { merged, addedCount: added.length };
}

/**
 * Diagnoses deleted on the phone that must also leave the account
 * ({ ids: [...], all: bool }). "all" (the whole notebook erased) replaces any ids.
 */
export function queueDeletion(pending, { ids = [], all = false } = {}) {
  const p = pending && typeof pending === 'object' ? pending : {};
  if (all) return { ids: [], all: true };
  return { ids: [...new Set([...(p.ids || []), ...ids.map(String)])], all: !!p.all };
}

/** What is still to send after `sent` reached the server (deletions may have been added meanwhile). */
export function afterDeletionSent(pending, sent) {
  const done = new Set((sent?.ids || []).map(String));
  return { ids: (pending?.ids || []).filter((id) => !done.has(String(id))), all: !!pending?.all && !sent?.all };
}

export const hasDeletions = (p) => !!p && (p.all || (p.ids || []).length > 0);

/** One sorted timeline of diagnoses and activities, newest first. */
export function buildTimeline(history, journal) {
  const entries = [
    ...history.map((d) => ({ kind: 'diagnosis', id: d.id, at: d.createdAt, item: d })),
    ...journal.map((a) => ({ kind: 'activity', id: a.id, at: a.at, item: a })),
  ];
  return entries.filter((e) => e.at).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** 'YYYY-MM-DD' in Tunisian local time (UTC+1, no DST) for an ISO timestamp. */
export function tunisDate(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 'HH:MM' in Tunisian local time (UTC+1, no DST) for an ISO timestamp, or ''. */
export function tunisTime(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms + 60 * 60 * 1000).toISOString().slice(11, 16);
}

/**
 * The notebook's calendar page: `weeks` full weeks ending with today's, Monday first
 * (the Tunisian working week). Days after today are marked `future`.
 * @returns {{ date: string, day: number, future: boolean }[][]}
 */
export function calendarWeeks(today, weeks = 4) {
  const [y, m, d] = today.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // 0 = Monday
  const start = t - (dow + 7 * (weeks - 1)) * 86400000;
  const out = [];
  for (let w = 0; w < weeks; w += 1) {
    const row = [];
    for (let k = 0; k < 7; k += 1) {
      const ms = start + (w * 7 + k) * 86400000;
      const date = new Date(ms).toISOString().slice(0, 10);
      row.push({ date, day: new Date(ms).getUTCDate(), future: ms > t });
    }
    out.push(row);
  }
  return out;
}

/** Per day: { diagnoses, activities } counts, from buildTimeline entries. */
export function entriesByDay(entries) {
  const out = {};
  for (const e of entries) {
    const day = tunisDate(e.at);
    if (!day) continue;
    const c = out[day] || (out[day] = { diagnoses: 0, activities: 0 });
    if (e.kind === 'diagnosis') c.diagnoses += 1;
    else c.activities += 1;
  }
  return out;
}

/** Whole days between two 'YYYY-MM-DD' dates (b - a). */
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/** ISO timestamp at local noon N days before `todayDate` — for "yesterday" chips. */
export function isoDaysAgo(todayDate, n) {
  const ms = Date.parse(`${todayDate}T11:00:00Z`) - n * 86400000; // 12:00 Tunis
  return new Date(ms).toISOString();
}

/** Collision-resistant local id that also satisfies the backend's clientId rule. */
export function newLocalId(prefix, nowMs = Date.now(), rand = Math.random) {
  return `${prefix}-${nowMs.toString(36)}-${Math.floor(rand() * 1e9).toString(36)}`;
}
