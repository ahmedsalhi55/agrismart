import { getFieldChecks, saveFieldChecks } from '../storage/storage';
import { aiEvidence, newFieldCheck, pointKey } from '../agri/satellite';

/**
 * Field checks started from the satellite tab: the satellite's observation, then the
 * AI's suggestion from the photo, then what the farmer saw — kept apart (see
 * agri/satellite.js). Stored on the phone; one change at a time.
 */
let chain = Promise.resolve();
function change(fn) {
  const run = chain.then(async () => {
    const list = await getFieldChecks();
    const next = await fn(list);
    if (next) await saveFieldChecks(next);
    return next || list;
  });
  chain = run.catch(() => {});
  return run;
}

/** The latest check for a point, or null. */
export async function latestCheck(point) {
  const key = pointKey(point);
  return (await getFieldChecks()).find((c) => c.point === key) || null;
}

/**
 * The open check for this point and satellite date, or a new one. Returns its id.
 * "Open": no farmer confirmation yet.
 */
export async function openCheck({ report, point, crop }) {
  let id = null;
  await change((list) => {
    const key = pointKey(point);
    const open = list.find((c) => c.point === key && !c.farmer_confirmation && c.satellite_observation?.date === report?.date);
    if (open) {
      id = open.id;
      return null;
    }
    const check = newFieldCheck({ report, point, crop });
    id = check.id;
    return [check, ...list];
  });
  return id;
}

/** The photo diagnosis made for this check (level 2: a suggestion, not a fact). */
export function attachDiagnosis(checkId, diagnosis) {
  return change((list) => {
    if (!list.some((c) => c.id === checkId)) return null;
    return list.map((c) => (c.id === checkId ? { ...c, ai_diagnosis: aiEvidence(diagnosis) } : c));
  });
}

/** What the farmer saw on the ground (level 3: the only confirmation). */
export function confirmCheck(checkId, observed, note = '') {
  return change((list) =>
    list.map((c) => (c.id === checkId ? { ...c, farmer_confirmation: { observed, note: String(note).slice(0, 300), at: new Date().toISOString() } } : c))
  );
}
