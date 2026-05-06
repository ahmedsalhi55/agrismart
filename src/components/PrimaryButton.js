import { Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '../theme/colors';
import { radius, spacing } from '../theme/spacing';

export function PrimaryButton({ title, onPress, disabled, style, variant }) {
  const outline = variant === 'outline';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        outline && styles.buttonOutline,
        disabled && styles.disabled,
        outline && disabled && styles.disabledOutline,
        pressed && !disabled && styles.pressed,
        style,
      ]}
    >
      <Text style={[styles.label, outline && styles.labelOutline, outline && disabled && styles.labelOutlineDisabled]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: colors.primary,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.shadow,
    shadowOpacity: 1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  buttonOutline: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.primary,
    shadowOpacity: 0,
    elevation: 0,
  },
  pressed: {
    opacity: 0.9,
  },
  disabled: {
    backgroundColor: '#9AA69A',
  },
  disabledOutline: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
  },
  label: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  labelOutline: {
    color: colors.primary,
  },
  labelOutlineDisabled: {
    color: colors.textMuted,
  },
});
