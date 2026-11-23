import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenBackground } from '../components/ScreenBackground';
import { PrimaryButton } from '../components/PrimaryButton';
import { StackBackButton } from '../components/StackBackButton';
import { Chip, SectionLabel, T } from '../components/agri';
import { useApp } from '../context/AppContext';
import { CROPS, CROP_IDS, cropName } from '../agri/crops';
import { t } from '../i18n/strings';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';
import { typeStyle } from '../theme/type';
import { cropPicture } from '../theme/cropIcons';

/** A plot: a name, a crop, and an optional area that turns mm into litres. */
export function AddPlotScreen({ navigation }) {
  const { language, farm, addPlot } = useApp();
  const insets = useSafeAreaInsets();
  const farmCrops = (farm?.crops || []).filter((c) => CROPS[c]);
  const order = [...farmCrops, ...CROP_IDS.filter((c) => !farmCrops.includes(c))];
  const [name, setName] = useState('');
  const [crop, setCrop] = useState(farmCrops[0] || null);
  const [area, setArea] = useState('');
  const [saving, setSaving] = useState(false);
  const areaNum = area.trim() ? Number(area.replace(',', '.')) : null;
  const areaValid = areaNum === null || (Number.isFinite(areaNum) && areaNum > 0 && areaNum <= 10_000_000);
  const dir = { textAlign: language === 'ar' ? 'right' : 'left' };

  const save = async () => {
    setSaving(true);
    try {
      await addPlot({ name: name.trim(), crop, areaM2: areaNum });
      navigation.goBack();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenBackground>
      <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: stackBackContentPaddingTop(insets.top) }]} keyboardShouldPersistTaps="handled">
          <T language={language} variant="title" accessibilityRole="header">
            {t(language, 'plots.add')}
          </T>

          <SectionLabel language={language}>{t(language, 'plots.name')}</SectionLabel>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t(language, 'plots.namePlaceholder')}
            placeholderTextColor={colors.textMuted}
            maxLength={40}
            style={[styles.input, typeStyle('body', language), dir]}
          />

          <SectionLabel language={language}>{t(language, 'plots.crop')}</SectionLabel>
          <View style={styles.wrap}>
            {order.map((c) => (
              <Chip key={c} language={language} picture={cropPicture(c)} label={cropName(c, language)} selected={crop === c} onPress={() => setCrop(c)} />
            ))}
          </View>

          <SectionLabel language={language}>{t(language, 'plots.area')}</SectionLabel>
          <TextInput
            value={area}
            onChangeText={setArea}
            keyboardType="numeric"
            placeholder="500"
            placeholderTextColor={colors.textMuted}
            maxLength={9}
            style={[styles.input, typeStyle('body', language), dir, !areaValid && { borderColor: colors.danger }]}
          />
          <T language={language} variant="small" style={{ marginTop: spacing.xs }}>
            {t(language, 'plots.areaHint')}
          </T>

          <PrimaryButton
            title={t(language, 'common.save')}
            variant="accent"
            icon="checkmark"
            disabled={!name.trim() || !crop || !areaValid}
            busy={saving}
            onPress={save}
            style={{ marginTop: spacing.xl }}
          />
        </ScrollView>
        <StackBackButton />
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.xxl, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  input: {
    minHeight: layout.touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
  },
});
