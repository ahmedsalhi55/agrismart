/**
 * Is the phone online at all? Asked only after our own server gave no answer, to tell
 * "no internet" (the farmer's signal) from "our service isn't answering" (a sleeping or
 * broken server). Before, both said "no network", which was wrong whenever the farmer's
 * internet worked but our server didn't.
 *
 * The probe is a tiny Open-Meteo request — a service the app already calls for the
 * weather, so no new third party learns anything; the fixed point (Tunis) carries no
 * farm or user data. Any HTTP answer, even an error status, means the internet works.
 * No React Native imports: tested in Node (test/connectivity.test.js).
 */
export const PROBE_URL = 'https://api.open-meteo.com/v1/forecast?latitude=36.8&longitude=10.2&current=temperature_2m';
const PROBE_TIMEOUT_MS = 4000;

export async function internetReachable({ fetchImpl = globalThis.fetch, timeoutMs = PROBE_TIMEOUT_MS } = {}) {
  if (typeof fetchImpl !== 'function') return false;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  try {
    const answered = await Promise.race([
      fetchImpl(PROBE_URL, { method: 'GET', cache: 'no-store', signal: controller?.signal }).then((res) => Boolean(res && res.status)),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
    return answered;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    controller?.abort();
  }
}
