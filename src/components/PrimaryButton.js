import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { scriptOf, typeStyle } from '../theme/type';

/**
 * variant:
 *   'accent'  — the one action that matters on a screen: deep forest, lime icon.
 *   'primary' — secondary filled action: forest.
 *   'lime'    — only on dark forest surfaces.
 *   'outline' — bordered.
 *   'quiet'   — text-only.
 *   'danger'  — bordered in red: actions that erase data (always behind a confirmation).
 *   'dangerFill' — the red button inside that confirmation.
 */
export function PrimaryButton({ title, onPress, disabled, style, variant = 'primary', icon, busy, accessibilityHint, language }) {
  const v = VARIANTS[variant] || VARIANTS.primary;
  const inactive = disabled || busy;
  const filled = variant === 'primary' || variant === 'accent' || variant === 'lime' || variant === 'dangerFill';
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.button,
        v.button,
        inactive && (filled ? styles.disabled : styles.disabledOutline),
        pressed && !inactive && styles.pressed,
        style,
      ]}
    >
      <View style={styles.row}>
        {busy ? <ActivityIndicator color={v.fg} size="small" /> : null}
        {!busy && icon ? <Ionicons name={icon} size={20} color={inactive && !filled ? colors.textMuted : v.icon} /> : null}
        <Text style={[typeStyle('button', language || scriptOf(title)), styles.label, { color: inactive && !filled ? colors.textMuted : v.fg }]}>{title}</Text>
      </View>
    </Pressable>
  );
}

const VARIANTS = {
  accent: { button: { backgroundColor: colors.forestDeep }, fg: colors.textOnDark, icon: colors.lime },
  primary: { button: { backgroundColor: colors.forestMid }, fg: colors.textOnDark, icon: colors.textOnDark },
  lime: { button: { backgroundColor: colors.lime }, fg: colors.forestDeep, icon: colors.forestDeep },
  outline: { button: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.forestMid }, fg: colors.primary, icon: colors.primary },
  quiet: { button: { backgroundColor: 'transparent' }, fg: colors.primary, icon: colors.primary },
  danger: { button: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.danger }, fg: colors.danger, icon: colors.danger },
  dangerFill: { button: { backgroundColor: colors.danger }, fg: colors.textOnDark, icon: colors.textOnDark },
};

const styles = StyleSheet.create({
  button: {
    minHeight: layout.touchTarget,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },
  disabled: { backgroundColor: '#8A9184' },
  disabledOutline: { borderColor: colors.border },
  label: {},
});
