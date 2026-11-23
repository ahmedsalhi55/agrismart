import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { T } from './agri';
import { SpeakButton } from './voice';
import { newsAge, openableUrl } from '../agri/news';
import { t, tf } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';

/** "Babnet · قبل 3 س" */
export function ageText(iso, language, nowMs) {
  const a = newsAge(iso, nowMs);
  return a ? tf(language, a.key, a.params) : '';
}

const open = (url) => {
  const u = openableUrl(url);
  if (u) Linking.openURL(u).catch(() => {});
};

/**
 * One headline: title, then source and age. The whole row opens the article on the
 * publisher's site (nothing of it is copied into the app).
 */
export function NewsRow({ item, language, nowMs, last }) {
  const meta = [item.source, ageText(item.publishedAt, language, nowMs)].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => open(item.url)}
      accessibilityRole="link"
      accessibilityLabel={tf(language, 'news.openA11y', { title: item.title, source: item.source })}
      style={({ pressed }) => [styles.row, !last && styles.rowLine, pressed && { opacity: 0.7 }]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <T language={language} variant="bodyStrong" numberOfLines={3}>
          {item.title}
        </T>
        <T language={language} variant="caption">
          {meta}
        </T>
      </View>
      <Ionicons name="open-outline" size={18} color={colors.textMuted} style={styles.rowIcon} />
    </Pressable>
  );
}

/** An AgriSmart announcement: marked as ours, can be read aloud, optional link. */
export function AnnouncementCard({ item, language, nowMs }) {
  const spoken = [item.title, item.body].filter(Boolean).join('. ');
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Ionicons name="megaphone" size={16} color={colors.primary} />
        <T language={language} variant="smallStrong" style={{ color: colors.primary, flexShrink: 1 }}>
          {t(language, 'news.announcement')}
        </T>
        {/* a spacer, not marginStart: 'auto' (not mirrored for RTL on web) */}
        <View style={{ flex: 1 }} />
        <T language={language} variant="caption">
          {ageText(item.publishedAt, language, nowMs)}
        </T>
      </View>
      <T language={language} variant="heading">
        {item.title}
      </T>
      {item.body ? (
        <T language={language} variant="body">
          {item.body}
        </T>
      ) : null}
      <View style={styles.cardActions}>
        <SpeakButton text={spoken} language={language} compact />
        {openableUrl(item.url) ? (
          <Pressable onPress={() => open(item.url)} accessibilityRole="link" hitSlop={8} style={styles.more}>
            <T language={language} variant="smallStrong" style={{ color: colors.primary }}>
              {t(language, 'news.readMore')}
            </T>
            <Ionicons name="open-outline" size={16} color={colors.primary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, minHeight: layout.touchTarget, paddingVertical: spacing.sm + 2 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowIcon: { marginTop: 3 },
  card: { backgroundColor: colors.primarySoft, borderRadius: 18, padding: spacing.md, gap: spacing.xs + 2 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 },
});
