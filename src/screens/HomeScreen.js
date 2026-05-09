import { useNavigation } from '@react-navigation/native';
import { Image, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '../components/Card';
import { LanguageToggle } from '../components/LanguageToggle';
import { SectionHeader } from '../components/SectionHeader';
import { WeatherWidget } from '../components/WeatherWidget';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';

export function HomeScreen() {
  const navigation = useNavigation();
  const { language, updateLanguage, history } = useApp();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };

  const recentHistory = history.slice(0, 2);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View style={styles.brand}>
          <Image
            source={require('../../assets/logo.png')}
            style={styles.brandLogo}
            resizeMode="contain"
            accessible
            accessibilityLabel={t(language, 'appName')}
          />
          <Text style={[styles.subtitle, textAlignStyle]}>{t(language, 'tagline')}</Text>
        </View>
        <TouchableOpacity
          onPress={() => navigation.navigate('Settings')}
          style={styles.settingsButton}
        >
          <Ionicons name="settings-outline" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      <Card style={styles.heroCard}>
        <View style={styles.heroRow}>
          <View style={styles.heroText}>
            <Text style={[styles.heroTitle, textAlignStyle]}>
              {t(language, 'heroTitle')}
            </Text>
            <Text style={[styles.heroSubtitle, textAlignStyle]}>
              {t(language, 'heroSubtitle')}
            </Text>
          </View>
          <View style={styles.heroBadge}>
            <Ionicons name="leaf-outline" size={20} color={colors.primaryDark} />
          </View>
        </View>
      </Card>

      <SectionHeader title={t(language, 'weatherSectionTitle')} align={align} />
      <WeatherWidget language={language} />

      <Card style={styles.card}>
        <SectionHeader title={t(language, 'languageLabel')} align={align} />
        <LanguageToggle language={language} onChange={updateLanguage} />
      </Card>

      <SectionHeader title={t(language, 'quickActions')} align={align} />
      <View style={styles.quickGrid}>
        <TouchableOpacity onPress={() => navigation.navigate('Diagnose')} style={styles.quickItem}>
          <Card style={styles.quickCard}>
            <Ionicons name="scan-outline" size={24} color={colors.primary} />
            <Text style={[styles.quickLabel, textAlignStyle]}>
              {t(language, 'quickDiagnose')}
            </Text>
          </Card>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => navigation.navigate('Guides')} style={styles.quickItem}>
          <Card style={styles.quickCard}>
            <Ionicons name="book-outline" size={24} color={colors.primary} />
            <Text style={[styles.quickLabel, textAlignStyle]}>
              {t(language, 'quickGuides')}
            </Text>
          </Card>
        </TouchableOpacity>
      </View>

      <View style={styles.historyHeader}>
        <SectionHeader title={t(language, 'recentHistory')} align={align} />
        <TouchableOpacity onPress={() => navigation.navigate('History')}>
          <Text style={styles.link}>{t(language, 'viewAll')}</Text>
        </TouchableOpacity>
      </View>

      {recentHistory.length === 0 ? (
        <Card>
          <Text style={[styles.emptyTitle, textAlignStyle]}>
            {t(language, 'historyEmptyTitle')}
          </Text>
          <Text style={[styles.emptySubtitle, textAlignStyle]}>
            {t(language, 'historyEmptySubtitle')}
          </Text>
        </Card>
      ) : (
        recentHistory.map((item) => (
          <TouchableOpacity
            key={item.id}
            onPress={() => navigation.navigate('Result', { diagnosis: item })}
          >
            <Card style={styles.historyCard}>
              <Text style={[styles.historyTitle, textAlignStyle]}>
                {item.plantName?.[language] || item.plantName?.fr || ''}
              </Text>
              <Text style={[styles.historyMeta, textAlignStyle]}>
                {new Date(item.createdAt).toLocaleDateString()}
              </Text>
            </Card>
          </TouchableOpacity>
        ))
      )}

      {/* TODO: Smart Alerts — connect to real notification/alert API */}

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
    paddingTop: spacing.xs,
    paddingBottom: layout.screenPadding,
    gap: spacing.lg,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: {
    flex: 1,
    paddingRight: spacing.md,
    alignItems: 'flex-start',
  },
  brandLogo: {
    width: layout.headerLogoSize,
    height: layout.headerLogoSize,
    marginLeft: layout.headerLogoLeftNudge,
  },
  subtitle: {
    marginTop: -30,
    fontSize: 14,
    color: colors.textMuted,
  },
  settingsButton: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroCard: {
    backgroundColor: colors.surfaceAlt,
    borderColor: '#CFE4CF',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroText: {
    flex: 1,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  heroSubtitle: {
    marginTop: spacing.xs,
    fontSize: 13,
    color: colors.textMuted,
  },
  heroBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E9F5EA',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CFE4CF',
  },
  card: {
    backgroundColor: colors.beige,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    alignItems: 'stretch',
    justifyContent: 'space-between',
  },
  quickItem: {
    flexGrow: 1,
    flexBasis: 160,
    minWidth: 160,
    maxWidth: 320,
  },
  quickCard: {
    alignItems: 'flex-start',
    gap: spacing.sm,
    flex: 1,
    minHeight: 110,
    justifyContent: 'flex-start',
  },
  quickLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  link: {
    color: colors.primary,
    fontWeight: '600',
  },
  historyCard: {
    marginTop: spacing.sm,
  },
  historyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  historyMeta: {
    marginTop: spacing.xs,
    fontSize: 12,
    color: colors.textMuted,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  emptySubtitle: {
    marginTop: spacing.xs,
    fontSize: 13,
    color: colors.textMuted,
  },
});
