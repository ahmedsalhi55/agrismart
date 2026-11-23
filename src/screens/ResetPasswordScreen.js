import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { forgotPassword, resetPassword } from '../services/api';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { inputFont, typeStyle } from '../theme/type';

export function ResetPasswordScreen({ navigation, route }) {
  const { language } = useApp();
  const insets = useSafeAreaInsets();
  const email = route.params?.email || '';
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  function normalizeCode(value) {
    return String(value ?? '').replace(/\D/g, '').slice(0, 6);
  }

  function goToLogin() {
    // Keep the app underneath so a successful login can go back to it.
    navigation.reset({
      index: 1,
      routes: [{ name: 'MainTabs' }, { name: 'Login' }],
    });
  }

  const handleReset = async () => {
    const normalizedCode = normalizeCode(code);
    if (normalizedCode.length !== 6) {
      setError(t(language, 'enterCode'));
      return;
    }
    const meetsPasswordRules =
      newPassword.length >= 8 && /[a-zA-Z]/.test(newPassword) && /[0-9]/.test(newPassword);
    if (!meetsPasswordRules) {
      setError(t(language, 'passwordTooShort'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t(language, 'passwordMismatch'));
      return;
    }
    setError('');
    setLoading(true);
    try {
      await resetPassword({ email, code: normalizedCode, newPassword });
      setTimeout(goToLogin, 1800);
      Alert.alert(
        t(language, 'passwordChanged'),
        t(language, 'passwordChangedBody'),
        [{ text: 'OK', onPress: goToLogin }],
        { cancelable: false }
      );
    } catch (err) {
      const data = err?.response?.data;
      if (data?.error === 'VALIDATION_ERROR' && data?.details?.length) {
        setError(data.details.map((d) => d.message).join('\n'));
      } else if (data?.error === 'Invalid or expired code') {
        setError(t(language, 'invalidOrExpiredCode'));
      } else if (err?.message?.includes('Network')) {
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

  const handleResend = async () => {
    setResending(true);
    try {
      await forgotPassword({ email });
      Alert.alert(t(language, 'codeSent'), t(language, 'codeSentBody'));
    } catch {
      Alert.alert(t(language, 'error'), t(language, 'resendFailed'));
    } finally {
      setResending(false);
    }
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={styles.stackRoot}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: stackBackContentPaddingTop(insets.top) }]}>
          <SectionHeader
            title={t(language, 'resetTitle')}
            subtitle={`${t(language, 'resetCodeSent')} ${email}`}
          />
          <View style={styles.card}>
            <Text style={[typeStyle('smallStrong', language), styles.label]}>{t(language, 'verificationCodeLabel')}</Text>
            <TextInput
              value={code}
              onChangeText={(value) => setCode(normalizeCode(value))}
              keyboardType="number-pad"
              maxLength={6}
              style={[styles.input, inputFont(language), styles.codeInput]}
              placeholder="000000"
              placeholderTextColor={colors.textMuted}
            />
            <Text style={[typeStyle('smallStrong', language), styles.label]}>{t(language, 'newPasswordLabel')}</Text>
            <TextInput
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
              style={[styles.input, inputFont(language)]}
              placeholder={'\u2022'.repeat(8)}
              placeholderTextColor={colors.textMuted}
            />
            <Text style={[typeStyle('smallStrong', language), styles.label]}>{t(language, 'confirmPasswordLabel')}</Text>
            <TextInput
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
              style={[styles.input, inputFont(language)]}
              placeholder={'\u2022'.repeat(8)}
              placeholderTextColor={colors.textMuted}
            />
            {error ? <Text style={[typeStyle('small', language), styles.error]}>{error}</Text> : null}
            <PrimaryButton title={t(language, 'resetButton')} onPress={handleReset} disabled={loading} />
          </View>
          <TouchableOpacity onPress={handleResend} disabled={resending}>
            <Text style={[typeStyle('smallStrong', language), styles.link]}>
              {resending ? t(language, 'resending') : t(language, 'resendCode')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('Login')}>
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
  codeInput: {
    fontSize: 24,
    letterSpacing: 8,
    textAlign: 'center',
  },
  link: {
    color: colors.primary,
  },
  error: {
    color: colors.danger,
  },
});
