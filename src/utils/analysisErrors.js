/**
 * Map axios / transport failures to a short code for localized UI in ResultScreen.
 */
export function classifyAnalysisError(error) {
  const msg = String(error?.message || '');
  const lower = msg.toLowerCase();
  const code = error?.code;

  if (code === 'ECONNABORTED' || lower.includes('timeout')) {
    return 'timeout';
  }
  if (lower.includes('network error') || lower === 'network error' || lower.includes('network request failed')) {
    return 'network';
  }
  if (msg.includes('status code')) {
    return 'http';
  }
  return null;
}
