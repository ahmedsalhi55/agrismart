import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { StackBackButton } from '../components/StackBackButton';
import { analyzeImage } from '../services/mlService';
import { classifyAnalysisError } from '../utils/analysisErrors';
import { getDiseaseInfoFromPrediction } from '../utils/diseaseLookup';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';

export function AnalysisScreen({ navigation, route }) {
  const { image } = route.params || {};
  const { language, authToken } = useApp();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState('ml');
  const [errorCode, setErrorCode] = useState(null);
  const [invalidLeafMessage, setInvalidLeafMessage] = useState(null);

  useEffect(() => {
    const runAnalysis = async () => {
      if (!image) {
        navigation.replace('Diagnose');
        return;
      }
      setErrorCode(null);
      setInvalidLeafMessage(null);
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
          setInvalidLeafMessage(error.mlErrorBody?.message || null);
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
    const invalidLeafTitle = language === 'ar' ? 'صورة غير صالحة' : 'Photo non valide';
    // Show server message if available, fallback to localized string
    const errorMsg = invalidLeafMessage || t(language, 'predictInvalidLeaf');
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea} edges={['bottom']}>
          <View style={styles.overlayRoot}>
            <ScrollView
              style={styles.leafErrorScroll}
              contentContainerStyle={[
                styles.leafErrorScrollContent,
                { paddingTop: stackBackContentPaddingTop(insets.top) },
              ]}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.leafErrorInner}>
                <View style={styles.leafIconCircle}>
                  <View style={styles.leafIconLayer}>
                    <Ionicons name="leaf-outline" size={48} color="#1a3c2e" />
                    <View style={styles.leafWarningBadge} accessibilityLabel="Warning">
                      <Ionicons name="alert-circle" size={22} color="#C62828" />
                    </View>
                  </View>
                </View>
                <Text style={styles.leafErrorTitle}>{invalidLeafTitle}</Text>
                <Text style={styles.leafErrorSubtitle}>{errorMsg}</Text>
                <PrimaryButton
                  style={styles.leafRetryButton}
                  title={t(language, 'retryPhoto')}
                  onPress={() => navigation.navigate('MainTabs', { screen: 'Diagnose' })}
                />
              </View>
            </ScrollView>
            <StackBackButton />
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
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
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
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
  leafErrorScroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  leafErrorScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'transparent',
  },
  leafErrorInner: {
    width: '100%',
    alignItems: 'center',
  },
  leafIconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#FFF3F3',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  leafIconLayer: {
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leafWarningBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2,
    elevation: 2,
  },
  leafErrorTitle: {
    fontWeight: 'bold',
    fontSize: 22,
    color: '#1a3c2e',
    marginTop: 24,
    textAlign: 'center',
  },
  leafErrorSubtitle: {
    fontSize: 15,
    color: '#666',
    textAlign: 'center',
    marginHorizontal: 24,
    marginTop: 12,
    lineHeight: 22,
  },
  leafRetryButton: {
    marginTop: 32,
    width: '100%',
    alignSelf: 'stretch',
  },
});
