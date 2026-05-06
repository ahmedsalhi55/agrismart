/** Compare stored history image URIs to the current analysis photo (same file / same picker URI). */
export function normalizeImageUri(uri) {
  if (uri == null || typeof uri !== 'string') return '';
  return uri.trim();
}

export function isImageAlreadyInHistory(history, imageUri) {
  const needle = normalizeImageUri(imageUri);
  if (!needle) return false;
  if (!Array.isArray(history)) return false;
  return history.some((item) => normalizeImageUri(item?.imageUri) === needle);
}
