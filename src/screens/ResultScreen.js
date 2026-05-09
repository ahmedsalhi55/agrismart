import { useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '../components/Card';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { resolveDiseaseInfoForDiagnosis } from '../utils/diseaseLookup';
import { isImageAlreadyInHistory } from '../utils/historyImageMatch';
import { exportPlantReportPdfAsync } from '../utils/exportDiagnosisPdf';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { showInfoDialog } from '../utils/showInfoDialog';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';

function ConfidenceBar({ confidence }) {
  const pct = Math.round(confidence * 100);
  const barColor = pct >= 80 ? '#22C55E' : pct >= 50 ? '#F59E0B' : '#EF4444';
  return (
    <View style={mlStyles.barContainer}>
      <View style={mlStyles.barTrack}>
        <View style={[mlStyles.barFill, { width: `${pct}%`, backgroundColor: barColor }]} />
      </View>
      <Text style={mlStyles.barLabel}>{pct}%</Text>
    </View>
  );
}

/** Rich care advice from diseases.json — rendered inside « Conseils de soin » */
function CareTipsDiseaseContent({ diseaseInfo, language }) {
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };

  const desc = language === 'ar' ? diseaseInfo.description_ar : diseaseInfo.description_fr;
  const sym = language === 'ar' ? diseaseInfo.symptoms_ar : diseaseInfo.symptoms_fr;
  const tre = language === 'ar' ? diseaseInfo.treatment_ar : diseaseInfo.treatment_fr;
  const pre = language === 'ar' ? diseaseInfo.prevention_ar : diseaseInfo.prevention_fr;

  const severityLabel =
    diseaseInfo.severity === 'moderate'
      ? t(language, 'severityModerate')
      : t(language, 'severityNone');

  const hasText = (s) => typeof s === 'string' && s.trim().length > 0;

  const Section = ({ title, body }) =>
    hasText(body) ? (
      <View style={factsStyles.sectionBlock}>
        <Text style={[factsStyles.sectionTitle, textAlignStyle]}>{title}</Text>
        <Text style={[factsStyles.sectionBody, textAlignStyle]}>{body.trim()}</Text>
      </View>
    ) : null;

  const products = Array.isArray(diseaseInfo.local_products) ? diseaseInfo.local_products : [];

  return (
    <View style={factsStyles.careTipsInner}>
      <Text style={[factsStyles.metaLine, textAlignStyle]}>
        {diseaseInfo.plant} — {diseaseInfo.disease}
      </Text>
      <Text style={[factsStyles.metaLine, textAlignStyle]}>
        {t(language, 'diseaseSeverity')}: {severityLabel}
      </Text>

      <Section title={t(language, 'diseaseDescription')} body={desc} />
      <Section title={t(language, 'diseaseSymptoms')} body={sym} />
      <Section title={t(language, 'diseaseTreatment')} body={tre} />
      <Section title={t(language, 'diseasePrevention')} body={pre} />

      {products.length > 0 ? (
        <View style={factsStyles.sectionBlock}>
          <Text style={[factsStyles.sectionTitle, textAlignStyle]}>
            {t(language, 'diseaseLocalProducts')}
          </Text>
          {products.map((p, i) => (
            <Text key={`${p}-${i}`} style={[factsStyles.bulletLine, textAlignStyle]}>
              {`\u2022 ${p}`}
            </Text>
          ))}
        </View>
      ) : null}

      {diseaseInfo.crda_contact ? (
        <View style={factsStyles.crdaBox}>
          <Text style={[factsStyles.crdaText, textAlignStyle]}>{t(language, 'crdaContactHint')}</Text>
        </View>
      ) : null}
    </View>
  );
}

