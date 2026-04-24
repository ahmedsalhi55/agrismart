import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';

export function SectionHeader({ title, subtitle, align = 'left' }) {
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
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    marginTop: spacing.xs,
    fontSize: 14,
    color: colors.textMuted,
  },
});
