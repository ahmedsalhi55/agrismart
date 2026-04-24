import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';
import { radius, spacing } from '../theme/spacing';

export function LanguageToggle({ language, onChange }) {
  return (
    <View style={styles.container}>
      {['ar', 'fr'].map((code) => {
        const isActive = code === language;
        return (
          <Pressable
            key={code}
            onPress={() => onChange(code)}
            style={[styles.option, isActive && styles.active]}
          >
            <Text style={[styles.label, isActive && styles.activeLabel]}>
              {code === 'ar' ? 'العربية' : 'Français'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: radius.md,
    padding: 4,
  },
  option: {
    flex: 1,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  active: {
    backgroundColor: colors.surface,
    shadowColor: colors.shadow,
    shadowOpacity: 1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  activeLabel: {
    color: colors.text,
  },
});