function MLPredictionCard({ mlPrediction, mlTopPredictions, language }) {
  if (!mlPrediction) return null;

  const align = language === 'ar' ? 'right' : 'left';
  const textAlignStyle = { textAlign: align };
  const titleLabel = language === 'ar' ? 'تحليل النموذج' : 'Analyse du modèle';
  const confLabel = language === 'ar' ? 'الثقة' : 'Confiance';
  const altLabel = language === 'ar' ? 'احتمالات أخرى' : 'Autres possibilités';

  return (
    <Card style={mlStyles.card}>
      <Text style={[mlStyles.title, textAlignStyle]}>{titleLabel}</Text>

      <View style={mlStyles.mainPrediction}>
        <Text style={[mlStyles.plantName, textAlignStyle]}>{mlPrediction.plant}</Text>
        <Text style={[mlStyles.diseaseName, textAlignStyle]}>
          {mlPrediction.is_healthy
            ? (language === 'ar' ? 'سليم' : 'Sain')
            : mlPrediction.disease}
        </Text>
        <Text style={[mlStyles.confLabel, textAlignStyle]}>{confLabel}</Text>
        <ConfidenceBar confidence={mlPrediction.confidence} />
      </View>

      {mlTopPredictions?.length > 1 ? (
        <View style={mlStyles.altSection}>
          <Text style={[mlStyles.altTitle, textAlignStyle]}>{altLabel}</Text>
          {mlTopPredictions.slice(1, 4).map((pred, i) => (
            <View key={i} style={mlStyles.altRow}>
              <Text style={mlStyles.altName} numberOfLines={1}>
                {pred.plant} - {pred.is_healthy ? 'Sain' : pred.disease}
              </Text>
              <ConfidenceBar confidence={pred.confidence} />
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

export function ResultScreen({ navigation, route }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { language, addDiagnosis, history } = useApp();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };
  const { diagnosis, error, errorMessage, errorCode } = route.params || {};
  const imageHeight = Math.min(280, Math.round(width * 0.55));
  const diseaseInfo = resolveDiseaseInfoForDiagnosis(diagnosis);
  const [reportBusy, setReportBusy] = useState(false);

  if (error || !diagnosis) {
    const details =
      errorMessage === 'RATE_LIMIT'
        ? `\n${t(language, 'rateLimit')}`
        : errorCode === 'invalid_leaf'
          ? `\n${t(language, 'predictInvalidLeaf')}`
          : errorCode === 'network'
            ? `\n${t(language, 'analysisErrorNetwork')}`
            : errorCode === 'timeout'
              ? `\n${t(language, 'analysisErrorTimeout')}`
              : errorCode === 'http'
                ? `\n${t(language, 'analysisErrorHttp')}`
                : errorMessage
                  ? `\n${errorMessage}`
                  : '';
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea} edges={['bottom']}>
          <View style={styles.stackRoot}>
            <ScrollView
              contentContainerStyle={[
                styles.errorContainer,
                { paddingTop: stackBackContentPaddingTop(insets.top) },
              ]}
            >
              <Text style={styles.errorTitle}>{t(language, 'alertError')}</Text>
              <Text style={styles.errorBody} selectable>{`${t(language, 'alertErrorBody')}${details}`}</Text>
              <PrimaryButton
                title={t(language, 'retryPhoto')}
                onPress={() => navigation.navigate('MainTabs', { screen: 'Diagnose' })}
              />
            </ScrollView>
            <StackBackButton />
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  const isBlurry = diagnosis.imageQuality === 'blurred' || diagnosis.imageQuality === 'blurry';

  const handleSave = async () => {
    if (isImageAlreadyInHistory(history, diagnosis.imageUri)) {
      showInfoDialog(t(language, 'analysisAlreadySaved'), t(language, 'duplicateSaveTitle'));
      return;
    }
    await addDiagnosis(diagnosis);
    showInfoDialog(t(language, 'savedMessage'), t(language, 'saveSuccessTitle'));
  };

  const runReportAction = async (action) => {
    try {
      setReportBusy(true);
      await action({ diagnosis, diseaseInfo, language });
    } catch (err) {
      if (err?.code === 'POPUP_BLOCKED') {
        showInfoDialog(t(language, 'popupBlockedPdf'), t(language, 'exportPdfReport'));
      } else {
        showInfoDialog(t(language, 'reportExportFailed'), t(language, 'error'));
      }
    } finally {
      setReportBusy(false);
    }
  };

  const handleExportPdf = () => runReportAction(exportPlantReportPdfAsync);

  const sourceLabel = {
    ml: language === 'ar' ? 'نموذج IA' : 'Modèle IA',
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={styles.stackRoot}>
          <ScrollView
            style={styles.container}
            contentContainerStyle={[
              styles.content,
              { paddingTop: stackBackContentPaddingTop(insets.top) },
            ]}
          >
            <SectionHeader title={t(language, 'resultTitle')} align={align} />
      <Card style={styles.imageCard}>
        <Image
          source={{ uri: diagnosis.imageUri }}
          style={[styles.image, { height: imageHeight }]}
          resizeMode="contain"
        />
      </Card>

      {diagnosis.source ? (
        <View style={styles.sourceBadge}>
          <Text style={styles.sourceBadgeText}>
            {sourceLabel[diagnosis.source] || diagnosis.source}
          </Text>
        </View>
      ) : null}

      {isBlurry ? (
        <Card style={styles.warningCard}>
          <Text style={[styles.warningText, textAlignStyle]}>
            {t(language, 'imageQualityBad')}
          </Text>
          <PrimaryButton title={t(language, 'retryPhoto')} onPress={() => navigation.navigate('Diagnose')} />
        </Card>
      ) : null}

      <Card>
        <Text style={[styles.problemTitle, textAlignStyle]}>
          {diagnosis.plantName?.[language] || diagnosis.plantName?.fr || ''}
        </Text>
        <Text style={[styles.sectionBody, textAlignStyle]}>
          {diagnosis.healthStatus?.[language] || diagnosis.healthStatus?.fr || ''}
        </Text>
      </Card>

      <MLPredictionCard
        mlPrediction={diagnosis.mlPrediction}
        mlTopPredictions={diagnosis.mlTopPredictions}
        language={language}
      />

      <Card>
        <Text style={[styles.sectionTitle, textAlignStyle]}>
          {t(language, 'careTips')}
        </Text>
        {diseaseInfo ? (
          <CareTipsDiseaseContent diseaseInfo={diseaseInfo} language={language} />
        ) : (
          <Text style={[styles.sectionBody, textAlignStyle]}>
            {diagnosis.careTips?.[language] || diagnosis.careTips?.fr || ''}
          </Text>
        )}
      </Card>

      <PrimaryButton title={t(language, 'saveToHistory')} onPress={handleSave} />
      <PrimaryButton
        variant="outline"
        title={t(language, 'exportPdfReport')}
        onPress={handleExportPdf}
        disabled={reportBusy}
        style={styles.exportPdfButton}
      />
          </ScrollView>
          <StackBackButton />
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const factsStyles = StyleSheet.create({
  careTipsInner: {
    marginTop: spacing.xs,
    gap: 0,
  },
  metaLine: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
    marginBottom: 2,
  },
  sectionBlock: {
    marginTop: spacing.xs,
    gap: 4,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  sectionBody: {
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
  },
  bulletLine: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 20,
  },
  crdaBox: {
    marginTop: spacing.sm,
    padding: spacing.sm,
    backgroundColor: '#E8F5E9',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  crdaText: {
    fontSize: 13,
    color: colors.text,
    lineHeight: 18,
  },
});

const mlStyles = StyleSheet.create({
  card: {
    gap: spacing.sm,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  mainPrediction: {
    gap: spacing.xs,
  },
  plantName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
  },
  diseaseName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  confLabel: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  barContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  barTrack: {
    flex: 1,
    height: 8,
    backgroundColor: colors.border,
    borderRadius: 4,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
  },
  barLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    width: 40,
    textAlign: 'right',
  },
  altSection: {
    marginTop: spacing.xs,
    gap: spacing.xs,
  },
  altTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  altRow: {
    gap: 2,
  },
  altName: {
    fontSize: 12,
    color: colors.textMuted,
  },
});

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
    ...(Platform.OS === 'web' ? { maxHeight: '100vh' } : {}),
  },
  stackRoot: {
    flex: 1,
    position: 'relative',
    overflow: 'visible',
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
    ...(Platform.OS === 'web' ? { overflow: 'auto' } : {}),
  },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.lg * 2,
    gap: spacing.lg,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  imageCard: {
    padding: 0,
    overflow: 'hidden',
    borderRadius: radius.lg,
    backgroundColor: '#EEF2EC',
  },
  image: {
    width: '100%',
    backgroundColor: '#EEF2EC',
  },
  sourceBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primaryDark,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  sourceBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#fff',
  },
  warningCard: {
    backgroundColor: '#FFF2D7',
    gap: spacing.sm,
  },
  warningText: {
    fontSize: 14,
    color: colors.text,
    fontWeight: '600',
  },
  problemTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  sectionBody: {
    marginTop: spacing.xs,
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.sm,
  },
  errorBody: {
    fontSize: 14,
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  errorContainer: {
    flexGrow: 1,
    paddingHorizontal: layout.screenPadding,
    paddingVertical: layout.screenPadding * 2,
    justifyContent: 'center',
  },
  exportPdfButton: {
    alignSelf: 'stretch',
    marginTop: spacing.xs,
    borderRadius: 999,
    paddingVertical: spacing.sm + 2,
  },
});
