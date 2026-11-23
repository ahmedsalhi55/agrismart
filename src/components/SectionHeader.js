import { StyleSheet, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { spacing } from '../theme/spacing';
import { T } from './agri';

/**
 * Screen heading for the account and settings screens. Reads the language itself —
 * some callers never passed `align`, so their Arabic titles sat left-aligned.
 */
export function SectionHeader({ title, subtitle }) {
  const { language } = useApp();
  return (
    <View style={styles.container}>
      <T language={language} variant="title" accessibilityRole="header">
        {title}
      </T>
      {subtitle ? (
        <T language={language} variant="small" style={{ marginTop: spacing.xs }}>
          {subtitle}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: spacing.md },
});
