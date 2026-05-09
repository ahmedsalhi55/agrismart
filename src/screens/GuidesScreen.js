import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Card } from '../components/Card';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';

export function GuidesScreen({ navigation }) {
  const { language, guides } = useApp();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <SectionHeader title={t(language, 'guidesTitle')} subtitle={t(language, 'guidesSubtitle')} align={align} />
        {guides.map((guide) => (
          <TouchableOpacity key={guide.id} onPress={() => navigation.navigate('GuideDetail', { guide })}>
            <Card style={styles.card}>
              <Text style={[styles.title, textAlignStyle]}>
                {guide.name?.[language] || guide.name?.fr}
              </Text>
              <Text style={[styles.summary, textAlignStyle]}>
                {guide.summary?.[language] || guide.summary?.fr}
              </Text>
              <Text style={[styles.offline, textAlignStyle]}>{t(language, 'offlineNote')}</Text>
            </Card>
          </TouchableOpacity>
        ))}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingVertical: layout.screenPadding,
    gap: spacing.md,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  card: {
    gap: spacing.xs,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  summary: {
    fontSize: 13,
    color: colors.textMuted,
  },
  offline: {
    fontSize: 12,
    color: colors.primary,
    marginTop: spacing.xs,
  },
});
