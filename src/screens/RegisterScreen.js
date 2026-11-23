import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { registerUser } from '../services/api';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { inputFont, typeStyle } from '../theme/type';

export function RegisterScreen({ navigation }) {
  const { language } = useApp();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    setError('');
    setLoading(true);
    try {
      await registerUser({ email: email.trim(), username: username.trim(), password });
      navigation.navigate('Login');
    } catch (err) {
      const data = err?.response?.data;
      if (data?.error === 'VALIDATION_ERROR' && data?.details?.length) {
        const messages = data.details.map((d) => d.message);
        setError(messages.join('\n'));
      } else if (data?.duplicateField === 'email') {
        setError(t(language, 'duplicateEmail'));
      } else if (data?.duplicateField === 'username') {
        setError(t(language, 'duplicateUsername'));
      } else if (data?.error) {
        setError(data.error);
      } else if (err?.message?.includes('Network')) {
        setError(t(language, 'networkError'));
      } else {
        setError(t(language, 'registerFailed'));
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
          <SectionHeader title={t(language, 'registerTitle')} subtitle={t(language, 'registerSubtitle')} />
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
            <Text style={[typeStyle('smallStrong', language), styles.label]}>{t(language, 'usernameLabel')}</Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              style={[styles.input, inputFont(language)]}
              placeholder="ex: taha"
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
            <PrimaryButton title={t(language, 'registerButton')} onPress={handleRegister} disabled={loading} />
          </View>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={[typeStyle('smallStrong', language), styles.link]}>{t(language, 'alreadyHaveAccount')}</Text>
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
