/**
 * "Organic Intelligence" signature elements:
 *   Contours  — topographic lines (land + measurement), drawn procedurally.
 *   FieldWindow — full-bleed panel: a real photo, or forest + contours.
 *   Sheet     — ivory content surface that rises over a window (real layering).
 *
 * useReduceMotion() exposes the system "reduce motion" setting to the app's
 * animations. No rendering library is involved.
 */
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Image, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme/colors';

// ---------------------------------------------------------------- motion preference

export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => alive && setReduce(Boolean(v)))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => setReduce(Boolean(v)));
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);
  return reduce;
}

// ---------------------------------------------------------------- contours

/** Deterministic pseudo-random so the "terrain" is identical on every launch. */
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function contourPaths({ width, height, rings, seed }) {
  const rnd = seeded(seed);
  const centres = [
    [width * 0.78, height * 0.28],
    [width * 0.18, height * 0.92],
  ];
  const out = [];
  centres.forEach(([cx, cy], ci) => {
    const ph1 = rnd() * Math.PI * 2;
    const ph2 = rnd() * Math.PI * 2;
    for (let r = 1; r <= rings; r += 1) {
      const R = (r / rings) * Math.max(width, height) * (ci === 0 ? 0.62 : 0.5);
      const pts = [];
      for (let i = 0; i <= 64; i += 1) {
        const t = (i / 64) * Math.PI * 2;
        const k = 1 + 0.08 * Math.sin(3 * t + ph1 + r * 0.35) + 0.05 * Math.sin(5 * t + ph2 - r * 0.2);
        pts.push(`${(cx + Math.cos(t) * R * k).toFixed(1)},${(cy + Math.sin(t) * R * k * 0.82).toFixed(1)}`);
      }
      out.push(`M${pts.join(' L')} Z`);
    }
  });
  return out;
}

export function Contours({ color = colors.forestLine, rings = 9, seed = 7, style }) {
  const paths = useMemo(() => contourPaths({ width: 400, height: 300, rings, seed }), [rings, seed]);
  return (
    <Svg style={[StyleSheet.absoluteFill, style]} viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" pointerEvents="none">
      {paths.map((d, i) => (
        <Path key={i} d={d} stroke={color} strokeWidth={1} fill="none" />
      ))}
    </Svg>
  );
}

// ---------------------------------------------------------------- field window

/**
 * Forest-tinted scrim so overlaid text stays readable over real photos, which are
 * busy and bright (sunlit rock, sky). Darkest at the bottom, where most text sits,
 * but never clear at the top — small labels live there too.
 */
function Scrim({ strength = 0.85, top = 0.42, mid }) {
  return (
    // Svg sized 100 % inside a positioned View: an absolutely positioned <svg> on web
    // takes its viewBox's square shape instead of stretching to left/right/top/bottom.
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <Svg width="100%" height="100%" viewBox="0 0 10 10" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.forestDeep} stopOpacity={String(top)} />
          <Stop offset="0.5" stopColor={colors.forestDeep} stopOpacity={String(mid ?? strength * 0.66)} />
          <Stop offset="1" stopColor={colors.forestDeep} stopOpacity={String(strength)} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="10" height="10" fill="url(#scrim)" />
    </Svg>
    </View>
  );
}

/**
 * Full-bleed, image-led panel. With a photo: photo + scrim. Without: forest with
 * contour lines. Children are laid over it.
 */
/**
 * Focal-point "cover": scale the photo to fill the window, then shift it so the
 * subject (focusX/focusY) stays in view instead of always cropping to the centre.
 */
function FocusedPhoto({ photo, width, height, onError }) {
  if (!width) return null;
  const windowAspect = width / height;
  let w;
  let h;
  if (photo.aspect > windowAspect) {
    h = height;
    w = height * photo.aspect;
  } else {
    w = width;
    h = width / photo.aspect;
  }
  const left = -(w - width) * (photo.focusX ?? 0.5);
  const top = -(h - height) * (photo.focusY ?? 0.5);
  return (
    <Image
      source={photo.source}
      style={{ position: 'absolute', width: w, height: h, left, top }}
      resizeMode="cover"
      accessible={false}
      onError={onError}
    />
  );
}

/**
 * @param photo — a PHOTOS entry ({ source, aspect, focusX, focusY }) for focal
 *   cropping, or a plain image source (e.g. the farmer's own photo) for centred cover.
 */
export function FieldWindow({ photo, height = 300, children, style, seed = 7, onPhotoError, plain = false, light = false }) {
  const [width, setWidth] = useState(0);
  const focal = photo && photo.source && photo.aspect;
  return (
    <View style={[styles.window, { height }, style]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {photo ? (
        <>
          {focal ? (
            <FocusedPhoto photo={photo} width={width} height={height} onError={onPhotoError} />
          ) : (
            // explicit size: on web a bundled image otherwise keeps its own pixel size
            <Image
              source={photo}
              style={[StyleSheet.absoluteFill, width ? { width, height } : null]}
              resizeMode="cover"
              accessible={false}
              onError={onPhotoError}
            />
          )}
          {/* light: imagery that must stay readable (satellite) — only the text band darkens */}
          {light ? <Scrim top={0.08} mid={0.12} strength={0.78} /> : <Scrim />}
        </>
      ) : (
        <>
          {/* forest + contours: the design without a photo (Diagnose, Result) and the
              fallback if a photo fails to load */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.forest }]} />
          {/* plain: the panel carries its own drawing (map, viewfinder) */}
          {plain ? null : <Contours seed={seed} />}
        </>
      )}
      {children}
    </View>
  );
}

/** Ivory surface that overlaps the window above it. */
export function Sheet({ children, style, overlap = 28 }) {
  return <View style={[styles.sheet, { marginTop: -overlap }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  window: { width: '100%', overflow: 'hidden', backgroundColor: colors.forest },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 22,
    shadowColor: colors.shadow,
    shadowOpacity: 1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -6 },
    elevation: 8,
  },
});
