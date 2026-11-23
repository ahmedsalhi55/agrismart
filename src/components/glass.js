/**
 * "Liquid glass" surface: a real backdrop blur, a tint so text on it stays
 * readable whatever scrolls underneath, a bright specular rim on the top edge and a
 * soft inner glow — the cues that make a flat panel read as a piece of glass.
 *
 * Blur per platform:
 *   iOS  — native UIVisualEffectView (cheap, GPU).
 *   web  — CSS backdrop-filter.
 *   Android — expo-blur's Dimezis BlurView, only where `androidBlur` is set (the tab
 *     bar). It re-blurs every frame under scrolling content, so small glass elements
 *     (chips, the moving tab bubble) use the tint alone: on a photo they look the same and
 *     cost nothing.
 */
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

const TINTS = {
  // ivory glass over paper or photos — dark ink on top
  light: { blur: 'light', fill: 'rgba(251, 248, 241, 0.62)', flat: 'rgba(251, 248, 241, 0.9)', rim: 'rgba(255, 255, 255, 0.85)', edge: 'rgba(21, 32, 26, 0.10)' },
  // clear glass: see-through, with just enough frost (42 % white) that dark labels
  // stay ≥ 4.5:1 even over the forest cards and photo scrims beneath
  clear: { blur: 'light', fill: 'rgba(255, 255, 255, 0.42)', flat: 'rgba(250, 248, 242, 0.82)', rim: 'rgba(255, 255, 255, 0)', edge: 'rgba(21, 32, 26, 0.12)' },
  // smoked bubble (active tab): ivory ink on top stays ≥ 4.5:1 even over ivory pages
  bubble: { blur: 'dark', fill: 'rgba(14, 36, 25, 0.64)', flat: 'rgba(14, 36, 25, 0.72)', rim: 'rgba(255, 255, 255, 0)', edge: 'rgba(255, 255, 255, 0.28)' },
  // smoked glass over photos — ivory ink on top
  dark: { blur: 'dark', fill: 'rgba(14, 36, 25, 0.34)', flat: 'rgba(14, 36, 25, 0.52)', rim: 'rgba(255, 255, 255, 0.38)', edge: 'rgba(255, 255, 255, 0.16)' },
};

export function Glass({ tint = 'light', intensity = 40, androidBlur = false, radius = 999, style, children, pointerEvents }) {
  const t = TINTS[tint] || TINTS.light;
  const blurOn = Platform.OS !== 'android' || androidBlur;
  return (
    <View pointerEvents={pointerEvents} style={[styles.shell, { borderRadius: radius, borderColor: t.edge }, style]}>
      {blurOn ? (
        <BlurView
          tint={t.blur}
          intensity={intensity}
          experimentalBlurMethod={androidBlur ? 'dimezisBlurView' : 'none'}
          blurReductionFactor={4}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: blurOn ? t.fill : t.flat }]} />
      {/* specular rim: light catching the top edge of the glass */}
      <View pointerEvents="none" style={[styles.rim, { borderRadius: radius, borderTopColor: t.rim, borderLeftColor: t.rim }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  rim: {
    ...StyleSheet.absoluteFillObject,
    borderTopWidth: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderColor: 'transparent',
    opacity: 0.9,
  },
});

/**
 * The light play on a curved piece of glass, drawn over a glass surface of known
 * size: a bright rim that is strongest top-left and bottom-right (light entering and
 * leaving), a sheen across the upper half, and a faint caustic along the bottom.
 * Sized in numbers (not percentages): an absolutely positioned <svg> on web keeps
 * its viewBox's shape otherwise.
 */
export function GlassSheen({ id, width, height, radius, strength = 1 }) {
  if (!width || !height) return null;
  const r = Math.min(radius, height / 2, width / 2);
  const a = (v) => String(Math.min(1, v * strength));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height }}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={a(0.95)} />
            <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity={a(0.18)} />
            <Stop offset="0.65" stopColor="#FFFFFF" stopOpacity={a(0.08)} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={a(0.7)} />
          </LinearGradient>
          <LinearGradient id={`${id}-sheen`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={a(0.28)} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id={`${id}-caustic`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={a(0.22)} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </LinearGradient>
        </Defs>
        {/* sheen: upper ~45 %, inset so it reads as a reflection inside the glass */}
        <Rect x={3} y={2} width={width - 6} height={height * 0.45} rx={Math.max(0, r - 3)} fill={`url(#${id}-sheen)`} />
        {/* caustic: light focused along the bottom inside edge */}
        <Rect x={r * 0.6} y={height - 5} width={Math.max(0, width - r * 1.2)} height={2} rx={1} fill={`url(#${id}-caustic)`} />
        {/* rim */}
        <Rect x={0.75} y={0.75} width={width - 1.5} height={height - 1.5} rx={r - 0.75} fill="none" stroke={`url(#${id}-rim)`} strokeWidth={1.5} />
      </Svg>
    </View>
  );
}
