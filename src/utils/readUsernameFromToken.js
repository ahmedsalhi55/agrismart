/**
 * Read `username` from JWT payload (no crypto verify — display / fallback only).
 * Uses `atob` when present (web and many RN runtimes).
 */
export function readUsernameFromAccessToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return '';
  try {
    const part = token.split('.')[1];
    if (!part) return '';
    const pad = '='.repeat((4 - (part.length % 4)) % 4);
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const decodeBinary = typeof globalThis.atob === 'function' ? globalThis.atob.bind(globalThis) : null;
    if (!decodeBinary) return '';
    const jsonStr = decodeBinary(b64);
    const payload = JSON.parse(jsonStr);
    const u = payload?.username;
    return typeof u === 'string' ? u.trim() : '';
  } catch {
    return '';
  }
}
