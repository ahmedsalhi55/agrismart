import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';

export function EmptyState({ title, subtitle, align = 'center' }) {
  const writingDirection = align === 'right' ? 'rtl' : 'ltr';
  return (
    <View style={styles.container}>
      <Text style={[styles.title, { textAlign: align, writingDirection }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.subtitle, { textAlign: align, writingDirection }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    marginTop: spacing.xs,
    fontSize: 13,
    color: colors.textMuted,
  },
});
