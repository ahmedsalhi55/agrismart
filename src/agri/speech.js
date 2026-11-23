/**
 * Text → speech preparation. Pure functions (no React Native), tested in
 * test/speech.test.js.
 *
 * Why this exists: phone speech engines read symbols badly. "15°", "1.6 mm/jour",
 * "06:00–20:00", "(1 mm = 1 L/m²)" came out as "quinze degree-sign", "un point six",
 * "zéro six zéro zéro tiret…" — and in Arabic, Latin units were spelled letter by
 * letter. Every string we speak goes through `speakable()` first, and is read one
 * sentence at a time (`sentences()`), which also lets the screen highlight the
 * sentence being read.
 *
 * The word tables below are what the engine *says*, not text shown on screen.
 */

const TERMINATORS = '.!?؟…;؛';

/**
 * Split display text into sentences, keeping punctuation. A terminator only ends a
 * sentence when followed by whitespace or the end, so decimals ("1.6") and times
 * stay whole. Long sentences are cut again at commas so no utterance runs past
 * ~220 characters (Chrome silently drops long utterances; phones start slower).
 */
export function sentences(text, max = 220) {
  const src = String(text || '').replace(/\r/g, '');
  const out = [];
  let cur = '';
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '\n') {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
    const next = src[i + 1];
    if (TERMINATORS.includes(ch) && (next === undefined || /\s/.test(next)) && !TERMINATORS.includes(next || '')) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out.flatMap((s) => splitLong(s, max));
}

function splitLong(s, max) {
  if (s.length <= max) return [s];
  const parts = [];
  let cur = '';
  // (no regex lookbehind: keep this safe on every JS engine)
  for (const piece of s.replace(/([,،])\s+/g, '$1\u0000').split('\u0000')) {
    if (cur && (cur + ' ' + piece).length > max) {
      parts.push(cur);
      cur = piece;
    } else {
      cur = cur ? `${cur} ${piece}` : piece;
    }
  }
  if (cur) parts.push(cur);
  // A single comma-free run longer than max: cut at the last space before max.
  return parts.flatMap((p) => {
    const chunks = [];
    let rest = p;
    while (rest.length > max) {
      const cut = rest.lastIndexOf(' ', max);
      const at = cut > max / 2 ? cut : max;
      chunks.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) chunks.push(rest);
    return chunks;
  });
}

const hourWord = (h) => String(parseInt(h, 10));

