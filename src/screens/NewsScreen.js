import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { PrimaryButton } from '../components/PrimaryButton';
import { SectionLabel, T } from '../components/agri';
import { SpeakButton } from '../components/voice';
import { AnnouncementCard, NewsRow } from '../components/news';
import { useApp } from '../context/AppContext';
import { getNews } from '../services/news';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';

/**
 * Live farming news: AgriSmart announcements on top, then today's headlines from the
 * Tunisian press in the app's language. Opened from Today and from a news
 * notification. The headlines can be read aloud, for farmers who don't read.
 */
export function NewsScreen() {
  const { language } = useApp();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState({ status: 'loading', data: null });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await getNews(language, { limit: 40 });
      setState({ status: 'ready', data });
    } catch {
      setState((s) => (s.data ? s : { status: 'error', data: null }));
    }
  }, [language]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const data = state.data;
  const announcements = data?.announcements || [];
  const items = data?.items || [];
  const nowMs = Date.now();
  const spoken = [t(language, 'news.listenIntro'), ...announcements.map((a) => a.title), ...items.slice(0, 10).map((i) => i.title)].join('. ');

  return (
    <ScreenBackground>
      <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: stackBackContentPaddingTop(insets.top) }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        >
          <SectionHeader title={t(language, 'news.title')} subtitle={t(language, 'news.subtitle')} />

          {state.status === 'loading' ? (
            <View style={{ gap: spacing.sm }}>
              {[0.95, 0.8, 0.9].map((w) => (
                <View key={w} style={[styles.skeleton, { width: `${w * 100}%` }]} />
              ))}
            </View>
          ) : null}

          {state.status === 'error' ? (
            <View style={{ gap: spacing.sm }}>
              <T language={language} variant="body">
                {t(language, 'news.error')}
              </T>
              <PrimaryButton title={t(language, 'common.retry')} variant="outline" icon="refresh" onPress={load} />
            </View>
          ) : null}

          {data ? (
            <View style={{ gap: spacing.lg }}>
              {data.stale ? (
                <View style={styles.notice} accessibilityRole="alert">
                  <Ionicons name="cloud-offline-outline" size={18} color={colors.textMuted} />
                  <T language={language} variant="small" style={{ flex: 1 }}>
                    {t(language, 'news.offline')}
                  </T>
                </View>
              ) : null}

              {announcements.length || items.length ? <SpeakButton text={spoken} language={language} /> : null}

              {announcements.map((a) => (
                <AnnouncementCard key={a.id} item={a} language={language} nowMs={nowMs} />
              ))}

              <View>
                <SectionLabel language={language}>{t(language, 'news.label')}</SectionLabel>
                {items.length ? (
                  items.map((item, i) => <NewsRow key={item.id} item={item} language={language} nowMs={nowMs} last={i === items.length - 1} />)
                ) : (
                  <T language={language} variant="body" style={{ marginTop: spacing.xs }}>
                    {t(language, 'news.empty')}
                  </T>
                )}
              </View>

              <T language={language} variant="caption">
                {t(language, 'news.sourcesNote')}
              </T>
            </View>
          ) : null}
        </ScrollView>
        <StackBackButton />
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.xl * 2,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  skeleton: { height: 18, borderRadius: 6, backgroundColor: colors.surfaceAlt },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm + 2, borderRadius: 14, backgroundColor: colors.surfaceAlt },
});
