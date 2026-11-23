import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenBackground } from '../components/ScreenBackground';
import { PrimaryButton } from '../components/PrimaryButton';
import { StackBackButton } from '../components/StackBackButton';
import { Chip, SectionLabel, T } from '../components/agri';
import { useApp } from '../context/AppContext';
import { addDays } from '../agri/tasks';
import { tunisNow } from '../agri/engine';

import { t, tf } from '../i18n/strings';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';
import { typeStyle } from '../theme/type';
import { cropPicture } from '../theme/cropIcons';

const WHEN = [0, 1, 3, 7, 14, 30];

/** A reminder: what, when (chips, no date picker), optionally which plot. */
export function AddTaskScreen({ navigation }) {
  const { language, farm, addTask } = useApp();
  const insets = useSafeAreaInsets();
  const plots = farm?.plots || [];
  const [title, setTitle] = useState('');
  const [inDays, setInDays] = useState(1);
  const [plotId, setPlotId] = useState(null);
  const [saving, setSaving] = useState(false);
  const label = (n) => (n === 0 ? t(language, 'common.today') : n === 1 ? t(language, 'common.tomorrow') : tf(language, 'tasks.inDays', { n }));

  const save = async () => {
    setSaving(true);
    try {
      await addTask({ title: title.trim(), due: addDays(tunisNow().date, inDays), plotId });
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
            {t(language, 'tasks.add')}
          </T>

          <SectionLabel language={language}>{t(language, 'tasks.what')}</SectionLabel>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={t(language, 'tasks.titlePlaceholder')}
            placeholderTextColor={colors.textMuted}
            maxLength={80}
            style={[styles.input, typeStyle('body', language), { textAlign: language === 'ar' ? 'right' : 'left' }]}
          />

          <SectionLabel language={language}>{t(language, 'tasks.when')}</SectionLabel>
          <View style={styles.wrap}>
            {WHEN.map((n) => (
              <Chip key={n} language={language} label={label(n)} selected={inDays === n} onPress={() => setInDays(n)} />
            ))}
          </View>

          {plots.length ? (
            <>
              <SectionLabel language={language}>{t(language, 'tasks.plot')}</SectionLabel>
              <View style={styles.wrap}>
                {plots.map((p) => (
                  <Chip
                    key={p.id}
                    language={language}
                    picture={cropPicture(p.crop)}
                    label={p.name}
                    selected={plotId === p.id}
                    onPress={() => setPlotId(plotId === p.id ? null : p.id)}
                  />
                ))}
              </View>
            </>
          ) : null}

          {Platform.OS !== 'web' ? (
            <T language={language} variant="small" style={{ marginTop: spacing.md }}>
              {t(language, 'tasks.notifyNote')}
            </T>
          ) : null}

          <PrimaryButton
            title={t(language, 'common.save')}
            variant="accent"
            icon="checkmark"
            disabled={!title.trim()}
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