/** Rewrite symbols, units and times into words the speech engine pronounces well. */
export function speakable(text, language) {
  let s = String(text || '');
  // emoji and pictographs are read as their names ("smiling face") — drop them
  s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '');
  s = s.replace(/[«»"“”]/g, '');
  // bidi isolates and marks (signed numbers in Arabic text) are invisible: drop them
  s = s.replace(/[\u2066-\u2069\u200E\u200F]/g, '');
  // a signed number ("−0.065", "+0.032", "−34 %"): say the sign as a word
  s = s.replace(/(^|[\s(])[−+](?=\d)/g, (m, before) => `${before}${m.endsWith('+') ? (language === 'ar' ? 'زايد ' : 'plus ') : language === 'ar' ? 'ناقص ' : 'moins '}`);

  if (language === 'ar') {
    s = s.replace(/(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})/g, (m, h1, m1, h2, m2) =>
      `من الساعة ${hourWord(h1)}${m1 !== '00' ? ` و${parseInt(m1, 10)} دقيقة` : ''} إلى الساعة ${hourWord(h2)}${m2 !== '00' ? ` و${parseInt(m2, 10)} دقيقة` : ''}`
    );
    s = s.replace(/(\d{1,2}):00\b/g, (m, h) => `الساعة ${hourWord(h)}`);
    s = s.replace(/(\d+)\s*[-–—]\s*(\d+)/g, '$1 إلى $2'); // "2-3 أسابيع": a range, not a subtraction
    s = s.replace(/لتر\s*\/\s*م²/g, 'لتر في المتر المربع');
    s = s.replace(/م²/g, 'متر مربع');
    s = s.replace(/كم\s*\/\s*س/g, 'كيلومتر في الساعة');
    s = s.replace(/(\d)\s*مم(?=$|[\s.،,؛:)!؟])/g, '$1 مليمتر');
    s = s.replace(/(\d)\s*س(?=$|[\s.،,؛:)!؟])/g, '$1 ساعات');
    s = s.replace(/(\d)\s*°/g, '$1 درجة');
    s = s.replace(/(\d)\s*%/g, '$1 بالمئة');
    s = s.replace(/\s*=\s*/g, ' يساوي ');
    s = s.replace(/\s*[—–·]\s*/g, '، ');
    s = s.replace(/\s*[()]\s*/g, '، ');
  } else {
    s = s.replace(/(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})/g, (m, h1, m1, h2, m2) =>
      `de ${hourWord(h1)} heures${m1 !== '00' ? ` ${parseInt(m1, 10)}` : ''} à ${hourWord(h2)} heures${m2 !== '00' ? ` ${parseInt(m2, 10)}` : ''}`
    );
    s = s.replace(/(\d{1,2}):00\b/g, (m, h) => `${hourWord(h)} heures`);
    s = s.replace(/(\d+)\s*[-–—]\s*(\d+)/g, '$1 à $2'); // "2-3 semaines": a range, not a subtraction
    s = s.replace(/(\d)\.(\d)/g, '$1,$2'); // French decimal comma: "un virgule six"
    s = s.replace(/mm\s*\/\s*jour/gi, 'millimètres par jour');
    s = s.replace(/L\s*\/\s*m²/g, 'litres par mètre carré');
    s = s.replace(/\bpar m²/g, 'par mètre carré');
    s = s.replace(/m²/g, 'mètres carrés');
    s = s.replace(/km\s*\/\s*h/gi, 'kilomètres-heure');
    s = s.replace(/(\d)\s*mm\b/g, '$1 millimètres');
    s = s.replace(/(\d)\s*h\b/g, '$1 heures');
    s = s.replace(/(\d)\s*°/g, '$1 degrés');
    s = s.replace(/(\d)\s*%/g, '$1 pour cent');
    s = s.replace(/\bAuj\./g, "Aujourd'hui");
    // the ribbon's short day names: "jeu." would be read as the word "jeu"
    const DAYS = { dim: 'dimanche', lun: 'lundi', mar: 'mardi', mer: 'mercredi', jeu: 'jeudi', ven: 'vendredi', sam: 'samedi' };
    s = s.replace(/(^|[\s(])(dim|lun|mar|mer|jeu|ven|sam)\.(?=\s|$|[,;:])/g, (m, pre, d) => `${pre}${DAYS[d]}`);
    s = s.replace(/\bex\./g, 'par exemple');
    s = s.replace(/\((?:s|e|es|x)\)/g, ''); // "maladie(s)" — read the word, not "s"
    s = s.replace(/\s*=\s*/g, ' égale ');
    s = s.replace(/\s*[—–·]\s*/g, ', ');
    s = s.replace(/\s*[()]\s*/g, ', ');
    // "1 millimètres" → "1 millimètre"
    s = s.replace(/\b1 (millimètre|litre|degré|heure|mètre)s\b/g, '1 $1');
  }
  return s
    .replace(/\s+([,،.;؛])/g, '$1')
    .replace(/([,،])(\s*[,،])+/g, '$1')
    .replace(/[,،]\s*([.!?؟;؛:])/g, '$1') // "En sec (pluvial) :" → "En sec, pluvial:"
    .replace(/^[\s,،]+/, '')
    .replace(/[\s,،]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Words per second the engine reads at rate 1 — for the "≈ n min" estimate. */
export function estimateMinutes(texts, rate = 1) {
  const chars = texts.reduce((n, t) => n + String(t || '').length, 0);
  return Math.max(1, Math.round(chars / (14 * rate) / 60));
}

/**
 * Best installed voice for a UI language, or null. Prefers the exact language,
 * a Tunisian/French region, on-device voices (no network lag on a farm's 3G),
 * and enhanced quality; avoids eSpeak, which is barely intelligible.
 *
 * Voice shapes differ per platform: Android `{identifier,name,language:'fr-FR'}`
 * (names end in -local / -network), iOS adds `quality`, web adds `localService`.
 */
export function pickVoice(voices, language) {
  const want = language === 'ar' ? ['ar', 'ara'] : ['fr', 'fra'];
  let best = null;
  let bestScore = -Infinity;
  for (const v of voices || []) {
    const tag = String(v?.language || '').toLowerCase().replace('_', '-');
    const [base, region] = tag.split('-');
    if (!want.includes(base)) continue;
    const name = `${v.name || ''} ${v.identifier || ''}`.toLowerCase();
    let score = 100;
    if (language === 'ar') score += region === 'tn' ? 20 : ['sa', 'xa', 'ae', 'eg', 'ma', 'dz'].includes(region) ? 6 : 0;
    else score += region === 'fr' ? 15 : region === 'ca' ? -4 : 0;
    if (/-local\b|\blocal\b/.test(name)) score += 20;
    if (/network/.test(name)) score -= 12;
    if (v.quality === 'Enhanced') score += 8;
    if (v.localService === true) score += 3;
    if (/google|microsoft|natural|siri|premium|enhanced|neural/.test(name)) score += 6;
    if (/espeak/.test(name)) score -= 40;
    if (v.isDefault) score += 2;
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}

/** True when the voice list is known and has nothing for this language. */
export function voiceMissing(voices, language) {
  return Array.isArray(voices) && voices.length > 0 && !pickVoice(voices, language);
}

/**
 * The `language` option per platform. Android's engine builds `new Locale(code)`,
 * which only understands a bare language: "fr-FR" became an unknown language
 * "fr-fr", was rejected, and French text was read by the phone's default (often
 * Arabic) voice — the "no French voice-over" bug. iOS and web want full tags.
 */
export function engineLanguage(language, platform) {
  if (platform === 'android') return language === 'ar' ? 'ar' : 'fr';
  return language === 'ar' ? 'ar-SA' : 'fr-FR';
}
