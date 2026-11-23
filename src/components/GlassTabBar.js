/**
 * Floating liquid-glass tab bar.
 *
 * A clear glass pill hovers over the content: lightly frosted, with a bright rim and
 * an inner sheen (`GlassSheen`), so it reads as a curved piece of glass rather than
 * a panel. The active tab sits in a glass *bubble* — smoked so its white icon and
 * label stay readable over ivory pages and photos alike (≥ 4.5:1). It sits exactly
 * inside the bar: the same inset (PAD) on every side and corners concentric with the
 * bar's, and it is clipped to the bar so even its wobble never pokes out. When you
 * change tab it springs across (no overshoot past the target), stretching wide and
 * squashing flat as it travels, then settles. Transform-only on the native driver: 60 fps even
 * while a screen is busy.
 *
 * Tab screens must leave room at the bottom: `useTabBarSpace()`.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass, GlassSheen } from './glass';
import { useReduceMotion } from './organic';
import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { typeStyle } from '../theme/type';

const BAR_H = 64;
const PAD = 4; // bubble inset from the bar's edge, on every side
const LENS_H = BAR_H - PAD * 2;
const MAX_W = 520;

const bottomGap = (insets) => Math.max(insets.bottom, 10) + 6;

// Labels stay inside their bubble: a small inset from its rounded ends, and a slightly
// smaller size when a long word ("Aujourd'hui") would not fit — on narrow phones or with
// the phone's larger-text setting. Phones shrink it natively (adjustsFontSizeToFit);
// the web has no such prop, so there the label is measured and sized to fit.
const LABEL_INSET = 5;
const MIN_LABEL_SCALE = 0.75;
let measureCtx = null;
function webTextWidth(label, cap) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
  if (!measureCtx) return null;
  measureCtx.font = `${cap.fontWeight || 500} ${cap.fontSize}px ${cap.fontFamily || 'sans-serif'}`;
  return measureCtx.measureText(String(label)).width;
}
function labelSize(label, cap, avail) {
  const base = cap.fontSize;
  const w = webTextWidth(label, cap);
  if (w == null || !avail || w <= avail) return base;
  return Math.max(base * MIN_LABEL_SCALE, (avail / w) * base * 0.97);
}

/** Bottom padding a tab screen needs so its last content clears the floating bar. */
export function useTabBarSpace() {
  const insets = useSafeAreaInsets();
  return BAR_H + bottomGap(insets) + spacing.md;
}

/**
 * @param icons  { [routeName]: ioniconBase } — filled when active, `-outline` otherwise;
 *               or 'mci:<name>' for a Material Community icon (Ionicons has no satellite).
 * @param language  'ar' mirrors the order (start = right).
 */
