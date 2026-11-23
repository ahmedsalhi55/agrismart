import { StyleSheet, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { isRTL } from '../i18n/strings';
import { colors } from '../theme/colors';

/**
 * Global screen root: ivory paper, and the layout direction for the current language.
 * Setting `direction` here mirrors every flex row below it for Arabic without
 * restarting the app (I18nManager.forceRTL would need a reload). Physical
 * `left`/`right` offsets are not mirrored — use `start`/`end` for those.
 * Depth comes from FieldWindow + Sheet, not from a background gradient.
 */
export function ScreenBackground({ children, style }) {
  const { language } = useApp();
  return <View style={[styles.root, { direction: isRTL(language) ? 'rtl' : 'ltr' }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
});
