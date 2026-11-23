import { useMemo, useState } from 'react';
import { Image, Linking, Platform, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '../components/ScreenBackground';
import { PrimaryButton } from '../components/PrimaryButton';
import { StackBackButton } from '../components/StackBackButton';
import { CandidateScale, Chip, Reveal, SectionLabel, SpeakButton, T } from '../components/agri';
import { FieldWindow, Sheet } from '../components/organic';
import { symptomPhoto } from '../theme/symptomPhotos';
import { addDays } from '../agri/tasks';
import { tunisNow } from '../agri/engine';
import { tunisDate } from '../agri/notebook';
import { useApp } from '../context/AppContext';
import { cropName, detectableDiseases, diseaseName } from '../agri/crops';
import { DISEASE_CATALOG, parsePlantnetClass } from '../data/diseaseCatalog';
import { interpretPrediction } from '../agri/diagnosis';
import { OFFICIAL_PESTICIDE_LIST_URL } from '../i18n/agri';
import { t, tf } from '../i18n/strings';
import { resolveDiseaseInfoForDiagnosis } from '../utils/diseaseLookup';
import { exportPlantReportPdfAsync } from '../utils/exportDiagnosisPdf';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { showInfoDialog } from '../utils/showInfoDialog';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';

const field = (info, base, language) => (info ? info[`${base}_${language}`] || info[`${base}_fr`] || '' : '');

/** The diagnosis is gone (deleted, or a stale link): say so and offer a new photo. */
function ErrorView({ language, navigation, insets }) {
  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: stackBackContentPaddingTop(insets.top) }]}>
          <Ionicons name="leaf" size={36} color={colors.warning} />
          <T language={language} variant="title">
            {t(language, 'res.goneTitle')}
          </T>
          <T language={language} variant="body">
            {t(language, 'res.goneBody')}
          </T>
          <PrimaryButton title={t(language, 'retryPhoto')} variant="accent" onPress={() => navigation.popTo('MainTabs', { screen: 'Diagnose' })} />
        </ScrollView>
        <StackBackButton />
      </SafeAreaView>
    </ScreenBackground>
  );
}

