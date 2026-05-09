import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '../components/Card';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';

export function GuideDetailScreen({ route, navigation }) {
  const { guide } = route.params || {};
  const { language } = useApp();
  const insets = useSafeAreaInsets();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };

  if (!guide) {
    if (__DEV__) {
      console.warn('GuideDetailScreen: missing guide param');
    }
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea} edges={['bottom']}>
          <View style={styles.stackRoot}>
            <View style={styles.fallback}>
              <Text style={styles.fallbackTitle}>{t(language, 'guideNotFound')}</Text>
              <PrimaryButton title={t(language, 'goBack')} onPress={() => navigation.goBack()} />
            </View>
            <StackBackButton />
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={styles.stackRoot}>
          <ScrollView
            style={styles.container}
            contentContainerStyle={[styles.content, { paddingTop: stackBackContentPaddingTop(insets.top) }]}
          >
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
          <StackBackButton />
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  stackRoot: {
    flex: 1,
    position: 'relative',
    overflow: 'visible',
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: layout.screenPadding,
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
