import { useCallback, useState } from 'react';
import {
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Notifications from 'expo-notifications';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Toggle from '../components/Toggle';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '../components/Card';
import { LinkRow } from '../components/agri';
import { SpeakButton } from '../components/voice';
import * as voice from '../services/voice';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenBackground } from '../components/ScreenBackground';
import { SectionHeader } from '../components/SectionHeader';
import { StackBackButton } from '../components/StackBackButton';
import { useApp } from '../context/AppContext';
import { t, tf } from '../i18n/strings';
import { stackBackContentPaddingTop } from '../utils/stackScreenInset';
import { PROFILE_PIC_STORAGE_KEY } from '../constants/profileStorageKeys';
import { unregisterWeatherBackgroundFetchAsync } from '../services/weatherBackgroundRegister';
import { applyFarmToBackgroundWeather } from '../services/farmBackground';
import { getNewsPushPref, pushSupported, setNewsPush } from '../services/push';
import { setWeatherBgUserOptOutAsync, isWeatherBgUserOptOutAsync } from '../services/weatherPoll';
import { colors } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { typeStyle } from '../theme/type';

function getSafeInitial(name) {
  const t = String(name ?? '').trim();
  if (!t) return '?';
  return t.slice(0, 1).toUpperCase();
}

export function SettingsScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { language, logout, profileUsername, authToken, farm, sharePhotos, setSharePhotos } = useApp();
  const [shareNote, setShareNote] = useState(null);

  // Withdrawing consent deletes the photos this phone shared; say how many.
  const onShareToggle = useCallback(
    async (next) => {
      setShareNote(null);
      const r = await setSharePhotos(next);
      if (!next && r) setShareNote(tf(language, r.left ? 'consent.deletedSome' : 'consent.deleted', { n: r.deleted, left: r.left }));
    },
    [setSharePhotos, language]
  );
  const v = voice.useVoice();
  const align = language === 'ar' ? 'right' : 'left';
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  const textAlignStyle = { textAlign: align, writingDirection: direction };
  const isRtl = language === 'ar';

  const [avatarUri, setAvatarUri] = useState(null);
  const [weatherRowVisible, setWeatherRowVisible] = useState(false);
  const [bgMonitorEnabled, setBgMonitorEnabled] = useState(false);
  const [newsPush, setNewsPushOn] = useState(false);
  const [newsPushNote, setNewsPushNote] = useState(null);

  // News notifications (server push): on unless the farmer turned them off, and only
  // shown as on when the phone allows notifications.
  const syncNewsPushSwitch = useCallback(async () => {
    if (!pushSupported()) return;
    const [pref, n] = await Promise.all([getNewsPushPref(), Notifications.getPermissionsAsync()]);
    setNewsPushOn(pref && n.status === Notifications.PermissionStatus.GRANTED);
  }, []);

  const onNewsPushToggle = useCallback(
    async (next) => {
      setNewsPushNote(null);
      setNewsPushOn(next);
      const r = await setNewsPush(next, language);
      if (next && r.status === 'denied') {
        setNewsPushOn(false);
        await setNewsPush(false, language);
        setNewsPushNote(t(language, 'news.pushDenied'));
      }
    },
    [language]
  );

  const loadProfile = useCallback(async () => {
    const pic = await AsyncStorage.getItem(PROFILE_PIC_STORAGE_KEY);
    setAvatarUri(pic || null);
  }, []);

  // Farm weather alerts (frost, heat, wind, late blight): they use the saved farm's
  // location, so only notification permission is needed.
  const syncWeatherBackgroundSwitch = useCallback(async () => {
    if (Platform.OS === 'web' || !farm) {
      setWeatherRowVisible(false);
      return;
    }
    setWeatherRowVisible(true);
    const [optOut, n] = await Promise.all([isWeatherBgUserOptOutAsync(), Notifications.getPermissionsAsync()]);
    setBgMonitorEnabled(!optOut && n.status === Notifications.PermissionStatus.GRANTED);
  }, [farm]);

  useFocusEffect(
    useCallback(() => {
      loadProfile();
      syncWeatherBackgroundSwitch().catch(() => {});
      syncNewsPushSwitch().catch(() => {});
    }, [loadProfile, syncWeatherBackgroundSwitch, syncNewsPushSwitch])
  );

  const onBgMonitorToggle = useCallback(
    async (next) => {
      if (Platform.OS === 'web') return;

      if (!next) {
        await setWeatherBgUserOptOutAsync(true);
        await unregisterWeatherBackgroundFetchAsync();
        setBgMonitorEnabled(false);
        return;
      }

      await setWeatherBgUserOptOutAsync(false);
      const { armed, reason } = await applyFarmToBackgroundWeather(farm);
      if (!armed && reason === 'no_notification_permission') {
        Alert.alert(t(language, 'settingsTitle'), t(language, 'settingsWeatherBackgroundNeedPerms'));
      }
      setBgMonitorEnabled(armed);
    },
    [language, farm]
  );

  const usernameLine =
    profileUsername.trim().length > 0 ? profileUsername.trim() : t(language, 'profileDefaultName');

  return (
    <ScreenBackground>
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

          {authToken ? (
          <TouchableOpacity
            onPress={() => navigation.navigate('ProfileSettings')}
            activeOpacity={0.85}
          >
            <Card style={styles.profileCard}>
              <View style={styles.profileThumbWrap}>
                {avatarUri ? (
                  <Image source={{ uri: avatarUri }} style={styles.profileThumb} />
                ) : (
                  <View style={[styles.profileThumb, styles.avatarPlaceholder]}>
                    <Text style={[typeStyle('heading', language), styles.avatarInitial]}>{getSafeInitial(usernameLine)}</Text>
                  </View>
                )}
              </View>
              <View style={styles.profileTextCol}>
                <Text style={[typeStyle('bodyStrong', language), styles.profileName, textAlignStyle]} numberOfLines={1}>
                  {usernameLine}
                </Text>
                <Text style={[typeStyle('small', language), styles.profileSub, textAlignStyle]} numberOfLines={1}>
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
          ) : null}

          {weatherRowVisible ? (
            <Card style={styles.weatherCard}>
              <View style={styles.weatherRow}>
                <View style={styles.weatherTextCol}>
                  <Text style={[typeStyle('bodyStrong', language), styles.weatherTitle, textAlignStyle]} numberOfLines={2}>
                    {t(language, 'settingsWeatherBackgroundTitle')}
                  </Text>
                  <Text style={[typeStyle('small', language), styles.weatherSub, textAlignStyle]} numberOfLines={3}>
                    {t(language, 'settingsWeatherBackgroundSubtitle')}
                  </Text>
                </View>
                <Toggle
                  language={language}
                  accessibilityLabel={t(language, 'settingsWeatherBackgroundTitle')}
                  value={bgMonitorEnabled}
                  onValueChange={onBgMonitorToggle}
                />
              </View>
            </Card>
          ) : null}

          {/* Read aloud — the same voice as Today and the guides, in the app's language. */}
          <Card style={styles.voiceCard}>
            <Text style={[typeStyle('bodyStrong', language), styles.weatherTitle, textAlignStyle]}>{t(language, 'voice.settingsTitle')}</Text>
            <Text style={[typeStyle('small', language), styles.weatherSub, textAlignStyle]}>{t(language, 'voice.settingsBody')}</Text>
            <View style={styles.rateRow} accessibilityRole="radiogroup" accessibilityLabel={t(language, 'voice.speed')}>
              {['normal', 'slow'].map((r) => {
                const on = v.rate === r;
                return (
                  <TouchableOpacity
                    key={r}
                    onPress={() => voice.setRate(r)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={[styles.rateChip, on && styles.rateChipOn]}
                  >
                    <Ionicons name={r === 'slow' ? 'walk-outline' : 'speedometer-outline'} size={18} color={on ? colors.textOnDark : colors.primary} />
                    <Text style={[typeStyle('bodyStrong', language), { color: on ? colors.textOnDark : colors.text }]}>{t(language, `voice.${r}`)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <SpeakButton text={t(language, 'voice.sample')} language={language} />
            <View style={styles.builtIn}>
              <Ionicons name="cloud-done-outline" size={18} color={colors.success} />
              <Text style={[typeStyle('small', language), styles.weatherSub, textAlignStyle, { flex: 1 }]}>{t(language, 'voice.cloud')}</Text>
            </View>
            {Platform.OS === 'android' ? (
              <LinkRow language={language} icon="settings-outline" title={t(language, 'voice.phoneSettings')} onPress={voice.openVoiceSettings} />
            ) : null}
            <View style={styles.weatherRow}>
              <View style={styles.weatherTextCol}>
                <Text style={[typeStyle('bodyStrong', language), styles.weatherTitle, textAlignStyle]}>{t(language, 'voice.autoRead')}</Text>
                <Text style={[typeStyle('small', language), styles.weatherSub, textAlignStyle]}>{t(language, 'voice.autoReadHint')}</Text>
              </View>
              <Toggle
                language={language}
                accessibilityLabel={t(language, 'voice.autoRead')}
                value={v.autoRead}
                onValueChange={voice.setAutoRead}
              />
            </View>
          </Card>

          <Card style={styles.weatherCard}>
            <View style={styles.weatherRow}>
              <View style={styles.weatherTextCol}>
                <Text style={[typeStyle('bodyStrong', language), styles.weatherTitle, textAlignStyle]}>{t(language, 'consent.settingsTitle')}</Text>
                <Text style={[typeStyle('small', language), styles.weatherSub, textAlignStyle]}>{t(language, 'consent.settingsBody')}</Text>
              </View>
              <Toggle
                language={language}
                accessibilityLabel={t(language, 'consent.settingsTitle')}
                value={sharePhotos === true}
                onValueChange={onShareToggle}
              />
            </View>
            {shareNote ? (
              <Text style={[typeStyle('small', language), styles.weatherSub, textAlignStyle]} accessibilityLiveRegion="polite">
                {shareNote}
              </Text>
            ) : null}
          </Card>

          {pushSupported() ? (
            <Card style={styles.weatherCard}>
              <View style={styles.weatherRow}>
                <View style={styles.weatherTextCol}>
                  <Text style={[typeStyle('bodyStrong', language), styles.weatherTitle, textAlignStyle]}>{t(language, 'news.pushTitle')}</Text>
                  <Text style={[typeStyle('small', language), styles.weatherSub, textAlignStyle]}>{t(language, 'news.pushBody')}</Text>
                </View>
                <Toggle language={language} accessibilityLabel={t(language, 'news.pushTitle')} value={newsPush} onValueChange={onNewsPushToggle} />
              </View>
              {newsPushNote ? (
                <Text style={[typeStyle('small', language), styles.weatherSub, textAlignStyle]} accessibilityLiveRegion="polite">
                  {newsPushNote}
                </Text>
              ) : null}
            </Card>
          ) : null}

          {authToken ? (
            <View style={styles.logoutSection}>
              <PrimaryButton
                title={t(language, 'logout')}
                variant="outline"
                onPress={async () => {
                  // The app keeps working signed out; the notebook stays on this phone.
                  await logout();
                  navigation.popTo('MainTabs', { screen: 'Farm' });
                }}
                style={styles.logoutButton}
              />
            </View>
          ) : null}
        </ScrollView>
        <StackBackButton />
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const THUMB_SIZE = 48;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  flex: {
    flex: 1,
    position: 'relative',
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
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
  weatherCard: {
    paddingVertical: spacing.md,
  },
  builtIn: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  voiceCard: {
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  rateRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  rateChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: layout.touchTarget - 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rateChipOn: {
    backgroundColor: colors.forest,
    borderColor: colors.forest,
  },
  weatherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  weatherTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  weatherTitle: {
    color: colors.text,
  },
  weatherSub: {
    color: colors.textMuted,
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
    color: colors.primary,
  },
  profileTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  profileName: {
    color: colors.text,
  },
  profileSub: {
    color: colors.textMuted,
  },
  logoutSection: {
    marginTop: spacing.lg,
  },
  logoutButton: {
    backgroundColor: colors.danger,
  },
});
