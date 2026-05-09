import { useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { loginUser } from '../services/api';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';

export function LoginScreen({ navigation }) {
  const { language, login } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const data = await loginUser({ email: email.trim(), password });
      if (!data.token) {
        setError(t(language, 'loginFailed'));
        return;
      }
      await login(data.token, { usernameHint: data.user?.username });
    } catch (err) {
      const data = err?.response?.data;
      if (data?.error === 'VALIDATION_ERROR' && data?.details?.length) {
        const messages = data.details.map((d) => d.message);
        setError(messages.join('\n'));
      } else if (data?.error) {
        setError(data.error);
      } else if (err?.message?.includes('Network')) {
        setError(t(language, 'networkError'));
      } else {
        setError(t(language, 'invalidCredentials'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
        <SectionHeader title={t(language, 'loginTitle')} subtitle={t(language, 'loginSubtitle')} />
        <View style={styles.card}>
          <Text style={styles.label}>{t(language, 'emailLabel')}</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
            placeholder="ex: farmer@mail.com"
            placeholderTextColor={colors.textMuted}
          />
          <Text style={styles.label}>{t(language, 'passwordLabel')}</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            style={styles.input}
            placeholder={'\u2022'.repeat(8)}
            placeholderTextColor={colors.textMuted}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton title={t(language, 'loginButton')} onPress={handleLogin} disabled={loading} />
          <TouchableOpacity onPress={() => navigation.navigate('ForgotPassword')}>
            <Text style={styles.forgotLink}>{t(language, 'forgotPasswordLink')}</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={() => navigation.navigate('Register')}>
          <Text style={styles.link}>{t(language, 'createAccountLink')}</Text>
        </TouchableOpacity>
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
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingVertical: layout.screenPadding,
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
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.sm,
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.surfaceAlt,
  },
  link: {
    color: colors.primary,
    fontWeight: '700',
  },
  forgotLink: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: 'right',
    marginTop: spacing.xs,
  },
  error: {
    color: colors.danger,
    fontSize: 12,
  },
});