export function ResultScreen({ navigation, route }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { language, history, setDiagnosisFeedback, addTask, tasks } = useApp();
  const { diagnosis: passed, diagnosisId } = route.params || {};
  // Prefer the live notebook copy so feedback updates show immediately.
  const diagnosis = useMemo(
    () => history.find((d) => d.id === (diagnosisId || passed?.id)) || passed,
    [history, diagnosisId, passed]
  );
  const [reportBusy, setReportBusy] = useState(false);
  // Cached photos can be purged by the OS; restored diagnoses have none.
  const [photoOk, setPhotoOk] = useState(true);
  const [showControl, setShowControl] = useState(false);
  const reminder = (tasks || []).find((x) => x.diagnosisId && x.diagnosisId === (diagnosisId || passed?.id) && !x.done);

  // Diagnoses saved by older versions have no interpretation: derive it now.
  const interp = useMemo(() => {
    if (!diagnosis) return null;
    return (
      diagnosis.interpretation ||
      interpretPrediction({
        prediction: diagnosis.mlPrediction,
        topPredictions: diagnosis.mlTopPredictions || [],
        selectedCrop: diagnosis.crop || null,
        checks: diagnosis.checks || null,
      })
    );
  }, [diagnosis]);

  if (!diagnosis || !interp) {
    return <ErrorView language={language} navigation={navigation} insets={insets} />;
  }

  const info = interp.showCare ? resolveDiseaseInfoForDiagnosis(diagnosis) : null;
  const example = symptomPhoto(interp.className);
  const disease = diseaseName(interp.className, language, diagnosis.mlPrediction?.label);
  // Pl@ntNet answers outside our model: a catalog entry (Arabic/French name, kind) or
  // "other" (Pl@ntNet's French name). No disease sheet for them: generic advice by kind.
  const pnClass = parsePlantnetClass(interp.className);
  const adviceKind = pnClass ? (pnClass.id && DISEASE_CATALOG[pnClass.id]?.kind) || 'other' : null;
  // How the two checks compared (backend: checks.verification)
  const verification = diagnosis.checks?.verification || null;
  const modelSaw = verification?.model && String(verification.model).includes('___') ? diseaseName(verification.model, language) : null;
  const pct = Math.round(interp.confidence * 100);
  // Answered by Pl@ntNet (backend second opinion): credit it, and don't show its score on our scale.
  const viaPlantnet = diagnosis.source === 'plantnet';
  const selectedName = cropName(interp.selectedCrop, language);
  const predictedName = cropName(interp.predictedCrop, language);
  const known = detectableDiseases(interp.predictedCrop || interp.selectedCrop).length;
  const imageH = Math.min(260, Math.round(Math.min(width, layout.maxContentWidth) * 0.6));

  let head;
  let title;
  let body = null;
  let action = null;
  let tone = colors.primary;
  if (interp.kind === 'likely' || interp.kind === 'possible') {
    head = t(language, interp.kind === 'likely' ? 'res.likely' : 'res.possible');
    title = disease;
    tone = interp.kind === 'likely' ? colors.primary : colors.warning;
  } else if (interp.kind === 'noDiseaseSeen') {
    title = t(language, 'res.noDiseaseTitle');
    body = tf(language, 'res.noDiseaseBody', { n: known });
  } else if (interp.kind === 'cropMismatch') {
    title = tf(language, 'res.mismatchTitle', { selected: selectedName });
    body = tf(language, 'res.mismatchBody', { selected: selectedName, predicted: predictedName });
    tone = colors.warning;
  } else {
    title = t(language, 'res.hlbTitle');
    body = t(language, 'res.hlbBody');
    action = t(language, 'res.hlbAction');
    tone = colors.danger;
  }

  const listenText = [head, title, body, action, interp.showCare ? t(language, 'res.notConfirmed') : null]
    .filter(Boolean)
    .join('. ');

  /**
   * Send the result to someone who can help — a son, a neighbour, the agronomist —
   * through WhatsApp, SMS or any app the phone offers. Plain text: light on data,
   * readable everywhere. It says plainly that this is the app's guess, not a diagnosis.
   */
  const shareResult = () => {
    const crop = cropName(interp.selectedCrop || interp.predictedCrop, language);
    const lines = [
      tf(language, 'share.intro', { crop, date: tunisDate(diagnosis.createdAt) || '' }),
      interp.showCare ? (viaPlantnet ? `${head}: ${disease}` : tf(language, 'share.verdict', { head, disease, pct })) : title,
      body,
      action,
      t(language, 'share.ask'),
    ].filter(Boolean);
    Share.share({ message: lines.join('\n') }).catch(() => {});
  };

  const exportPdf = async () => {
    try {
      setReportBusy(true);
      await exportPlantReportPdfAsync({ diagnosis: { ...diagnosis, interpretation: interp }, diseaseInfo: info, language });
    } catch (err) {
      showInfoDialog(
        t(language, err?.code === 'POPUP_BLOCKED' ? 'popupBlockedPdf' : 'reportExportFailed'),
        t(language, 'exportPdfReport')
      );
    } finally {
      setReportBusy(false);
    }
  };

  const feedbackOptions = [
    ['confirmed', 'res.feedbackYes', 'checkmark'],
    ['wrong', 'res.feedbackNo', 'close'],
    ['unsure', 'res.feedbackUnsure', 'help'],
  ];

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: spacing.xxl }}>
          {/* The farmer's own photo, full-bleed. Restored diagnoses have none: forest window. */}
          <FieldWindow
            photo={diagnosis.imageUri && photoOk ? { uri: diagnosis.imageUri } : null}
            onPhotoError={() => setPhotoOk(false)}
            height={diagnosis.imageUri && photoOk ? imageH + insets.top + 40 : insets.top + 120}
            seed={5}
          />
          <Sheet>
          <View style={styles.content}>
          <Reveal style={[styles.verdict, { borderColor: tone }]}>
            {head ? (
              <T language={language} variant="label" style={{ color: tone }}>
                {head}
              </T>
            ) : null}
            <T language={language} variant="display" accessibilityRole="header">
              {title}
            </T>
            {interp.showCare ? (
              <>
                {interp.predictedCrop || interp.selectedCrop ? (
                  <T language={language} variant="small">
                    {interp.predictedCrop ? predictedName : selectedName}
                  </T>
                ) : null}
                <SectionLabel language={language}>{t(language, 'res.candidates')}</SectionLabel>
                <CandidateScale
                  language={language}
                  ranked={viaPlantnet}
                  candidates={[
                    { label: disease, confidence: interp.confidence, primary: true },
                    ...interp.alternatives.map((a) => ({ label: diseaseName(a.className, language), confidence: a.confidence })),
                  ]}
                />
                <T language={language} variant="small">
                  {t(language, 'res.notConfirmed')}
                </T>
                {viaPlantnet ? (
                  <T language={language} variant="small" style={{ color: colors.textMuted }}>
                    {t(language, 'res.viaPlantnet')}
                  </T>
                ) : null}
                {verification?.status === 'agree' ? (
                  <View style={styles.verify}>
                    <Ionicons name="checkmark-done" size={18} color={colors.success} />
                    <T language={language} variant="small" style={{ flex: 1, color: colors.success }}>
                      {t(language, 'verify.agree')}
                    </T>
                  </View>
                ) : verification?.status === 'disagree' && modelSaw ? (
                  <View style={styles.verify}>
                    <Ionicons name="warning" size={18} color={colors.warning} />
                    <T language={language} variant="small" style={{ flex: 1, color: colors.warning }}>
                      {tf(language, 'verify.disagree', { other: modelSaw })}
                    </T>
                  </View>
                ) : null}
                {pnClass?.other ? (
                  <T language={language} variant="small" style={{ color: colors.warning }}>
                    {t(language, 'res.otherNote')}
                  </T>
                ) : null}
              </>
            ) : null}
            {body ? (
              <T language={language} variant="body">
                {body}
              </T>
            ) : null}
            {action ? (
              <T language={language} variant="bodyStrong">
                {action}
              </T>
            ) : null}
            <SpeakButton text={listenText} language={language} autoPlay />
            <PrimaryButton title={t(language, 'share.button')} variant="outline" icon="share-social" onPress={shareResult} />
          </Reveal>

          {interp.validationSkipped ? (
            <View style={styles.warn} accessibilityRole="alert">
              <Ionicons name="warning" size={18} color={colors.warning} />
              <T language={language} variant="small" style={{ flex: 1, color: colors.warning }}>
                {t(language, 'res.validationSkipped')}
              </T>
            </View>
          ) : null}

          {/* Compare with a real photo of this disease (not an illustration). */}
          {interp.showCare && example ? (
            <View style={styles.compare}>
              <T language={language} variant="heading">
                {t(language, 'res.compareTitle')}
              </T>
              <View style={styles.compareRow}>
                {diagnosis.imageUri && photoOk ? (
                  <View style={styles.compareCell}>
                    <View style={styles.compareFrame}>
                      <Image
                        source={{ uri: diagnosis.imageUri }}
                        style={styles.compareImg}
                        resizeMode="cover"
                        accessibilityLabel={t(language, 'res.yourLeaf')}
                      />
                    </View>
                    <T language={language} variant="label" style={styles.compareCaption}>
                      {t(language, 'res.yourLeaf')}
                    </T>
                  </View>
                ) : null}
                <View style={styles.compareCell}>
                  <View style={[styles.compareFrame, example.contain && { backgroundColor: colors.forestDeep }]}>
                    <Image
                      source={example.source}
                      style={styles.compareImg}
                      resizeMode={example.contain ? 'contain' : 'cover'}
                      accessibilityLabel={tf(language, 'res.example', { disease })}
                    />
                  </View>
                  <T language={language} variant="label" style={styles.compareCaption}>
                    {tf(language, 'res.example', { disease })}
                  </T>
                </View>
              </View>
              <T language={language} variant="small">
                {t(language, 'res.compareNote')}
              </T>
              <T language={language} variant="caption">
                {t(language, example.credit === 'commons' ? 'res.creditCommons' : 'res.creditPlantVillage')}
              </T>
            </View>
          ) : null}

          {interp.showCare && !info && adviceKind ? (
            <>
              <SectionLabel language={language}>{t(language, 'res.whatToDo')}</SectionLabel>
              <View style={[styles.safety, adviceKind === 'quarantine' && styles.quarantine]} accessibilityRole={adviceKind === 'quarantine' ? 'alert' : undefined}>
                <Ionicons
                  name={adviceKind === 'quarantine' ? 'alert-circle' : 'shield-checkmark'}
                  size={22}
                  color={adviceKind === 'quarantine' ? colors.danger : colors.accent}
                />
                <View style={{ flex: 1, gap: spacing.xs }}>
                  <T language={language} variant={adviceKind === 'quarantine' ? 'bodyStrong' : 'body'}>
                    {t(language, `advice.${adviceKind}`)}
                  </T>
                  <T language={language} variant="body">
                    {t(language, 'res.treatmentSafety')}
                  </T>
                  <PrimaryButton
                    title={t(language, 'res.officialList')}
                    variant="quiet"
                    icon="document-text"
                    onPress={() => Linking.openURL(OFFICIAL_PESTICIDE_LIST_URL).catch(() => {})}
                    style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
                  />
                </View>
              </View>
            </>
          ) : null}

          {info ? (
            <>
              {[
                ['res.about', field(info, 'description', language)],
                ['res.symptoms', field(info, 'symptoms', language)],
                ['res.prevention', field(info, 'prevention', language)],
              ]
                .filter(([, text]) => text)
                .map(([key, text]) => (
                  <View key={key}>
                    <SectionLabel language={language}>{t(language, key)}</SectionLabel>
                    <T language={language} variant="body">
                      {text}
                    </T>
                  </View>
                ))}
              {/* Chemical control: the safety rule comes first; the dataset's general
                  control text (which names active substances not yet checked against
                  Tunisia's homologation list) is only shown on request, labelled. */}
              <SectionLabel language={language}>{t(language, 'res.treatment')}</SectionLabel>
              <View style={styles.safety}>
                <Ionicons name="shield-checkmark" size={22} color={colors.accent} />
                <View style={{ flex: 1, gap: spacing.xs }}>
                  <T language={language} variant="body">
                    {t(language, 'res.treatmentSafety')}
                  </T>
                  <PrimaryButton
                    title={t(language, 'res.officialList')}
                    variant="quiet"
                    icon="document-text"
                    onPress={() => Linking.openURL(OFFICIAL_PESTICIDE_LIST_URL).catch(() => {})}
                    style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
                  />
                </View>
              </View>
              {field(info, 'treatment', language) ? (
                <>
                  <PrimaryButton
                    title={t(language, showControl ? 'res.hideGeneralControl' : 'res.showGeneralControl')}
                    variant="quiet"
                    icon={showControl ? 'chevron-up' : 'chevron-down'}
                    onPress={() => setShowControl((v) => !v)}
                    style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
                  />
                  {showControl ? (
                    <View style={styles.generalControl}>
                      <T language={language} variant="smallStrong">
                        {t(language, 'res.generalControlNote')}
                      </T>
                      <T language={language} variant="body">
                        {field(info, 'treatment', language)}
                      </T>
                    </View>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}

          <SectionLabel language={language}>{t(language, 'res.feedbackQ')}</SectionLabel>
          <View style={styles.wrap}>
            {feedbackOptions.map(([value, key, icon]) => (
              <Chip
                key={value}
                icon={icon}
                label={t(language, key)}
                selected={diagnosis.feedback === value}
                onPress={() => setDiagnosisFeedback(diagnosis.id, value)}
              />
            ))}
          </View>
          {diagnosis.feedback ? (
            <T language={language} variant="small" style={{ marginTop: spacing.xs }} accessibilityLiveRegion="polite">
              {t(language, 'res.feedbackThanks')}
            </T>
          ) : null}

          {interp.kind !== 'hlbGuard' && interp.kind !== 'cropMismatch' ? (
            reminder ? (
              <T language={language} variant="small" style={{ marginTop: spacing.md, color: colors.primary }} accessibilityLiveRegion="polite">
                {tf(language, 'res.reminded', { date: reminder.due })}
              </T>
            ) : (
              <PrimaryButton
                title={t(language, 'res.remind')}
                variant="outline"
                icon="alarm-outline"
                style={{ marginTop: spacing.md }}
                onPress={() =>
                  addTask({
                    title: tf(language, 'task.recheckTitle', {
                      crop: cropName(interp.predictedCrop || interp.selectedCrop, language),
                      disease: interp.showCare ? disease : title,
                    }),
                    due: addDays(tunisNow().date, 7),
                    source: 'recheck',
                    diagnosisId: diagnosis.id,
                  })
                }
              />
            )
          ) : null}

          <View style={styles.savedRow}>
            <Ionicons name="bookmark" size={18} color={colors.primary} />
            <T language={language} variant="small" style={{ color: colors.primary }}>
              {t(language, 'res.saved')}
            </T>
          </View>

          <View style={styles.actions}>
            <PrimaryButton
              title={t(language, 'res.newPhoto')}
              variant="accent"
              icon="camera"
              onPress={() => navigation.popTo('MainTabs', { screen: 'Diagnose' })}
            />
            <PrimaryButton title={t(language, 'exportPdfReport')} variant="outline" icon="document" busy={reportBusy} onPress={exportPdf} />
          </View>
          </View>
          </Sheet>
        </ScrollView>
        <StackBackButton />
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.xxl,
    gap: spacing.sm,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  photo: { width: '100%', borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  compare: { marginTop: spacing.xl, gap: spacing.sm },
  compareRow: { flexDirection: 'row', gap: spacing.sm },
  compareCell: { flex: 1, gap: spacing.xs },
  // a square frame the photo fills: bundled images otherwise keep their own pixel
  // height on web, so the two photos would not line up
  compareFrame: { width: '100%', aspectRatio: 1, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  compareImg: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  compareCaption: { textAlign: 'center' },
  verdict: {
    marginTop: spacing.md,
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderTopWidth: 4,
  },
  warn: {
    flexDirection: 'row',
    gap: spacing.xs,
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.warningSoft,
  },
  altRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  safety: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
  },
  quarantine: { backgroundColor: colors.dangerSoft, borderColor: colors.danger, borderWidth: 1 },
  verify: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  generalControl: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceAlt,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.lg },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
});
