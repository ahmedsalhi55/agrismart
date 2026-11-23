import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors } from '../theme/colors';
import { useReduceMotion } from './organic';

/**
 * A camera viewfinder for the Diagnose header: corner marks, a centre cross and a
 * slow lime scan line over the upper half, clear of the title (still when the phone
 * asks for reduced motion). It says what
 * this screen is for — framing one leaf — without a picture of a plant.
 *
 * Children sit inside the frame, at the bottom. `bottom` leaves room for the Sheet
 * that overlaps the panel.
 */
const ARM = 24;
const LINE = 2.5;

export function Viewfinder({ children, inset = 18, top = 18, bottom = 46 }) {
  const reduce = useReduceMotion();
  const [h, setH] = useState(0);
  const y = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce || !h) return undefined;
    const ease = Easing.inOut(Easing.quad);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(y, { toValue: 1, duration: 2800, easing: ease, useNativeDriver: true }),
        Animated.timing(y, { toValue: 0, duration: 2800, easing: ease, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, h, y]);

  return (
    <View style={[StyleSheet.absoluteFill, { paddingHorizontal: inset, paddingTop: top, paddingBottom: bottom }]}>
      <View style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={[styles.corner, { top: 0, left: 0, borderTopWidth: LINE, borderLeftWidth: LINE, borderTopLeftRadius: 6 }]} />
          <View style={[styles.corner, { top: 0, right: 0, borderTopWidth: LINE, borderRightWidth: LINE, borderTopRightRadius: 6 }]} />
          <View style={[styles.corner, { bottom: 0, left: 0, borderBottomWidth: LINE, borderLeftWidth: LINE, borderBottomLeftRadius: 6 }]} />
          <View style={[styles.corner, { bottom: 0, right: 0, borderBottomWidth: LINE, borderRightWidth: LINE, borderBottomRightRadius: 6 }]} />
          <View style={styles.crossH} />
          <View style={styles.crossV} />
          {h && !reduce ? (
            <Animated.View style={[styles.scan, { transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [8, Math.max(12, h * 0.5)] }) }] }]} />
          ) : null}
        </View>
        <View style={styles.content}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', width: ARM, height: ARM, borderColor: colors.lime },
  crossH: { position: 'absolute', top: '50%', left: '50%', width: 16, height: 1.5, marginLeft: -8, marginTop: -0.75, backgroundColor: colors.textOnDarkMuted, opacity: 0.6 },
  crossV: { position: 'absolute', top: '50%', left: '50%', width: 1.5, height: 16, marginLeft: -0.75, marginTop: -8, backgroundColor: colors.textOnDarkMuted, opacity: 0.6 },
  scan: { position: 'absolute', left: 10, right: 10, top: 0, height: 1.5, borderRadius: 1, backgroundColor: colors.lime, opacity: 0.55 },
  content: { flex: 1, justifyContent: 'flex-end', padding: 14, gap: 2 },
});
