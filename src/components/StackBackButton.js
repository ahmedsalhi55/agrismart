import { StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';

const HIT_SLOP = { top: 10, bottom: 10, left: 10, right: 10 };

/** Back control for stack-pushed screens (tabs use their own nav; no back on tab roots). */
export function StackBackButton() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { language } = useApp();
  const isRtl = language === 'ar';

  const positionStyle = isRtl
    ? { right: insets.right + 16, left: undefined }
    : { left: insets.left + 16, right: undefined };

  return (
    <TouchableOpacity
      onPress={() => navigation.goBack()}
      hitSlop={HIT_SLOP}
      style={[styles.button, positionStyle, { top: insets.top + 16 }]}
      accessibilityRole="button"
      accessibilityLabel={t(language, 'goBack')}
    >
      <Ionicons name={isRtl ? 'chevron-forward' : 'chevron-back'} size={24} color={colors.forest} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  // Paper disc: legible over forest windows, photos and ivory alike.
  button: {
    position: 'absolute',
    zIndex: 1000,
    elevation: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    shadowColor: colors.shadow,
    shadowOpacity: 1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
});