export function GlassTabBar({ state, descriptors, navigation, icons, language }) {
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const { width: screenW } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const n = state.routes.length;
  const rtl = language === 'ar';
  const slot = (i) => (rtl ? n - 1 - i : i); // visual slot, physical left → right
  const tabW = width ? (width - PAD * 2) / n : 0;
  const lensW = tabW; // exactly one tab slot wide

  const x = useRef(new Animated.Value(0)).current;
  const stretch = useRef(new Animated.Value(1)).current;
  const placed = useRef(false);

  const lensLeft = (i) => PAD + slot(i) * tabW;

  useEffect(() => {
    if (!tabW) return;
    const to = lensLeft(state.index);
    if (!placed.current || reduce) {
      x.setValue(to);
      placed.current = true;
      return;
    }
    Animated.parallel([
      // overshootClamping: the bubble never travels past its slot (or the bar's end).
      Animated.spring(x, { toValue: to, damping: 18, stiffness: 200, mass: 0.9, overshootClamping: true, useNativeDriver: true }),
      Animated.sequence([
        Animated.timing(stretch, { toValue: 1.18, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.spring(stretch, { toValue: 1, damping: 10, stiffness: 190, useNativeDriver: true }),
      ]),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.index, tabW, lensW, rtl, reduce]);

  // Liquid: wider while moving, and flatter by about the same volume.
  const scaleY = stretch.interpolate({ inputRange: [0.8, 1, 1.18], outputRange: [1.06, 1, 0.9] });

  const order = state.routes.map((r, i) => i);
  if (rtl) order.reverse();

  return (
    <View
      pointerEvents="box-none"
      // narrow phones: less side margin, so each tab gets the room it needs
      style={[styles.wrap, { bottom: bottomGap(insets) }, screenW < 360 && { left: spacing.xs, right: spacing.xs }]}
    >
      <View style={styles.bar} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <View style={styles.shadow} pointerEvents="none" />
        <Glass tint="clear" androidBlur intensity={28} radius={BAR_H / 2} style={StyleSheet.absoluteFill} />
        <GlassSheen id="tabbar" width={width} height={BAR_H} radius={BAR_H / 2} />

        {lensW ? (
          // Clipped to the bar's own shape, so the moving bubble stays inside it.
          <View pointerEvents="none" style={styles.lensClip}>
            <Animated.View style={[styles.lens, { width: lensW, transform: [{ translateX: x }, { scaleX: stretch }, { scaleY }] }]}>
              <Glass tint="bubble" intensity={22} radius={LENS_H / 2} style={StyleSheet.absoluteFill} />
              <GlassSheen id="tablens" width={lensW} height={LENS_H} radius={LENS_H / 2} strength={1.15} />
            </Animated.View>
          </View>
        ) : null}

        {/* `direction` inline: react-native-web drops it from StyleSheet.create in dev. */}
        <View style={[styles.row, { direction: 'ltr' }]}>
          {order.map((i) => {
            const route = state.routes[i];
            const { options } = descriptors[route.key];
            const focused = state.index === i;
            const label = options.title ?? route.name;
            const base = icons[route.name] || 'ellipse';
            const ink = focused ? colors.textOnDark : colors.text;
            const cap = typeStyle('caption', language);
            const fontSize = labelSize(label, cap, lensW - LABEL_INSET * 2);
            const onPress = () => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
            };
            const onLongPress = () => navigation.emit({ type: 'tabLongPress', target: route.key });
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                onLongPress={onLongPress}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                style={({ pressed }) => [styles.tab, pressed && !focused && { transform: [{ scale: 0.9 }] }]}
              >
                {base.startsWith('mci:') ? (
                  <MaterialCommunityIcons name={base.slice(4)} size={focused ? 24 : 22} color={ink} style={focused ? styles.inkShadow : null} />
                ) : (
                  <Ionicons name={focused ? base : `${base}-outline`} size={focused ? 24 : 22} color={ink} style={focused ? styles.inkShadow : null} />
                )}
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={MIN_LABEL_SCALE}
                  maxFontSizeMultiplier={1.15}
                  style={[cap, styles.label, { width: Math.max(0, lensW - LABEL_INSET * 2), fontSize, color: ink }, focused && styles.inkShadow]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.md, right: spacing.md, alignItems: 'center' },
  bar: { width: '100%', maxWidth: MAX_W, height: BAR_H },
  // iOS/web drop shadow on an invisible pill behind the glass. No Android `elevation`:
  // it needs an opaque background and would show as a dark band through the glass.
  shadow: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: BAR_H / 2,
    shadowColor: '#0E2419',
    shadowOpacity: Platform.OS === 'android' ? 0 : 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  lensClip: { ...StyleSheet.absoluteFillObject, borderRadius: BAR_H / 2, overflow: 'hidden' },
  // left 0 + translateX(PAD + slot × tabW); top PAD; radius concentric with the bar.
  lens: { position: 'absolute', left: 0, top: PAD, height: LENS_H },
  row: { ...StyleSheet.absoluteFillObject, flexDirection: 'row', paddingHorizontal: PAD },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1 },
  label: { textAlign: 'center' },
  inkShadow: { textShadowColor: 'rgba(0, 0, 0, 0.35)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
});
