import { useCallback, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '../components/Card';
import { PrimaryButton } from '../components/PrimaryButton';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { PROFILE_PIC_STORAGE_KEY } from '../constants/profileStorageKeys';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';

function getSafeInitial(name) {
  const t = String(name ?? '').trim();
  if (!t) return '?';
  return t.slice(0, 1).toUpperCase();
}

export function SettingsScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { language, logout, profileUsername } = useApp();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };
  const isRtl = language === 'ar';

  const [avatarUri, setAvatarUri] = useState(null);

  const loadProfile = useCallback(async () => {
    const pic = await AsyncStorage.getItem(PROFILE_PIC_STORAGE_KEY);
    setAvatarUri(pic || null);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadProfile();
    }, [loadProfile])
  );

  const usernameLine =
    profileUsername.trim().length > 0 ? profileUsername.trim() : t(language, 'profileDefaultName');

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <View style={styles.flex}>
        <ScrollView
          style={styles.container}
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: stackBackContentPaddingTop(insets.top),
              paddingBottom: layout.screenPadding,
            },
          ]}
        >
          <SectionHeader title={t(language, 'settingsTitle')} align={align} />

          <TouchableOpacity
            onPress={() => navigation.navigate('ProfileSettings')}
            activeOpacity={0.85}
          >
            <Card style={[styles.profileCard, isRtl ? styles.profileCardRtl : null]}>
              <View style={styles.profileThumbWrap}>
                {avatarUri ? (
                  <Image source={{ uri: avatarUri }} style={styles.profileThumb} />
                ) : (
                  <View style={[styles.profileThumb, styles.avatarPlaceholder]}>
                    <Text style={styles.avatarInitial}>{getSafeInitial(usernameLine)}</Text>
                  </View>
                )}
              </View>
              <View style={styles.profileTextCol}>
                <Text style={[styles.profileName, textAlignStyle]} numberOfLines={1}>
                  {usernameLine}
                </Text>
                <Text style={[styles.profileSub, textAlignStyle]} numberOfLines={1}>
                  {t(language, 'profileSettingsTitle')}
                </Text>
              </View>
              <Ionicons
                name={isRtl ? 'chevron-back' : 'chevron-forward'}
                size={22}
                color={colors.primary}
              />
            </Card>
          </TouchableOpacity>

          <View style={styles.logoutSection}>
            <PrimaryButton
              title={t(language, 'logout')}
              onPress={logout}
              style={styles.logoutButton}
            />
          </View>
        </ScrollView>
        <StackBackButton />
      </View>
    </SafeAreaView>
  );
}

const THUMB_SIZE = 48;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
    position: 'relative',
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: layout.screenPadding,
    gap: spacing.md,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  profileCardRtl: {
    flexDirection: 'row-reverse',
  },
  profileThumbWrap: {},
  profileThumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
  },
  avatarPlaceholder: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primary,
  },
  profileTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  profileName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  profileSub: {
    fontSize: 13,
    color: colors.textMuted,
    fontWeight: '600',
  },
  logoutSection: {
    marginTop: spacing.lg,
  },
  logoutButton: {
    backgroundColor: colors.danger,
  },
});
