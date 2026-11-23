import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';

/**
 * On/off switch drawn the same on Android, iOS and web, in the app's colours.
 *
 * React Native's Switch ignores thumbColor on web (its "on" thumb is a teal dot) and
 * places the thumb with physical left/right, so under the Arabic RTL direction it
 * slid out of its track onto the text. Here the thumb sits at the start of a flex row,
 * which follows the screen's direction, and slides toward the end: right in French,
 * left in Arabic, like a native switch in each.
 *
 * Off: outlined track and a muted thumb (both ≥3:1 on paper). On: forest track,
 * paper thumb.
 */
const TRACK_W = 52;
const TRACK_H = 32;
const BORDER = 2;
const THUMB = 22;
const TRAVEL = TRACK_W - 2 * BORDER - THUMB - 6; // 3 px inset at each end

export default function Toggle({ value, onValueChange, language, accessibilityLabel, disabled = false }) {
  const pos = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(pos, { toValue: value ? 1 : 0, duration: 160, useNativeDriver: true }).start();
  }, [value, pos]);

  const sign = language === 'ar' ? -1 : 1;
  const translateX = pos.interpolate({ inputRange: [0, 1], outputRange: [0, sign * TRAVEL] });

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: !!value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange?.(!value)}
      hitSlop={10}
      style={[styles.track, value ? styles.trackOn : styles.trackOff, disabled && styles.disabled]}
    >
      <Animated.View style={[styles.thumb, value ? styles.thumbOn : styles.thumbOff, { transform: [{ translateX }] }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    borderWidth: BORDER,
    paddingHorizontal: 3,
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  trackOff: { backgroundColor: colors.surfaceAlt, borderColor: colors.textMuted },
  trackOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  thumb: { width: THUMB, height: THUMB, borderRadius: THUMB / 2 },
  thumbOff: { backgroundColor: colors.textMuted },
  thumbOn: { backgroundColor: colors.surface },
  disabled: { opacity: 0.5 },
});
