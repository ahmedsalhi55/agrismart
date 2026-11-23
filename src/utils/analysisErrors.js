/**
 * What a failed photo analysis means for the farmer, from the error mlService throws.
 *
 *   { kind: 'photo', reason }  the server looked at the photo and refused it (HTTP 400
 *                              {valid:false}): not_leaf | low_confidence | not_this_crop
 *   { kind: 'offline' }        the request never got an answer — no signal, or it timed
 *                              out on the way: keep the photo and try again later
 *   { kind: 'guestLimit' }     too many analyses without an account this hour (429)
 *   { kind: 'busy' }           any other 429: too many requests right now
 *   { kind: 'server' }         the service answered with a fault (5xx …): our problem,
 *                              not the farmer's photo — keep it and try again later
 *
 * Never shows a raw (English, technical) error to a farmer: the screens map `kind` to
 * translated copy.
 */
export function analysisFailure(error) {
  if (error?.isLeafValidation && error.mlErrorBody?.valid === false) {
    const body = error.mlErrorBody;
    // Old servers had no reason code; their French message said "peu claire".
    const reason = body.reason || (/peu claire/i.test(body.message || '') ? 'low_confidence' : 'not_leaf');
    return { kind: 'photo', reason };
  }
  const status = Number(error?.response?.status) || 0;
  if (status === 429) return { kind: error.response?.data?.error === 'guest_limit' ? 'guestLimit' : 'busy' };
  if (!status) return { kind: 'offline' };
  return { kind: 'server' };
}

/** Failures worth keeping the photo for and retrying by ourselves. */
export const retryLater = (failure) => failure.kind === 'offline' || failure.kind === 'server';
