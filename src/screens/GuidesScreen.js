import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '../components/Card';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { typeStyle } from '../theme/type';

export function GuidesScreen({ navigation }) {
  const { language, guides } = useApp();
  const insets = useSafeAreaInsets();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };

  return (
    <ScreenBackground>
      <SafeAreaView edges={['bottom']} style={styles.safeArea}>
        {/* Guides are now opened from My Farm / Diagnose (a pushed screen, not a tab). */}
        <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: stackBackContentPaddingTop(insets.top) }]}>
        <SectionHeader title={t(language, 'guidesTitle')} subtitle={t(language, 'guidesSubtitle')} align={align} />
        {guides.map((guide) => (
          <TouchableOpacity key={guide.id} onPress={() => navigation.navigate('GuideDetail', { guide })}>
            <Card style={styles.card}>
              <Text style={[typeStyle('heading', language), styles.title, textAlignStyle]}>
                {guide.name?.[language] || guide.name?.fr}
              </Text>
              <Text style={[typeStyle('small', language), styles.summary, textAlignStyle]}>
                {guide.summary?.[language] || guide.summary?.fr}
              </Text>
              <Text style={[typeStyle('label', language), styles.offline, textAlignStyle]}>{t(language, 'offlineNote')}</Text>
            </Card>
          </TouchableOpacity>
        ))}
        </ScrollView>
        <StackBackButton />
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
    color: colors.text,
  },
  summary: {
    color: colors.textMuted,
  },
  offline: {
    color: colors.primary,
    marginTop: spacing.xs,
  },
});
