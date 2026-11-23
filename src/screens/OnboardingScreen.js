import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '../components/ScreenBackground';
import { PrimaryButton } from '../components/PrimaryButton';
import { LanguageToggle } from '../components/LanguageToggle';
import { Chip, ChoiceRow, Reveal, SectionLabel, T } from '../components/agri';
import { SpeakButton } from '../components/voice';
import * as voice from '../services/voice';
import { sentences } from '../agri/speech';
import { FieldWindow, Sheet } from '../components/organic';
import { TunisiaMap } from '../components/tunisiaMap';
import { useApp } from '../context/AppContext';
import { CROP_IDS, cropName } from '../agri/crops';
import { GOVERNORATES, REGIONS, governorateById, governorateName } from '../agri/governorates';
import { locateFarm, openAppSettings } from '../services/locate';
import { t, tf } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { cropPicture } from '../theme/cropIcons';

const STEPS = ['welcome', 'where', 'crops', 'water'];

/**
 * Farm setup in four taps-only steps (no typing): language, location, crops,
 * irrigation. Also reused to edit the farm (route.params.edit), starting at "where".
 */
/** Why "use my location" failed → what to tell the farmer (each says what to do next). */
const GPS_FAILURES = {
  denied: 'onb.gpsDenied',
  blocked: 'onb.gpsBlocked',
  services_off: 'onb.gpsOff',
  timeout: 'onb.gpsTimeout',
  outside: 'onb.gpsOutside',
  unavailable: 'onb.gpsFailed',
};

