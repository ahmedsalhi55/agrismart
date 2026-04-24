import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card } from '../components/Card';
import { PrimaryButton } from '../components/PrimaryButton';
import { SectionHeader } from '../components/SectionHeader';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';

export function GuideDetailScreen({ route, navigation }) {
  const { guide } = route.params || {};
  const { language } = useApp();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };

  if (!guide) {
    if (__DEV__) {
      console.warn('GuideDetailScreen: missing guide param');
    }
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.fallback}>
          <Text style={styles.fallbackTitle}>{t(language, 'guideNotFound')}</Text>
          <PrimaryButton title={t(language, 'goBack')} onPress={() => navigation.goBack()} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <SectionHeader title={guide.name?.[language] || guide.name?.fr} align={align} />
      {guide.sections?.map((section) => (
        <Card key={section.key} style={styles.card}>
          <Text style={[styles.sectionTitle, textAlignStyle]}>
            {section.title?.[language] || section.title?.fr}
          </Text>
          <Text style={[styles.sectionBody, textAlignStyle]}>
            {section.content?.[language] || section.content?.fr}
          </Text>
        </Card>
      ))}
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
  card: {
    gap: spacing.xs,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  sectionBody: {
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
  },
  fallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
    gap: spacing.lg,
  },
  fallbackTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textMuted,
  },
});
