import { colors } from './colors';

/**
 * AgriSmart type system — one sans family per script, three weights, a short scale.
 *
 *   French (Latin): Figtree — open, friendly geometric sans with a large x-height, so it
 *   stays readable outdoors and at small sizes; tightened slightly at display sizes.
 *   Arabic: IBM Plex Sans Arabic — a clear, modern naskh-based sans; it also carries
 *   Plex Latin, so Latin words and digits inside Arabic text ("Pl@ntNet", "19°") match.
 *
 * Principles
 *   - Hierarchy from size, colour and space, not weight: 400 to read, 500 for small
 *     labels, 600 for emphasis. Nothing heavier.
 *   - Arabic gets more vertical room (line-height ≈ 1.7 vs ≈ 1.45): a joined script with
 *     dots and tall letters. It is never letter-spaced (that breaks the joins) and never
 *     uppercased. Latin labels are uppercased and lightly tracked by SectionLabel.
 *   - Body stays 17: farmers read in sunlight, often with older eyes.
 *   - Numbers that are read as data (temperature, the forecast strip) use Figtree in both
 *     languages, with tabular figures so columns line up.
 *
 * Roles
 *   display     the one big line of a screen (greeting, onboarding welcome, verdict)
 *   title       screen titles
 *   heading     section and card headings
 *   lead        an introductory paragraph (the spoken briefing's opening)
 *   body        reading text
 *   bodyStrong  emphasised reading text, list-item titles
 *   small       secondary text (muted)
 *   smallStrong compact UI text: chips, links, field labels, inline actions
 *   button      button labels
 *   label       overlines and section labels (muted)
 *   caption     tiny meta: tab labels, forecast details, legends, credits (muted)
 *   stat        the hero number (temperature)
 *   statSmall   numbers in lists and strips
 *
 * Fonts load in App.js; until they do (or if loading fails) the system font is used
 * with the matching weight — `fontsReady()` flips once loaded. With a custom family the
 * weight lives in the file, so fontWeight stays 'normal' (Android falls back to the
 * system font otherwise). Never set fontSize / fontWeight / fontFamily on text in a
 * screen: pick the role.
 */
export const FONT = {
  latin: { 400: 'Figtree_400Regular', 500: 'Figtree_500Medium', 600: 'Figtree_600SemiBold' },
  arabic: { 400: 'IBMPlexSansArabic_400Regular', 500: 'IBMPlexSansArabic_500Medium', 600: 'IBMPlexSansArabic_600SemiBold' },
};

let loaded = false;
export const setFontsReady = (v) => {
  loaded = v;
};
export const fontsReady = () => loaded;

// [fontSize, lineHeight, weight, letterSpacing] per script. Arabic sizes match Latin
// (Plex Arabic's letter bodies already read at the same size as Figtree's x-height);
// only the line-height and tracking differ.
const SCALE = {
  latin: {
    display: [30, 36, 600, -0.5],
    title: [24, 30, 600, -0.3],
    heading: [19, 25, 600, -0.15],
    lead: [18, 27, 400, 0],
    body: [17, 25, 400, 0],
    bodyStrong: [17, 25, 600, 0],
    small: [15, 21, 400, 0],
    smallStrong: [15, 20, 600, 0],
    button: [16, 20, 600, 0.1],
    label: [12, 16, 600, 0.8],
    caption: [12, 16, 500, 0.1],
    stat: [72, 76, 400, -2.5],
    statSmall: [16, 20, 600, 0],
  },
  arabic: {
    display: [30, 46, 600, 0],
    title: [24, 38, 600, 0],
    heading: [19, 31, 600, 0],
    lead: [18, 31, 400, 0],
    body: [17, 29, 400, 0],
    bodyStrong: [17, 29, 600, 0],
    small: [15, 25, 400, 0],
    smallStrong: [15, 24, 600, 0],
    button: [16, 25, 600, 0],
    label: [13, 20, 600, 0],
    caption: [12, 19, 500, 0],
  },
};

const MUTED = new Set(['small', 'label', 'caption']);
const NUMERIC = new Set(['stat', 'statSmall']);

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

/** 'ar' / 'fr' from text, for callers that only have a string (e.g. a button title). */
export const scriptOf = (text) => (ARABIC.test(String(text || '')) ? 'ar' : 'fr');

/** Style for a role in a language, with the right family (or the system fallback). */
export function typeStyle(variant, language) {
  const numeric = NUMERIC.has(variant);
  const script = language === 'ar' && !numeric ? 'arabic' : 'latin';
  const [fontSize, lineHeight, weight, letterSpacing] = SCALE[script][variant] || SCALE[script].body;
  const style = {
    fontSize,
    lineHeight,
    letterSpacing,
    color: MUTED.has(variant) ? colors.textMuted : colors.text,
    ...(numeric ? { fontVariant: ['tabular-nums'] } : {}),
  };
  if (!loaded) return { ...style, fontWeight: String(weight) };
  return { ...style, fontFamily: FONT[script][weight], fontWeight: 'normal' };
}

/**
 * Family and size for TextInputs (no lineHeight: a fixed one misaligns single-line
 * inputs on Android).
 */
export function inputFont(language) {
  const script = language === 'ar' ? 'arabic' : 'latin';
  return loaded ? { fontFamily: FONT[script][400], fontWeight: 'normal', fontSize: 17 } : { fontSize: 17 };
}
