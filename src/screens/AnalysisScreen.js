import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton } from '../components/PrimaryButton';
import { StackBackButton } from '../components/StackBackButton';
import { analyzeImage } from '../services/mlService';
import { classifyAnalysisError } from '../utils/analysisErrors';
import { getDiseaseInfoFromPrediction } from '../utils/diseaseLookup';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';

export function AnalysisScreen({ navigation, route }) {
  const { image } = route.params || {};
  const { language, authToken } = useApp();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState('ml');
  const [errorCode, setErrorCode] = useState(null);

  useEffect(() => {
    const runAnalysis = async () => {
      if (!image) {
        navigation.replace('Diagnose');
        return;
      }
      setErrorCode(null);
      try {
        setStep('ml');
        const result = await analyzeImage({ ...image, authToken });
        setStep('done');

        const mlPrediction = result.ml_prediction || null;
        const diseaseInfo = getDiseaseInfoFromPrediction(mlPrediction);

        const diagnosis = {
          id: `diag-${Date.now()}`,
          createdAt: new Date().toISOString(),
          imageUri: image.uri,
          plantName: result.plant_name || result.plantName || { ar: '', fr: '' },
          healthStatus: result.health_status || result.healthStatus || { ar: '', fr: '' },
          careTips: result.care_tips || result.careTips || { ar: '', fr: '' },
          mlPrediction,
          mlTopPredictions: result.ml_top_predictions || null,
          diseaseInfo,
          source: result.source || 'unknown',
        };

        navigation.replace('Result', { diagnosis });
      } catch (error) {
        if (error.isLeafValidation && error.mlErrorBody?.valid === false) {
          setErrorCode('invalid_leaf');
          return;
        }
        const classifiedCode = classifyAnalysisError(error);
        navigation.replace('Result', {
          error: true,
          errorCode: classifiedCode,
          errorMessage: error?.message || '',
        });
      }
    };

    runAnalysis();
  }, [image, navigation, authToken]);

  const stepLabels = {
    ml: language === 'ar' ? 'تحليل بالذكاء الاصطناعي...' : 'Analyse par le modèle IA...',
    done: language === 'ar' ? 'جاري التحضير...' : 'Préparation...',
  };

  if (errorCode === 'invalid_leaf') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={styles.overlayRoot}>
          <ScrollView
            contentContainerStyle={[
              styles.errorContainer,
              { paddingTop: stackBackContentPaddingTop(insets.top) },
            ]}
          >
            <Text style={styles.errorTitle}>{t(language, 'alertError')}</Text>
            <Text style={styles.errorBody} selectable>
              {t(language, 'alertErrorBody')}
            </Text>
            <Text style={styles.errorBody} selectable>
              {t(language, 'predictInvalidLeaf')}
            </Text>
            <PrimaryButton
              title={t(language, 'retryPhoto')}
              onPress={() => navigation.navigate('MainTabs', { screen: 'Diagnose' })}
            />
          </ScrollView>
          <StackBackButton />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <View style={styles.overlayRoot}>
        <View style={styles.container}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.title}>{t(language, 'analysisTitle')}</Text>
          <Text style={styles.subtitle}>{stepLabels[step] || t(language, 'analysisSubtitle')}</Text>
        </View>
        <StackBackButton />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  overlayRoot: {
    flex: 1,
    position: 'relative',
    overflow: 'visible',
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  title: {
    marginTop: spacing.md,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    marginTop: spacing.xs,
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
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
});
