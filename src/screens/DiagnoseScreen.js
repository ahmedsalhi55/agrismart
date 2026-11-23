import { useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { ScreenBackground } from '../components/ScreenBackground';
import { PrimaryButton } from '../components/PrimaryButton';
import { Chip, LinkRow, Reveal, Rule, SectionLabel, SpeakButton, T } from '../components/agri';
import * as voice from '../services/voice';
import { FieldWindow, Sheet } from '../components/organic';
import { Viewfinder } from '../components/viewfinder';
import { useApp } from '../context/AppContext';
import { useTabBarSpace } from '../components/GlassTabBar';
import { CROPS, CROP_IDS, cropName, detectableDiseases, diseaseName, plantnetDiseases } from '../agri/crops';
import { cropCoverage } from '../agri/diagnosis';
import { t, tf } from '../i18n/strings';
import { prepareImageForUpload } from '../utils/image';
import { showInfoDialog } from '../utils/showInfoDialog';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';
import { cropPicture } from '../theme/cropIcons';

/**
 * Photo diagnosis — honest about what the model can see before the farmer takes a
 * picture. Crops the model never learned are not offered for analysis at all.
 */
export function DiagnoseScreen({ navigation, route }) {
  const tabSpace = useTabBarSpace();
  const { language, farm, sharePhotos, setSharePhotos } = useApp();
  const { width } = useWindowDimensions();

  // Farm crops first, then the rest — the farmer's own crops are almost always the answer.
  const cropOrder = useMemo(() => {
    const mine = (farm?.crops || []).filter((c) => CROPS[c]);
    return [...mine, ...CROP_IDS.filter((c) => !mine.includes(c))];
  }, [farm]);
  const defaultCrop = cropOrder.find((c) => cropCoverage(c).canAnalyse) || cropOrder[0];
  const [crop, setCrop] = useState(defaultCrop);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!crop) setCrop(defaultCrop);
  }, [crop, defaultCrop]);

  // Opened from the satellite check ("go and photograph a leaf"): that crop is chosen.
  const asked = route?.params?.crop;
  useEffect(() => {
    if (asked && CROPS[asked]) {
      setCrop(asked);
      setPhoto(null);
    }
  }, [asked, route?.params?.at]);

  const coverage = cropCoverage(crop);
  const detectable = detectableDiseases(crop).map((cls) => diseaseName(cls, language));
  const list = detectable.join(language === 'ar' ? '، ' : ', ');
  const coverageText =
    coverage.level === 'full'
      ? tf(language, 'dx.coverageFull', { list })
      : coverage.level === 'partial'
        ? tf(language, 'dx.coveragePartial', { list })
        : coverage.level === 'online'
          ? tf(language, 'dx.coverageOnline', { list: plantnetDiseases(crop, language).join(language === 'ar' ? '، ' : ', ') })
          : t(language, 'dx.askExpert');
  // what Pl@ntNet adds for crops our model also knows (src/data/diseaseCatalog.js)
  const moreList = coverage.level === 'full' || coverage.level === 'partial' ? plantnetDiseases(crop, language) : [];

  const pick = async (source) => {
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      // Say which permission and how to give it — never a vague "error".
      const what = source === 'camera' ? 'camera' : 'gallery';
      showInfoDialog(t(language, perm.canAskAgain === false ? `dx.${what}Blocked` : `dx.${what}Denied`), t(language, 'dx.permTitle'));
      return;
    }
    // No base64 from the picker: full-resolution base64 is several MB in memory.
    // prepareImageForUpload produces a small JPEG (800 px) instead.
    const opts = { quality: 0.9, allowsEditing: true, base64: false };
    const result =
      source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!result.canceled && result.assets?.length) setPhoto({ uri: result.assets[0].uri });
  };

  const analyse = async () => {
    if (!photo) return;
    setBusy(true);
    try {
      // Always resize: ~100 KB instead of several MB on slow rural connections,
      // and well inside every server-side size limit.
      const image = await prepareImageForUpload(photo.uri);
      navigation.navigate('Analysis', { image, crop, fieldCheckId: route?.params?.fieldCheckId || null });
      // one photo per satellite check: later photos from this tab are not attached to it
      if (route?.params?.fieldCheckId) navigation.setParams({ fieldCheckId: undefined });
      setPhoto(null);
    } catch (error) {
      showInfoDialog(t(language, 'dx.photoFailed'), t(language, 'dx.permTitle'));
    } finally {
      setBusy(false);
    }
  };

  const previewH = Math.min(320, Math.round(Math.min(width, layout.maxContentWidth) * 0.7));

  return (
    <ScreenBackground>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: tabSpace }}>
          {/* A viewfinder, not a landscape: this screen is for framing one leaf.
              (The farm photo is Today's alone.) */}
          <FieldWindow plain height={232}>
            <Viewfinder>
              <T language={language} variant="title" style={{ color: colors.textOnDark }} accessibilityRole="header">
                {t(language, 'dx.title')}
              </T>
              <T language={language} variant="small" style={{ color: colors.textOnDarkMuted }}>
                {t(language, 'dx.frameHint')}
              </T>
            </Viewfinder>
          </FieldWindow>

          <Sheet>
          <View style={styles.content}>
          <SectionLabel language={language}>{t(language, 'dx.whichCrop')}</SectionLabel>
          <View style={styles.wrap}>
            {cropOrder.map((id) => (
              <Chip
                key={id}
                picture={cropPicture(id)}
                label={cropName(id, language)}
                selected={crop === id}
                onPress={() => {
                  setCrop(id);
                  setPhoto(null);
                  // say the crop's name: farmers who can't read the chips still know what they picked
                  voice.play(`crop:${language}`, language, [[cropName(id, language)]]);
                }}
              />
            ))}
          </View>

          <View
            style={[styles.coverage, !coverage.canAnalyse && styles.coverageBlocked]}
            accessibilityRole={coverage.canAnalyse ? undefined : 'alert'}
          >
            <Ionicons
              name={coverage.canAnalyse ? 'sparkles' : 'hand-left'}
              size={22}
              color={coverage.canAnalyse ? colors.primary : colors.warning}
            />
            <View style={{ flex: 1, gap: 4 }}>
              <T language={language} variant="body">
                {coverageText}
              </T>
              {moreList.length ? (
                <T language={language} variant="small">
                  {tf(language, 'dx.coverageMore', { list: moreList.join(language === 'ar' ? '، ' : ', ') })}
                </T>
              ) : null}
              {!coverage.canAnalyse ? (
                <T language={language} variant="small">
                  {t(language, 'dx.askExpert')}
                </T>
              ) : null}
            </View>
          </View>

          {!coverage.canAnalyse ? (
            <LinkRow language={language} icon="book" title={t(language, 'farm.guides')} onPress={() => navigation.navigate('Guides')} />
          ) : (
            <>
              {photo ? (
                <Reveal style={{ gap: spacing.sm, marginTop: spacing.lg }}>
                  <Image source={{ uri: photo.uri }} style={[styles.preview, { height: previewH }]} resizeMode="cover" />
                  {sharePhotos === null ? (
                    // Asked once, before the first analysis, and read aloud: may we keep
                    // the photo to teach the model? (services/trainingPhotos.js)
                    <View style={styles.consent}>
                      <T language={language} variant="heading">
                        {t(language, 'consent.title')}
                      </T>
                      <T language={language} variant="body">
                        {t(language, 'consent.body')}
                      </T>
                      <SpeakButton language={language} text={`${t(language, 'consent.title')} ${t(language, 'consent.body')}`} autoPlay />
                      <PrimaryButton title={t(language, 'consent.yes')} variant="accent" icon="heart" onPress={() => setSharePhotos(true)} />
                      <PrimaryButton title={t(language, 'consent.no')} variant="outline" onPress={() => setSharePhotos(false)} />
                    </View>
                  ) : (
                    <PrimaryButton title={t(language, 'dx.analyse')} variant="accent" icon="sparkles" busy={busy} onPress={analyse} />
                  )}
                  <PrimaryButton title={t(language, 'dx.change')} variant="quiet" onPress={() => setPhoto(null)} disabled={busy} />
                </Reveal>
              ) : (
                <>
                  <SectionLabel language={language}>{t(language, 'dx.tipsTitle')}</SectionLabel>
                  <SpeakButton
                    language={language}
                    text={['dx.tipsTitle', 'dx.tip1', 'dx.tip2', 'dx.tip3'].map((k) => `${t(language, k)}.`).join(' ')}
                  />
                  {[
                    ['leaf', 'dx.tip1'],
                    ['sunny', 'dx.tip2'],
                    ['scan-outline', 'dx.tip3'],
                  ].map(([icon, key], i) => (
                    <View key={key}>
                      {i > 0 ? <Rule /> : null}
                      <View style={styles.tip}>
                        <Ionicons name={icon} size={22} color={colors.primary} />
                        <T language={language} variant="body" style={{ flex: 1 }}>
                          {t(language, key)}
                        </T>
                      </View>
                    </View>
                  ))}
                  <View style={styles.actions}>
                    <PrimaryButton title={t(language, 'dx.camera')} variant="accent" icon="camera" onPress={() => pick('camera')} style={{ flex: 1 }} />
                    <PrimaryButton title={t(language, 'dx.gallery')} variant="outline" icon="images" onPress={() => pick('gallery')} style={{ flex: 1 }} />
                  </View>
                </>
              )}
            </>
          )}
          </View>
          </Sheet>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: {
    paddingHorizontal: layout.screenPadding,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  head: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: layout.screenPadding, paddingBottom: spacing.xl + 10, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  coverage: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
  },
  coverageBlocked: { backgroundColor: colors.warningSoft },
  consent: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.sm, backgroundColor: colors.primarySoft },
  tip: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  preview: { width: '100%', borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
});
