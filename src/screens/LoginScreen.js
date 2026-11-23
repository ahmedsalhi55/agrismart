import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';

const AUTH_ROUTES = ['Login', 'Register', 'ForgotPassword', 'ResetPassword'];
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { loginUser } from '../services/api';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { inputFont, typeStyle } from '../theme/type';

export function LoginScreen({ navigation }) {
  const { language, login } = useApp();
  const insets = useSafeAreaInsets();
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
      // Login is opened on demand (e.g. from Diagnose), possibly via Register or
      // ForgotPassword. Pop every auth screen so the farmer lands where they started.
      const routes = navigation.getState()?.routes || [];
      let authOnTop = 0;
      for (let i = routes.length - 1; i >= 0 && AUTH_ROUTES.includes(routes[i].name); i -= 1) authOnTop += 1;
      if (authOnTop > 0 && authOnTop < routes.length) navigation.pop(authOnTop);
      else navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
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
      <SafeAreaView edges={navigation.canGoBack() ? ['bottom'] : ['top', 'bottom']} style={styles.safeArea}>
        <ScrollView contentContainerStyle={[styles.content, navigation.canGoBack() ? { paddingTop: stackBackContentPaddingTop(insets.top) } : null]}>
        <SectionHeader title={t(language, 'loginTitle')} subtitle={t(language, 'loginSubtitle')} />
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
          <Text style={[typeStyle('smallStrong', language), styles.label]}>{t(language, 'passwordLabel')}</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            style={[styles.input, inputFont(language)]}
            placeholder={'\u2022'.repeat(8)}
            placeholderTextColor={colors.textMuted}
          />
          {error ? <Text style={[typeStyle('small', language), styles.error]}>{error}</Text> : null}
          <PrimaryButton title={t(language, 'loginButton')} onPress={handleLogin} disabled={loading} />
          <TouchableOpacity onPress={() => navigation.navigate('ForgotPassword')}>
            <Text style={[typeStyle('small', language), styles.forgotLink]}>{t(language, 'forgotPasswordLink')}</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={() => navigation.navigate('Register')}>
          <Text style={[typeStyle('smallStrong', language), styles.link]}>{t(language, 'createAccountLink')}</Text>
        </TouchableOpacity>
        </ScrollView>
        {navigation.canGoBack() ? <StackBackButton /> : null}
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
  forgotLink: {
    color: colors.textMuted,
    textAlign: 'right',
    marginTop: spacing.xs,
  },
  error: {
    color: colors.danger,
  },
});
