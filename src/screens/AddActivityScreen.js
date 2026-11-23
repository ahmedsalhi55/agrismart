import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenBackground } from '../components/ScreenBackground';
import { PrimaryButton } from '../components/PrimaryButton';
import { StackBackButton } from '../components/StackBackButton';
import { Chip, SectionLabel, T } from '../components/agri';
import { useApp } from '../context/AppContext';
import { ACTIVITY_TYPES, isoDaysAgo } from '../agri/notebook';
import { tunisNow } from '../agri/engine';
import { CROPS, cropName } from '../agri/crops';
import { t, tf } from '../i18n/strings';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';
import { inputFont } from '../theme/type';
import { cropPicture } from '../theme/cropIcons';

/** Log farm work in three taps (type, crop, day); the note is optional. */
export function AddActivityScreen({ navigation }) {
  const { language, farm, addActivity } = useApp();
  const insets = useSafeAreaInsets();
  const crops = (farm?.crops || []).filter((c) => CROPS[c]);
  const [type, setType] = useState(null);
  const [crop, setCrop] = useState(crops.length === 1 ? crops[0] : null);
  const [daysAgo, setDaysAgo] = useState(0);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const today = tunisNow().date;

  const dayLabel = (n) => (n === 0 ? t(language, 'common.today') : n === 1 ? t(language, 'common.yesterday') : tf(language, 'common.daysAgo', { n }));

  const save = async () => {
    setSaving(true);
    try {
      await addActivity({
        type,
        crop,
        note: note.trim() || null,
        at: daysAgo === 0 ? new Date().toISOString() : isoDaysAgo(today, daysAgo),
      });
      navigation.goBack();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenBackground>
      <SafeAreaView edges={['bottom']} style={styles.safe}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: stackBackContentPaddingTop(insets.top) }]} keyboardShouldPersistTaps="handled">
          <T language={language} variant="title" accessibilityRole="header">
            {t(language, 'nb.add')}
          </T>

          <SectionLabel language={language}>{t(language, 'act.type')}</SectionLabel>
          <View style={styles.wrap}>
            {ACTIVITY_TYPES.map((a) => (
              <Chip key={a.id} icon={a.icon} label={t(language, `act.${a.id}`)} selected={type === a.id} onPress={() => setType(a.id)} />
            ))}
          </View>

          {crops.length > 1 ? (
            <>
              <SectionLabel language={language}>{t(language, 'act.crop')}</SectionLabel>
              <View style={styles.wrap}>
                {crops.map((c) => (
                  <Chip key={c} picture={cropPicture(c)} label={cropName(c, language)} selected={crop === c} onPress={() => setCrop(crop === c ? null : c)} />
                ))}
              </View>
            </>
          ) : null}

          <SectionLabel language={language}>{t(language, 'act.when')}</SectionLabel>
          <View style={styles.wrap}>
            {[0, 1, 2, 3, 5, 7].map((n) => (
              <Chip key={n} label={dayLabel(n)} selected={daysAgo === n} onPress={() => setDaysAgo(n)} />
            ))}
          </View>

          <SectionLabel language={language}>{`${t(language, 'act.note')} (${t(language, 'common.optional')})`}</SectionLabel>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder={t(language, 'act.notePlaceholder')}
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={500}
            style={[styles.input, inputFont(language), { textAlign: language === 'ar' ? 'right' : 'left' }]}
          />

          <PrimaryButton
            title={t(language, 'common.save')}
            variant="accent"
            icon="checkmark"
            disabled={!type}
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
  safe: { flex: 1 },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.xxl,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  input: {
    minHeight: 96,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    textAlignVertical: 'top',
  },
});
