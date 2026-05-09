import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme/colors';

/**
 * Vertical sage→cream gradient used as the global app background.
 * Wrap a screen with this so its SafeAreaView / ScrollView render on top.
 *
 * The gradient is rendered with `preserveAspectRatio="none"` and stretches to
 * fill any screen size, and `pointerEvents="none"` so it never blocks taps.
 */
export function ScreenBackground({ children, style }) {
  const rawId = useId();
  const gradId = `bg-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View style={[styles.root, style]}>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        pointerEvents="none"
      >
        <Defs>
          <SvgLinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#9CC58A" stopOpacity="1" />
            <Stop offset="0.45" stopColor="#D6E8C7" stopOpacity="1" />
            <Stop offset="1" stopColor="#F3F7F2" stopOpacity="1" />
          </SvgLinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradId})`} />
      </Svg>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
