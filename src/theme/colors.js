/**
 * "Organic Intelligence" palette — deep forest, warm ivory paper, and lime used
 * sparingly for live signals only (the current focus, active state, scan line).
 *
 * Lime is never text on ivory (too little contrast); it appears as a fill or a mark,
 * with forest ink on top, or as text on forest. Every text colour was measured
 * against its surfaces (WCAG AA, >= 4.5:1) — see the vault decision record.
 *
 * Legacy keys (primary, accent, beige, …) are kept and remapped so screens written
 * against earlier palettes restyle automatically.
 */
export const colors = {
  // forest — immersive surfaces and primary actions
  forestDeep: '#0E2419',
  forest: '#173A28',
  forestMid: '#24503A',
  forestLine: 'rgba(214, 232, 200, 0.16)', // contour lines on forest

  // paper — content surfaces
  background: '#F4EFE3', // ivory
  surface: '#FBF8F1', // paper
  surfaceAlt: '#EDE6D5',
  beige: '#E9E0CA',
  border: '#D5CAB1',
  hairline: '#E3DAC6',

  // ink
  text: '#15201A',
  textMuted: '#585F53',
  textOnDark: '#F6F1E6',
  textOnDarkMuted: '#B9C7B3',

  // signal
  lime: '#C6E05C',
  limeSoft: '#EDF4CF',

  // brand roles
  primary: '#1F4A33',
  primaryDark: '#173A28',
  primarySoft: '#E2EAD9',
  accent: '#8C4A22', // clay — attention and safety, never decoration
  accentSoft: '#F3E3D4',

  // meaning
  water: '#1C6585',
  waterOnDark: '#9FD0E6', // rain on the forest/photo window
  waterSoft: '#DCEAF0',
  heat: '#A63D0F',
  frost: '#2F628A',
  success: '#2F6A34',
  warning: '#7B5508',
  warningSoft: '#F3E8C5',
  danger: '#9E2B1E',
  dangerSoft: '#F5DBD4',

  shadow: 'rgba(14, 36, 25, 0.14)',
};

/** 0 info · 1 watch · 2 act · 3 urgent — matches engine.js severities. */
/**
 * NDVI legend for satellite pictures: the same red→yellow→green scale (RdYlGn,
 * −0.1 → 0.8) that Planetary Computer uses to render them. Data colours, not decoration.
 */
export const ndviScale = ['#d73027', '#fc8d59', '#fee08b', '#d9ef8b', '#91cf60', '#1a9850'];

export const severityColors = [
  { fg: colors.primary, bg: colors.primarySoft, icon: 'information-circle' },
  { fg: colors.warning, bg: colors.warningSoft, icon: 'eye' },
  { fg: colors.accent, bg: colors.accentSoft, icon: 'alert-circle' },
  { fg: colors.danger, bg: colors.dangerSoft, icon: 'warning' },
];
