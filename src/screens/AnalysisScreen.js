import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StackBackButton } from '../components/StackBackButton';
import { analyzeImage } from '../services/mlService';
import { classifyAnalysisError } from '../utils/analysisErrors';
import { getDiseaseInfoFromPrediction } from '../utils/diseaseLookup';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';

export function AnalysisScreen({ navigation, route }) {
  const { image } = route.params || {};
  const { language, authToken } = useApp();
  const [step, setStep] = useState('ml');

  useEffect(() => {
    const runAnalysis = async () => {
      if (!image) {
        navigation.replace('Diagnose');
        return;
      }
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
        const errorCode = classifyAnalysisError(error);
        navigation.replace('Result', {
          error: true,
          errorCode,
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
});
