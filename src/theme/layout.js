import { spacing } from './spacing';

/**
 * The Today header logo is `assets/logo-on-dark.png`: `assets/logo.png` cropped to
 * its visible mark (source box x 128–358, y 127–338 of 500×500) with the wordmark
 * recoloured ivory so "AgriSmart" reads on the photo. The splash flies the full
 * `logo.png` (with its padding) and must land with its mark exactly on the header's.
 */
const LOGO_SRC = 500; // logo.png is 500×500
const CROP = { x: 128, y: 127, w: 231, h: 212 };

export const layout = {
  maxContentWidth: 720,
  screenPadding: spacing.lg,
  // Today header geometry — shared with SplashAnimationScreen through
  // `headerLogoTarget()`; change them together.
  headerTop: spacing.sm, // gap below the status bar
  headerRowH: 58, // fixed: greeting (34) + place (23) fit; the logo is centred in it
  headerLogoH: 56, // wordmark ≈ 11 px tall at this size — legible
  headerLogoW: Math.round((56 * CROP.w) / CROP.h),
  // Minimum touch target (Android guideline is 48dp); used for every tappable row.
  touchTarget: 52,
};

/**
 * Where the Today header logo sits on screen. Returns the cropped header logo's
 * centre (cx, cy) and, for the splash, the size and centre the full padded
 * `logo.png` must have for its mark to coincide with it.
 */
export function headerLogoTarget({ width, insetsTop, rtl }) {
  const contentWidth = Math.min(width, layout.maxContentWidth);
  const contentLeft = (width - contentWidth) / 2;
  const w = layout.headerLogoW;
  const left = rtl ? contentLeft + contentWidth - layout.screenPadding - w : contentLeft + layout.screenPadding;
  const cx = left + w / 2;
  const cy = insetsTop + layout.headerTop + layout.headerRowH / 2;
  const k = layout.headerLogoH / CROP.h; // screen px per source px
  return {
    cx,
    cy,
    fullSize: LOGO_SRC * k,
    // the crop's centre is off the full image's centre; shift the full image back
    fullCx: cx + (LOGO_SRC / 2 - (CROP.x + CROP.w / 2)) * k,
    fullCy: cy + (LOGO_SRC / 2 - (CROP.y + CROP.h / 2)) * k,
  };
}
