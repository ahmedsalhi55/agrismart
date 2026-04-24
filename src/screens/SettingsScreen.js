import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card } from '../components/Card';
import { LanguageToggle } from '../components/LanguageToggle';
import { PrimaryButton } from '../components/PrimaryButton';
import { SectionHeader } from '../components/SectionHeader';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';

export function SettingsScreen() {
  const { language, updateLanguage, logout } = useApp();
  const align = language === 'ar' ? 'right' : 'left';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <SectionHeader title={t(language, 'settingsTitle')} align={align} />
        <Card>
          <Text style={styles.label}>{t(language, 'languageLabel')}</Text>
          <LanguageToggle language={language} onChange={updateLanguage} />
        </Card>
        <View style={styles.logoutSection}>
          <PrimaryButton
            title={t(language, 'logout')}
            onPress={logout}
            style={styles.logoutButton}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingVertical: layout.screenPadding,
    gap: spacing.md,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.sm,
  },
  logoutSection: {
    marginTop: spacing.lg,
  },
  logoutButton: {
    backgroundColor: colors.danger,
  },
});
