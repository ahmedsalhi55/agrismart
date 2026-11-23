import { useCallback, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { StackBackButton } from '../components/StackBackButton';
import { PROFILE_PIC_STORAGE_KEY, USERNAME_STORAGE_KEY } from '../constants/profileStorageKeys';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { updateUserProfileUsername } from '../services/api';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { inputFont, typeStyle } from '../theme/type';

const AVATAR_SIZE = 100;

function getInitials(name) {
  const trimmed = (name ?? '').trim();
  if (!trimmed) return '';
  const parts = trimmed.split(/\s+/).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join('') || '';
}

function validateUsername(value) {
  if (typeof value !== 'string') return false;
  const s = value.trim();
  if (s.length < 2 || s.length > 50) return false;
  return /^[\p{L}0-9_]+$/u.test(s);
}

export function ProfileSettingsScreen() {
  const insets = useSafeAreaInsets();
  const { language, syncProfileUsername, profileUsername } = useApp();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };
  const isRtl = language === 'ar';

  const [profileUri, setProfileUri] = useState(null);
  const [username, setUsername] = useState('');
  const [usernameError, setUsernameError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const pic = await AsyncStorage.getItem(PROFILE_PIC_STORAGE_KEY);
        const storedName =
          profileUsername.trim() || ((await AsyncStorage.getItem(USERNAME_STORAGE_KEY)) ?? '');
        if (!cancelled) {
          setProfileUri(pic || null);
          setUsername(storedName);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [profileUsername])
  );

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
    });
    if (result.canceled || !result.assets?.length) return;
    const uri = result.assets[0]?.uri;
    if (!uri) return;
    setProfileUri(uri);
    await AsyncStorage.setItem(PROFILE_PIC_STORAGE_KEY, uri);
  };

  const handleSaveUsername = async () => {
    setUsernameError('');
    const trimmed = username.trim();
    if (!validateUsername(trimmed)) {
      setUsernameError(t(language, 'usernameInvalidProfile'));
      return;
    }
    try {
      await updateUserProfileUsername(trimmed);
      await syncProfileUsername(trimmed);
      setUsername(trimmed);
      Alert.alert(t(language, 'profileUpdatedSuccess'));
    } catch (err) {
      const data = err?.response?.data;
      if (data?.duplicateField === 'username') {
        setUsernameError(t(language, 'duplicateUsername'));
      } else if (data?.error === 'VALIDATION_ERROR' && data?.details?.length) {
        setUsernameError(data.details.map((d) => d.message).join('\n'));
      } else if (err?.message?.includes('Network')) {
        setUsernameError(t(language, 'networkError'));
      } else {
        setUsernameError(t(language, 'genericError'));
      }
    }
  };

  const displayName =
    username.trim().length > 0 ? username.trim() : t(language, 'profileDefaultName');
  const initials = getInitials(username.trim().length > 0 ? username : displayName);

  const badgeCornerStyle = isRtl ? { left: 2, right: undefined } : { right: 2, left: undefined };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={styles.flex}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingTop: stackBackContentPaddingTop(insets.top) },
          ]}
        >
          <Text style={[typeStyle('title', language), styles.screenTitle, textAlignStyle]}>{t(language, 'profileSettingsTitle')}</Text>

          <View style={styles.avatarBlock}>
            <TouchableOpacity
              onPress={pickImage}
              activeOpacity={0.85}
              style={styles.avatarTouchable}
              accessibilityRole="button"
              accessibilityLabel={t(language, 'profilePictureChange')}
            >
              <View style={styles.avatarCircle}>
                {profileUri ? (
                  <Image source={{ uri: profileUri }} style={styles.avatarImage} />
                ) : initials ? (
                  <Text style={[typeStyle('display', language), styles.avatarInitials]}>{initials}</Text>
                ) : (
                  <Ionicons name="person" size={44} color={colors.textMuted} />
                )}
              </View>
              <View style={[styles.avatarBadge, badgeCornerStyle]}>
                <Ionicons name="camera" size={16} color={colors.surface} />
              </View>
            </TouchableOpacity>
          </View>

          <Text style={[typeStyle('smallStrong', language), styles.fieldLabel, textAlignStyle]}>{t(language, 'usernameLabel')}</Text>
          <TextInput
            value={username}
            onChangeText={(v) => {
              setUsername(v);
              if (usernameError) setUsernameError('');
            }}
            style={[styles.input, inputFont(language), textAlignStyle]}
            placeholder={t(language, 'profileDefaultName')}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={50}
          />
          {usernameError ? (
            <Text style={[typeStyle('small', language), styles.inlineError, textAlignStyle]}>{usernameError}</Text>
          ) : null}

          <PrimaryButton title={t(language, 'saveProfile')} onPress={handleSaveUsername} />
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
  flex: {
    flex: 1,
    position: 'relative',
  },
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: layout.screenPadding,
    gap: spacing.md,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  screenTitle: {
    color: colors.text,
    marginBottom: spacing.sm,
  },
  avatarBlock: {
    alignItems: 'center',
    marginVertical: spacing.md,
  },
  avatarTouchable: {
    width: AVATAR_SIZE + 8,
    height: AVATAR_SIZE + 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCircle: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 2,
    borderColor: colors.border,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    color: colors.primary,
  },
  avatarBadge: {
    position: 'absolute',
    bottom: 2,
    backgroundColor: colors.primary,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.surface,
  },
  fieldLabel: {
    color: colors.text,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.sm,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  inlineError: {
    color: colors.danger,
  },
});
