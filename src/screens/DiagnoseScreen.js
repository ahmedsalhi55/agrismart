import { useState } from 'react';
import { ActivityIndicator, Alert, Image, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Card } from '../components/Card';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';
import { prepareImageForUpload } from '../utils/image';

function getLastResultLabel(diagnosis, language) {
  const plant = diagnosis?.plantName?.[language] || diagnosis?.plantName?.fr;
  const status = diagnosis?.healthStatus?.[language] || diagnosis?.healthStatus?.fr;
  if (plant && status) return `${plant} — ${status}`;
  if (plant) return plant;
  return t(language, 'noDiagnosisYet');
}

function getHealthColor(diagnosis) {
  const status = diagnosis?.healthStatus?.fr || '';
  if (status.toLowerCase().includes('sain')) return colors.primary;
  return colors.warning;
}

export function DiagnoseScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const { language, history } = useApp();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };
  const [previewData, setPreviewData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const imageHeight = Math.min(320, Math.round(width * 0.6));
  const placeholderHeight = Math.min(260, Math.round(width * 0.5));
  const lastDiagnosis = history[0];

  const handleImage = async (pickerResult) => {
    if (pickerResult.canceled || !pickerResult.assets?.length) {
      return;
    }
    const asset = pickerResult.assets[0];
    setPreviewData({
      uri: asset.uri,
      base64: asset.base64 || null,
      mimeType: asset.mimeType || 'image/jpeg',
    });
  };

  const startAnalysis = async () => {
    if (!previewData?.uri) {
      Alert.alert(t(language, 'selectPhotoTitle'), t(language, 'selectPhotoBody'));
      return;
    }
    setStatusMessage(t(language, 'preparingImage'));
    setLoading(true);
    try {
      const prepared = previewData.base64
        ? { uri: previewData.uri, base64: previewData.base64, mimeType: previewData.mimeType }
        : await prepareImageForUpload(previewData.uri);
      setStatusMessage(t(language, 'sendingToAi'));
      navigation.navigate('Analysis', { image: prepared });
    } catch (error) {
      console.error('Image preparation failed', error);
      Alert.alert(
        t(language, 'alertError'),
        `${t(language, 'alertErrorBody')}${error?.message ? `\n${error.message}` : ''}`
      );
    } finally {
      setLoading(false);
      setStatusMessage('');
    }
  };

  const clearPreview = () => {
    setPreviewData(null);
  };

  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t(language, 'alertError'), t(language, 'alertErrorBody'));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.8,
      allowsEditing: true,
      base64: true,
    });
    await handleImage(result);
  };

  const pickFromGallery = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t(language, 'alertError'), t(language, 'alertErrorBody'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      quality: 0.8,
      allowsEditing: true,
      base64: true,
    });
    await handleImage(result);
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <SectionHeader title={t(language, 'diagnoseTitle')} subtitle={t(language, 'diagnoseSubtitle')} align={align} />
      <View style={styles.preview}>
        {previewData?.uri ? (
          <Image source={{ uri: previewData.uri }} style={[styles.previewImage, { height: imageHeight }]} resizeMode="contain" />
        ) : (
          <View style={[styles.placeholder, { height: placeholderHeight }]}>
            <Text style={[styles.placeholderText, textAlignStyle]}>
              {t(language, 'diagnoseSubtitle')}
            </Text>
          </View>
        )}
      </View>
      {lastDiagnosis ? (
        <TouchableOpacity onPress={() => navigation.navigate('Result', { diagnosis: lastDiagnosis })}>
          <Card style={styles.lastResultCard}>
            <Text style={[styles.lastResultTitle, textAlignStyle]}>
              {t(language, 'lastResult')}
            </Text>
            <Text style={[styles.lastResultName, textAlignStyle, { color: getHealthColor(lastDiagnosis) }]}>
              {getLastResultLabel(lastDiagnosis, language)}
            </Text>
            <Text style={[styles.lastResultMeta, textAlignStyle]}>
              {new Date(lastDiagnosis.createdAt).toLocaleDateString()}
            </Text>
          </Card>
        </TouchableOpacity>
      ) : null}

      <View style={styles.actions}>
        {previewData?.uri ? (
          <>
            <PrimaryButton title={t(language, 'analyzePhoto')} onPress={startAnalysis} disabled={loading} />
            <PrimaryButton title={t(language, 'chooseAnother')} onPress={clearPreview} disabled={loading} style={styles.secondaryButton} />
          </>
        ) : (
          <>
            <PrimaryButton title={t(language, 'takePhoto')} onPress={takePhoto} disabled={loading} />
            <PrimaryButton title={t(language, 'chooseGallery')} onPress={pickFromGallery} disabled={loading} style={styles.secondaryButton} />
          </>
        )}
      </View>
      {loading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.loadingText, textAlignStyle]}>{statusMessage || t(language, 'analysisPreparing')}</Text>
        </View>
      ) : null}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingVertical: layout.screenPadding,
    gap: spacing.lg,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  preview: {
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  previewImage: {
    width: '100%',
    backgroundColor: '#EEF2EC',
    borderRadius: radius.lg,
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
    backgroundColor: colors.surfaceAlt,
  },
  placeholderText: {
    fontSize: 14,
    color: colors.textMuted,
  },
  actions: {
    gap: spacing.md,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  secondaryButton: {
    backgroundColor: colors.primaryDark,
  },
  lastResultCard: {
    backgroundColor: colors.surfaceAlt,
    gap: spacing.xs,
  },
  lastResultTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
  },
  lastResultName: {
    fontSize: 16,
    fontWeight: '700',
  },
  lastResultMeta: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
