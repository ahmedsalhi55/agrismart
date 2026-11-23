import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '../components/ScreenBackground';
import { LanguageToggle } from '../components/LanguageToggle';
import { PrimaryButton } from '../components/PrimaryButton';
import { LinkRow, Rule, SectionLabel, T } from '../components/agri';
import { FieldWindow, Sheet } from '../components/organic';
import { useApp } from '../context/AppContext';
import { useTabBarSpace } from '../components/GlassTabBar';
import { cropName } from '../agri/crops';
import { governorateName } from '../agri/governorates';
import { t, tf } from '../i18n/strings';
import { useConfirm } from '../components/confirm';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { TunisiaMap } from '../components/tunisiaMap';
import { governorateById } from '../agri/governorates';
import { spacing } from '../theme/spacing';
import { cropPicture } from '../theme/cropIcons';

const m2 = (n) => Number(n).toLocaleString('fr-FR');

/**
 * The farm itself: its plots as a short ledger (picture, name, crop, area), a line to
 * the tasks (kept in the Carnet), then one plain list of settings. No explanatory
 * paragraphs or tiles — the farmer's own data is the content.
 */
export function FarmScreen({ navigation }) {
  const tabSpace = useTabBarSpace();
  const { language, updateLanguage, farm, authToken, profileUsername, tasks, removePlot } = useApp();
  const [showSources, setShowSources] = useState(false);
  const gov = farm ? governorateName(farm.governorateId, language) : '';
  const location = farm?.source === 'gps' ? tf(language, 'farm.gpsPoint', { gov }) : gov;
  const crops = (farm?.crops || []).map((c) => cropName(c, language)).join(language === 'ar' ? '، ' : ', ');
  const water = farm ? t(language, farm.irrigated ? 'onb.irrigated' : 'onb.rainfed') : '';
  const plots = farm?.plots || [];
  const totalArea = plots.reduce((s, p) => s + (Number(p.areaM2) || 0), 0);
  const openTasks = tasks.filter((x) => !x.done).length;
  // Where the farm is: its GPS point, else its governorate's seat.
  const seat = farm ? governorateById(farm.governorateId) : null;
  const point = farm?.lat != null && farm?.lon != null ? { lat: farm.lat, lon: farm.lon } : seat ? { lat: seat.lat, lon: seat.lon } : null;
  const fmt = (n) => (language === 'ar' ? n.toFixed(2) : n.toFixed(2).replace('.', ','));
  // Arabic: a right-to-left mark first — the line starts with "≈" and digits, which
  // would otherwise lay it out left to right and read longitude first.
  const coords = point
    ? `${language === 'ar' ? '\u200F' : ''}${farm?.source === 'gps' ? '' : '≈ '}${tf(language, 'farm.coords', { lat: fmt(point.lat), lon: fmt(point.lon) })}`
    : '';

  const [confirm, confirmSheet] = useConfirm(language);
  const deletePlot = async (p) => {
    if (await confirm({ title: t(language, 'plots.deleteTitle'), message: p.name })) await removePlot(p.id);
  };

  return (
    <ScreenBackground>
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: tabSpace }}>
          {/* The farm on the map of Tunisia, with its coordinates — a land-registry
              card, not a landscape (the farm photo is Today's alone). */}
          <FieldWindow plain height={252}>
            <View style={styles.headRow}>
            <View style={styles.head}>
              <T language={language} variant="label" style={{ color: colors.lime }}>
                {location}
              </T>
              <T language={language} variant="title" style={{ color: colors.textOnDark }} accessibilityRole="header">
                {t(language, 'farm.header')}
              </T>
              <T language={language} variant="small" style={{ color: colors.textOnDarkMuted }} numberOfLines={2}>
                {[crops, water].filter(Boolean).join(' · ')}
              </T>
              {coords ? (
                <T language={language} variant="caption" style={styles.coords}>
                  {coords}
                </T>
              ) : null}
            </View>
            <TunisiaMap height={178} mark={point} />
            </View>
          </FieldWindow>

          <Sheet>
            <View style={styles.inner}>
              {/* Plots: a ledger, area in the margin */}
              <SectionLabel language={language}>{t(language, 'plots.title')}</SectionLabel>
              {plots.length ? (
                <View>
                  {plots.map((p, i) => (
                    <View key={p.id}>
                      {i > 0 ? <Rule /> : null}
                      <Pressable
                        onLongPress={() => deletePlot(p)}
                        style={({ pressed }) => [styles.plot, pressed && styles.pressed]}
                      >
                        {cropPicture(p.crop) ? (
                          <Image source={cropPicture(p.crop)} style={styles.pic} accessible={false} />
                        ) : (
                          <Ionicons name="leaf" size={24} color={colors.primary} style={styles.pic} />
                        )}
                        <View style={{ flex: 1 }}>
                          <T language={language} variant="bodyStrong" numberOfLines={1}>
                            {p.name}
                          </T>
                          <T language={language} variant="small">
                            {cropName(p.crop, language)}
                          </T>
                        </View>
                        {p.areaM2 ? (
                          <T language={language} variant="statSmall" style={styles.area}>
                            {tf(language, 'plots.areaShort', { area: m2(p.areaM2) })}
                          </T>
                        ) : null}
                        <Pressable
                          onPress={() => deletePlot(p)}
                          accessibilityRole="button"
                          accessibilityLabel={tf(language, 'nb.deleteA11y', { title: p.name })}
                          hitSlop={4}
                          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
                        >
                          <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
                        </Pressable>
                      </Pressable>
                    </View>
                  ))}
                  {totalArea ? (
                    <T language={language} variant="caption" style={styles.total}>
                      {plots.length === 1
                        ? tf(language, 'plots.totalOne', { area: m2(totalArea) })
                        : tf(language, 'plots.total', { n: plots.length, area: m2(totalArea) })}
                    </T>
                  ) : null}
                </View>
              ) : (
                <T language={language} variant="body" style={{ color: colors.textMuted }}>
                  {t(language, 'plots.emptyShort')}
                </T>
              )}
              <PrimaryButton title={t(language, 'plots.add')} variant="quiet" icon="add" onPress={() => navigation.navigate('AddPlot')} style={styles.inlineAdd} />

              {/* Tasks live in the Carnet; here, how many are left. */}
              <Rule />
              <LinkRow
                language={language}
                icon="checkbox-outline"
                title={t(language, 'farm.tasksRow')}
                subtitle={openTasks ? tf(language, 'farm.tasksOpen', { n: openTasks }) : t(language, 'farm.tasksNone')}
                onPress={() => navigation.navigate('Notebook')}
              />
              <Rule />

              {/* Settings: one plain list */}
              <SectionLabel language={language}>{t(language, 'farm.settingsGroup')}</SectionLabel>
              <LinkRow
                language={language}
                icon="create-outline"
                title={t(language, 'farm.editFarm')}
                subtitle={[location, crops].filter(Boolean).join(' · ')}
                onPress={() => navigation.navigate('Onboarding', { edit: true })}
              />
              <Rule />
              <View style={styles.langRow}>
                <Ionicons name="language-outline" size={22} color={colors.primary} style={styles.langIcon} />
                <T language={language} variant="bodyStrong" style={{ flex: 1 }}>
                  {t(language, 'farm.language')}
                </T>
                <View style={styles.langToggle}>
                  <LanguageToggle language={language} onChange={updateLanguage} />
                </View>
              </View>
              <Rule />
              {authToken ? (
                <LinkRow
                  language={language}
                  icon="person-circle-outline"
                  title={tf(language, 'farm.signedInAs', { name: profileUsername || '—' })}
                  onPress={() => navigation.navigate('Settings')}
                />
              ) : (
                <LinkRow
                  language={language}
                  icon="log-in-outline"
                  title={t(language, 'farm.signIn')}
                  subtitle={t(language, 'farm.signedOut')}
                  onPress={() => navigation.navigate('Login')}
                />
              )}
              <Rule />
              <LinkRow language={language} icon="settings-outline" title={t(language, 'farm.settings')} onPress={() => navigation.navigate('Settings')} />
              <Rule />
              <LinkRow language={language} icon="book-outline" title={t(language, 'farm.guides')} onPress={() => navigation.navigate('Guides')} />

              {/* Who to ask: said plainly, not as a banner */}
              <View style={styles.help}>
                <Ionicons name="people-outline" size={22} color={colors.primary} style={styles.langIcon} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T language={language} variant="bodyStrong">
                    {t(language, 'farm.helpTitle')}
                  </T>
                  <T language={language} variant="small">
                    {t(language, 'farm.helpBody')}
                  </T>
                </View>
              </View>

              <Pressable onPress={() => setShowSources((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showSources }} style={styles.sourcesHead}>
                <T language={language} variant="smallStrong" style={{ flex: 1, color: colors.textMuted }}>
                  {t(language, 'farm.sources')}
                </T>
                <Ionicons name={showSources ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
              </Pressable>
              {showSources ? (
                <T language={language} variant="small">
                  {t(language, 'farm.sourcesBody')}
                </T>
              ) : null}
            </View>
          </Sheet>
        </ScrollView>
      </SafeAreaView>
      {confirmSheet}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  headRow: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl + 24, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  head: { flex: 1, gap: 2 },
  coords: { color: colors.textOnDarkMuted, marginTop: spacing.xs, fontVariant: ['tabular-nums'] },
  inner: { paddingHorizontal: layout.screenPadding, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  plot: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.touchTarget + 12, paddingVertical: spacing.xs },
  pic: { width: 28, height: 28 },
  area: { color: colors.text },
  total: { marginTop: spacing.xs },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  pressed: { backgroundColor: colors.surfaceAlt },
  inlineAdd: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 0, marginTop: spacing.xs, marginBottom: spacing.md },
  langRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.touchTarget + 8, paddingVertical: spacing.sm },
  langIcon: { width: 26, textAlign: 'center' },
  langToggle: { width: 190 },
  help: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl, paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  sourcesHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.lg, minHeight: 44 },
});
