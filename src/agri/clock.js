// Pure clock helpers (tested in test/clock.test.js); the hook is src/utils/usePhoneClock.js.

/** "07:05" — 24-hour, as used in Tunisia, Latin digits like the rest of the app. */
export function formatClock(d) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Greeting for the phone's hour. Morning from 05:00 — until noon in Arabic (مساء
 * الخير after), until 18:00 in French (Bonsoir after). Past midnight is still
 * evening: nobody says "Bonjour" at 00:30.
 */
export function greetingKey(d, language) {
  const h = d.getHours();
  return h >= 5 && h < (language === 'ar' ? 12 : 18) ? 'today.morning' : 'today.evening';
}
