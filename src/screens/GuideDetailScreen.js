import { useCallback, useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { T } from '../components/agri';
import { SpokenBlock, VoiceDock, blockSentences } from '../components/voice';
import { useApp } from '../context/AppContext';
import * as voice from '../services/voice';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';

/**
 * A crop guide, readable and listenable: "listen to the whole guide" reads every
 * section in turn with the current sentence highlighted; each section's speaker
 * starts from there. Same player as Today, in both languages.
 */
export function GuideDetailScreen({ route, navigation }) {
  const { guide } = route.params || {};
  const { language } = useApp();
  const insets = useSafeAreaInsets();
  const v = voice.useVoice();

  const sections = useMemo(
    () =>
      (guide?.sections || []).map((s) => ({
        key: s.key,
        title: s.title?.[language] || s.title?.fr || '',
        body: s.content?.[language] || s.content?.fr || '',
      })),
    [guide, language]
  );
  const spoken = useMemo(() => sections.map((s) => blockSentences(s.title, s.body)), [sections]);
  const key = `guide:${guide?.id ?? 'x'}:${language}`;
  const mine = v.key === key && v.status !== 'idle';
  const playing = mine && (v.status === 'playing' || v.status === 'loading');

  useEffect(() => () => voice.stop(key), [key]);
  useFocusEffect(useCallback(() => () => voice.stopPrefix('guide:'), []));

  if (!guide) {
    if (__DEV__) {
      console.warn('GuideDetailScreen: missing guide param');
    }
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea} edges={['bottom']}>
          <View style={styles.stackRoot}>
            <View style={styles.fallback}>
              <T language={language} variant="heading" style={{ color: colors.textMuted, textAlign: 'center' }}>
                {t(language, 'guideNotFound')}
              </T>
              <PrimaryButton title={t(language, 'goBack')} onPress={() => navigation.goBack()} />
            </View>
            <StackBackButton />
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  const listenAll = () => {
    if (playing) voice.pause();
    else if (mine && v.status === 'paused') voice.resume();
    else voice.play(key, language, spoken);
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={styles.stackRoot}>
          <ScrollView
            style={styles.container}
            contentContainerStyle={[styles.content, { paddingTop: stackBackContentPaddingTop(insets.top), paddingBottom: mine ? 170 : layout.screenPadding }]}
          >
            <SectionHeader title={guide.name?.[language] || guide.name?.fr} />
            {sections.length ? (
              <Pressable
                onPress={listenAll}
                accessibilityRole="button"
                style={({ pressed }) => [styles.listenAll, playing && { backgroundColor: colors.lime }, pressed && { opacity: 0.85 }]}
              >
                <Ionicons name={playing ? 'pause' : 'headset'} size={20} color={playing ? colors.forestDeep : colors.textOnDark} />
                <T language={language} variant="bodyStrong" style={{ color: playing ? colors.forestDeep : colors.textOnDark }}>
                  {t(language, playing ? 'brief.pause' : mine ? 'brief.resume' : 'guide.listenAll')}
                </T>
              </Pressable>
            ) : null}
            {sections.map((section, i) => {
              const active = mine && v.seg === i;
              return (
                <View key={section.key} style={[styles.section, active && styles.sectionActive]}>
                  <View style={styles.sectionTop}>
                    <View style={{ flex: 1 }}>
                      <SpokenBlock
                        language={language}
                        title={section.title}
                        body={section.body}
                        activeSent={active ? v.sent : -1}
                        bodyStyle={styles.sectionBody}
                      />
                    </View>
                    <Pressable
                      onPress={() => (active && playing ? voice.pause() : voice.play(key, language, spoken, { seg: i, sent: 0 }))}
                      accessibilityRole="button"
                      accessibilityLabel={`${t(language, 'common.listen')}: ${section.title}`}
                      hitSlop={8}
                      style={({ pressed }) => [styles.sectionSpeak, active && { backgroundColor: colors.lime }, pressed && { opacity: 0.75 }]}
                    >
                      <Ionicons name={active && playing ? 'pause' : 'volume-high'} size={18} color={active ? colors.forestDeep : colors.primary} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </ScrollView>
          <VoiceDock language={language} prefix={key} titles={sections.map((s) => s.title)} />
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
    gap: spacing.md,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  listenAll: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.sm,
    minHeight: layout.touchTarget,
    paddingHorizontal: spacing.md + 2,
    borderRadius: 999,
    backgroundColor: colors.forestDeep,
  },
  section: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  sectionActive: { borderColor: colors.lime, borderWidth: 2 },
  sectionTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  sectionBody: { color: colors.textMuted },
  sectionSpeak: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  fallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
    gap: spacing.lg,
  },
});
