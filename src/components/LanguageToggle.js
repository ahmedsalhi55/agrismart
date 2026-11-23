import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';
import { typeStyle } from '../theme/type';

export function LanguageToggle({ language, onChange }) {
  return (
    <View style={styles.container} accessibilityRole="radiogroup">
      {['ar', 'fr'].map((code) => {
        const isActive = code === language;
        return (
          <Pressable
            key={code}
            onPress={() => onChange(code)}
            accessibilityRole="radio"
            accessibilityState={{ selected: isActive }}
            style={[styles.option, isActive && styles.active]}
          >
            <Text style={[typeStyle('button', code), styles.label, isActive && styles.activeLabel]}>{code === 'ar' ? 'العربية' : 'Français'}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    padding: 4,
  },
  option: {
    flex: 1,
    minHeight: layout.touchTarget - 8,
    justifyContent: 'center',
    borderRadius: radius.sm - 4,
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  active: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  // Each name in its own script's font (Plex Sans Arabic covers both).
  label: { color: colors.textMuted },
  activeLabel: { color: colors.text },
});