export function OnboardingScreen({ navigation, route }) {
  const { language, updateLanguage, farm, saveFarmProfile } = useApp();
  const editing = Boolean(route?.params?.edit);
  const [step, setStep] = useState(editing ? 1 : 0);
  const [draft, setDraft] = useState(
    farm && editing
      ? farm
      : { governorateId: null, lat: null, lon: null, source: null, crops: [], irrigated: null }
  );
  const [gps, setGps] = useState('idle');

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const pickGovernorate = (id) => {
    const g = governorateById(id);
    set({ governorateId: id, lat: g.lat, lon: g.lon, source: 'governorate' });
    setGps('idle');
  };

  // gps: 'idle' | 'locating' | 'found' | a failure reason from locateFarm()
  const useGps = async () => {
    setGps('locating');
    const r = await locateFarm();
    if (r.ok) {
      set({ governorateId: r.governorate.id, lat: r.lat, lon: r.lon, source: 'gps' });
      setGps('found');
    } else {
      setGps(r.reason);
    }
  };

  // Choosing a crop says its name: a farmer who can't read hears what he picked.
  const toggleCrop = (id) => {
    const adding = !draft.crops.includes(id);
    set({ crops: adding ? [...draft.crops, id] : draft.crops.filter((c) => c !== id) });
    if (adding) voice.play(`onb-crop:${id}`, language, [sentences(cropName(id, language))]);
  };

  // Every step can be heard (and is read on arrival when auto-reading is on): many
  // farmers don't read, and this is the first thing they see.
  const say = {
    welcome: `${t(language, 'onb.welcomeTitle')}. ${t(language, 'onb.welcomeBody')} ${t(language, 'onb.sayLang')}`,
    where: `${t(language, 'onb.whereTitle')} ${t(language, 'onb.sayWhere')}`,
    crops: `${t(language, 'onb.cropsTitle')} ${t(language, 'onb.cropsBody')}`,
    // one line per choice: the reader pauses between them
    water: [
      t(language, 'onb.waterTitle'),
      `${t(language, 'onb.irrigated')}: ${t(language, 'onb.irrigatedHint')}`,
      `${t(language, 'onb.rainfed')}: ${t(language, 'onb.rainfedHint')}`,
    ].join('\n'),
  };

  const canContinue =
    (step === 0) || (step === 1 && draft.governorateId) || (step === 2 && draft.crops.length > 0) || (step === 3 && draft.irrigated !== null);

  const finish = async () => {
    await saveFarmProfile(draft);
    if (editing) navigation.goBack();
    else navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
  };

  const next = () => (step < STEPS.length - 1 ? setStep(step + 1) : finish());
  const back = () => (editing && step === 1 ? navigation.goBack() : setStep(step - 1));

  return (
    <ScreenBackground>
      <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
        {step > 0 ? (
        <View style={styles.topBar}>
          {step > 0 ? (
            <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={t(language, 'common.back')} hitSlop={12} style={styles.backBtn}>
              <Ionicons name={language === 'ar' ? 'arrow-forward' : 'arrow-back'} size={26} color={colors.primary} />
            </Pressable>
          ) : (
            <View style={styles.backBtn} />
          )}
          <View style={styles.dots} accessible accessibilityLabel={tf(language, 'onb.step', { n: step + 1, total: STEPS.length })}>
            {STEPS.map((s, i) => (
              <View key={s} style={[styles.dot, i <= step && styles.dotOn]} />
            ))}
          </View>
          <View style={styles.backBtn} />
        </View>
        ) : null}

        <ScrollView style={{ flex: 1 }} contentContainerStyle={step === 0 ? null : styles.content} keyboardShouldPersistTaps="handled">
          {step === 0 ? (
            <View key="welcome">
              {/* Tunisia, its 24 governorates appearing one by one: the next question is
                  "where is your farm?". (The farm photo is Today's alone.) */}
              <FieldWindow plain height={430}>
                <View style={[styles.welcomeMap, language === 'ar' ? { left: layout.screenPadding } : { right: layout.screenPadding }]}>
                  <TunisiaMap height={236} reveal />
                </View>
                <View style={styles.welcome}>
                  <View style={styles.welcomeMark}>
                    <Image source={require('../../assets/logo.png')} style={styles.logo} accessible={false} />
                  </View>
                  <View style={{ gap: spacing.sm }}>
                    <T language={language} variant="label" style={{ color: colors.lime }}>
                      {t(language, 'app.tagline')}
                    </T>
                    <T language={language} variant="display" style={{ color: colors.textOnDark }}>
                      {t(language, 'onb.welcomeTitle')}
                    </T>
                    <T language={language} variant="body" style={{ color: colors.textOnDark }}>
                      {t(language, 'onb.welcomeBody')}
                    </T>
                  </View>
                </View>
              </FieldWindow>
              <Sheet>
                <View style={styles.sheetInner}>
                  <SpeakButton key={`welcome-${language}`} text={say.welcome} language={language} autoPlay />
                  <SectionLabel language={language}>{t(language, 'onb.langTitle')}</SectionLabel>
                  <LanguageToggle language={language} onChange={updateLanguage} />
                  <T language={language} variant="small" style={{ marginTop: spacing.md }}>
                    {t(language, 'onb.noAccount')}
                  </T>
                </View>
              </Sheet>
            </View>
          ) : null}

          {step === 1 ? (
            <Reveal key="where" style={styles.stack}>
              <T language={language} variant="title">
                {t(language, 'onb.whereTitle')}
              </T>
              <T language={language} variant="small">
                {t(language, 'onb.whereBody')}
              </T>
              <SpeakButton text={say.where} language={language} autoPlay />
              <PrimaryButton
                title={t(language, gps === 'locating' ? 'onb.gpsLocating' : 'onb.useGps')}
                icon="locate"
                variant={draft.source === 'gps' ? 'primary' : 'outline'}
                busy={gps === 'locating'}
                onPress={useGps}
              />
              {gps === 'found' && draft.source === 'gps' && draft.governorateId ? (
                <View style={styles.gpsNote} accessibilityRole="alert">
                  <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                  <T language={language} variant="bodyStrong" style={{ flex: 1, color: colors.success }}>
                    {tf(language, 'onb.gpsFound', { place: governorateName(draft.governorateId, language) })}
                  </T>
                </View>
              ) : null}
              {GPS_FAILURES[gps] ? (
                <View style={styles.gpsNote} accessibilityRole="alert">
                  <Ionicons name="warning" size={20} color={colors.warning} />
                  <View style={{ flex: 1, gap: spacing.xs }}>
                    <T language={language} variant="small" style={{ color: colors.warning }}>
                      {t(language, GPS_FAILURES[gps])}
                    </T>
                    {gps === 'blocked' ? (
                      <PrimaryButton title={t(language, 'onb.openSettings')} icon="settings-outline" variant="quiet" onPress={openAppSettings} />
                    ) : null}
                  </View>
                </View>
              ) : null}
              <SectionLabel language={language}>{t(language, 'onb.orPick')}</SectionLabel>
              {Object.keys(REGIONS).map((region) => (
                <View key={region} style={{ marginBottom: spacing.md }}>
                  <T language={language} variant="label" style={{ marginBottom: spacing.xs }}>
                    {REGIONS[region][language] || REGIONS[region].fr}
                  </T>
                  <View style={styles.wrap}>
                    {GOVERNORATES.filter((g) => g.region === region).map((g) => (
                      <Chip
                        key={g.id}
                        label={g[language] || g.fr}
                        selected={draft.governorateId === g.id}
                        onPress={() => pickGovernorate(g.id)}
                      />
                    ))}
                  </View>
                </View>
              ))}
            </Reveal>
          ) : null}

          {step === 2 ? (
            <Reveal key="crops" style={styles.stack}>
              <T language={language} variant="title">
                {t(language, 'onb.cropsTitle')}
              </T>
              <T language={language} variant="small">
                {t(language, 'onb.cropsBody')}
              </T>
              <SpeakButton text={say.crops} language={language} autoPlay />
              <View style={[styles.wrap, { marginTop: spacing.sm }]}>
                {CROP_IDS.map((id) => (
                  <Chip
                    key={id}
                    picture={cropPicture(id)}
                    label={cropName(id, language)}
                    selected={draft.crops.includes(id)}
                    onPress={() => toggleCrop(id)}
                  />
                ))}
              </View>
            </Reveal>
          ) : null}

          {step === 3 ? (
            <Reveal key="water" style={styles.stack}>
              <T language={language} variant="title">
                {t(language, 'onb.waterTitle')}
              </T>
              <SpeakButton text={say.water} language={language} autoPlay />
              <ChoiceRow
                language={language}
                icon="water"
                tone={colors.water}
                title={t(language, 'onb.irrigated')}
                hint={t(language, 'onb.irrigatedHint')}
                selected={draft.irrigated === true}
                onPress={() => set({ irrigated: true })}
              />
              <ChoiceRow
                language={language}
                icon="rainy"
                tone={colors.primary}
                title={t(language, 'onb.rainfed')}
                hint={t(language, 'onb.rainfedHint')}
                selected={draft.irrigated === false}
                onPress={() => set({ irrigated: false })}
              />
            </Reveal>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton
            title={step === STEPS.length - 1 ? t(language, editing ? 'common.save' : 'onb.start') : t(language, 'common.continue')}
            variant="accent"
            disabled={!canContinue}
            onPress={next}
          />
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  gpsNote: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.sm, borderRadius: 14, backgroundColor: colors.surfaceAlt },
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.lg,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  backBtn: { width: 40, height: 40, justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 22, height: 6, borderRadius: 3, backgroundColor: colors.hairline },
  dotOn: { backgroundColor: colors.primary },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.xl,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  stack: { gap: spacing.md, paddingTop: spacing.md },
  logo: { width: 56, height: 56 },
  welcome: { flex: 1, justifyContent: 'space-between', paddingHorizontal: layout.screenPadding, paddingTop: spacing.xl, paddingBottom: spacing.xl + 12, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  welcomeMap: { position: 'absolute', top: spacing.lg },
  welcomeMark: { width: 64, height: 64, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  sheetInner: { paddingHorizontal: layout.screenPadding, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  footer: {
    paddingHorizontal: layout.screenPadding,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
});
