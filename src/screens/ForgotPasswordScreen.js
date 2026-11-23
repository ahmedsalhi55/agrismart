import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { forgotPassword } from '../services/api';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { inputFont, typeStyle } from '../theme/type';

export function ForgotPasswordScreen({ navigation }) {
  const { language } = useApp();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!email.trim()) {
      setError(t(language, 'enterEmail'));
      return;
    }
    setError('');
    setLoading(true);
    try {
      await forgotPassword({ email: email.trim() });
      navigation.navigate('ResetPassword', { email: email.trim() });
    } catch (err) {
      const data = err?.response?.data;
      if (data?.error === 'VALIDATION_ERROR' && data?.details?.length) {
        setError(data.details.map((d) => d.message).join('\n'));
      } else if (
        err?.message?.includes('Network') ||
        err?.code === 'ECONNABORTED'
      ) {
        setError(t(language, 'networkError'));
      } else if (data?.error) {
        setError(data.error);
      } else {
        setError(t(language, 'genericError'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={styles.stackRoot}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: stackBackContentPaddingTop(insets.top) }]}>
          <SectionHeader title={t(language, 'forgotTitle')} subtitle={t(language, 'forgotSubtitle')} />
          <View style={styles.card}>
            <Text style={[typeStyle('smallStrong', language), styles.label]}>{t(language, 'emailLabel')}</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              style={[styles.input, inputFont(language)]}
              placeholder="ex: farmer@mail.com"
              placeholderTextColor={colors.textMuted}
            />
            {error ? <Text style={[typeStyle('small', language), styles.error]}>{error}</Text> : null}
            <PrimaryButton title={t(language, 'sendCodeButton')} onPress={handleSubmit} disabled={loading} />
          </View>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={[typeStyle('smallStrong', language), styles.link]}>{t(language, 'backToLogin')}</Text>
          </TouchableOpacity>
        </ScrollView>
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
  stackRoot: {
    flex: 1,
    position: 'relative',
    overflow: 'visible',
  },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: layout.screenPadding,
    gap: spacing.lg,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.lg,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: {
    color: colors.text,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.sm,
    color: colors.text,
    backgroundColor: colors.surfaceAlt,
  },
  link: {
    color: colors.primary,
  },
  error: {
    color: colors.danger,
  },
});
