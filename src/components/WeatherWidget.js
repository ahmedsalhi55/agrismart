import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from './Card';
import { WeatherBackdrop, classifyWeatherIcon } from './WeatherBackdrop';
import { WEATHER_COORDS_CACHE_KEY, WEATHER_UI_CACHE_KEY } from '../constants/weatherKeys';
import { OPEN_WEATHER_MAP_API_KEY } from '../config';
import { t } from '../i18n/strings';
import { formatForecastItemDateLabel } from '../services/weatherService';
import {
  registerWeatherBackgroundFetchAsync,
  unregisterWeatherBackgroundFetchAsync,
} from '../services/weatherBackgroundRegister';
import {
  runWeatherPollOnce,
  setWeatherBackgroundDisabledAsync,
  isWeatherBgUserOptOutAsync,
} from '../services/weatherPoll';
import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';

/**
 * Web: browser Geolocation. Native: assumes foreground location permission is already granted.
 * @returns {Promise<{ coords: { latitude: number; longitude: number } }>}
 */
function getLocation() {
  if (Platform.OS === 'web') {
    return new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation?.getCurrentPosition) {
        reject(new Error('Geolocation not supported'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            coords: {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
            },
          });
        },
        reject,
        { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 }
      );
    });
  }
  return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).then((pos) => ({
    coords: {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
    },
  }));
}

/** @typedef {{ dt?: number; main?: { temp?: number }; weather?: Array<{ icon?: string }>; dt_txt?: string }} ForecastItem */

/**
 * Parse cached UI blob from WEATHER_UI_CACHE_KEY.
 * @param {unknown} parsed
 * @param {'fr'|'ar'} lang
 */
function uiPayloadToSnapshot(parsed, lang) {
  const cur = parsed?.current;
  const icon = cur?.weather?.[0]?.icon ?? '';
  const tempC = typeof cur?.main?.temp === 'number' ? cur.main.temp : null;
  const city = typeof cur?.name === 'string' ? cur.name : '';
  /** @type {ForecastItem[]} */
  const rawDays = parsed?.forecast?.list && Array.isArray(parsed.forecast.list) ? parsed.forecast.list : [];
  const tzOffset =
    typeof parsed?.timezone === 'number'
      ? parsed.timezone
      : typeof parsed?.current?.timezone === 'number'
        ? parsed.current.timezone
        : 0;
  const align = lang === 'ar';
  return { icon, tempC, city, rawDays, align, tzOffset };
}

export function WeatherWidget({ language }) {
  const lang = language === 'ar' ? 'ar' : 'fr';
  const [blockedReason, setBlockedReason] = useState(() => {
    if (!OPEN_WEATHER_MAP_API_KEY) return 'no_key';
    return null;
  });
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [snapshot, setSnapshot] = useState(null);

  const textAlignStyle = useMemo(
    () => ({ textAlign: lang === 'ar' ? 'right' : 'left' }),
    [lang]
  );

  const readCacheIntoState = useCallback(async () => {
    const raw = await AsyncStorage.getItem(WEATHER_UI_CACHE_KEY);
    if (!raw) {
      setSnapshot(null);
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      setSnapshot(uiPayloadToSnapshot(parsed, lang));
    } catch {
      setSnapshot(null);
    }
  }, [lang]);

  const refreshFromNetwork = useCallback(async () => {
    if (!OPEN_WEATHER_MAP_API_KEY) return;

    await readCacheIntoState();

    if (Platform.OS === 'web') {
      try {
        setBusy(true);
        setBlockedReason(null);
        const pos = await getLocation();
        await AsyncStorage.setItem(
          WEATHER_COORDS_CACHE_KEY,
          JSON.stringify({ lat: pos.coords.latitude, lon: pos.coords.longitude })
        );
        await runWeatherPollOnce({ languageHint: lang, skipAlerts: true });
      } catch {
        setBlockedReason('no_location');
      } finally {
        setBusy(false);
        await readCacheIntoState();
      }
      return;
    }

    let locGranted = false;
    const locExisting = await Location.getForegroundPermissionsAsync();
    locGranted = locExisting.status === Location.PermissionStatus.GRANTED;
    if (!locGranted) {
      const reqLoc = await Location.requestForegroundPermissionsAsync();
      locGranted = reqLoc.status === Location.PermissionStatus.GRANTED;
    }

    let notifGranted = false;
    const n0 = await Notifications.getPermissionsAsync();
    notifGranted = n0.status === Notifications.PermissionStatus.GRANTED;
    if (!notifGranted) {
      const nr = await Notifications.requestPermissionsAsync();
      notifGranted = nr.status === Notifications.PermissionStatus.GRANTED;
    }

    if (!locGranted) {
      setBlockedReason('no_location');
      await setWeatherBackgroundDisabledAsync(true);
      await unregisterWeatherBackgroundFetchAsync();
      return;
    }

    setBlockedReason(null);
    if (!notifGranted) {
      await setWeatherBackgroundDisabledAsync(true);
      await unregisterWeatherBackgroundFetchAsync();
    }

    try {
      setBusy(true);
      const pos = await getLocation();
      await AsyncStorage.setItem(
        WEATHER_COORDS_CACHE_KEY,
        JSON.stringify({ lat: pos.coords.latitude, lon: pos.coords.longitude })
      );

      await runWeatherPollOnce({ languageHint: lang, skipAlerts: false });

      if (notifGranted) {
        const optedOut = await isWeatherBgUserOptOutAsync();
        if (!optedOut) {
          await setWeatherBackgroundDisabledAsync(false);
          await registerWeatherBackgroundFetchAsync();
        } else {
          await unregisterWeatherBackgroundFetchAsync();
        }
      }
    } catch {
      /* keep cache */
    } finally {
      setBusy(false);
      await readCacheIntoState();
    }
  }, [lang, readCacheIntoState]);

  useFocusEffect(
    useCallback(() => {
      if (!OPEN_WEATHER_MAP_API_KEY) {
        setBlockedReason('no_key');
        unregisterWeatherBackgroundFetchAsync().catch(() => {});
        return;
      }
      if (Platform.OS === 'web') {
        unregisterWeatherBackgroundFetchAsync().catch(() => {});
      }
      refreshFromNetwork().catch(() => {});
    }, [refreshFromNetwork])
  );

  const onToggleExpand = useCallback(() => setExpanded((e) => !e), []);

  const blockedMessageKey =
    blockedReason === 'no_key'
      ? 'weatherBlockedNoKey'
      : blockedReason === 'no_location'
        ? 'weatherBlockedNoLocation'
        : null;

  if (blockedMessageKey) {
    return (
      <Card style={[styles.card, styles.cardBlocked]}>
        <View style={[styles.mainRow, styles.blockedRow]}>
          <Ionicons name="partly-sunny-outline" size={36} color={colors.textMuted} />
          <Text style={[styles.blockedBody, textAlignStyle]}>{t(lang, blockedMessageKey)}</Text>
        </View>
      </Card>
    );
  }

  const iconUri = snapshot?.icon ? `https://openweathermap.org/img/wn/${snapshot.icon}@2x.png` : null;
  const temp =
    snapshot?.tempC != null && Number.isFinite(snapshot.tempC) ? Math.round(snapshot.tempC) : '—';

  const days = snapshot?.rawDays ?? [];
  const condition = classifyWeatherIcon(snapshot?.icon);
  const isDark =
    condition === 'rain' ||
    condition === 'storm' ||
    condition === 'clear-night' ||
    condition === 'pcloud-night';
  const tone = isDark ? darkTone : lightTone;

  return (
    <Card style={styles.card}>
      <WeatherBackdrop icon={snapshot?.icon} />
      <TouchableOpacity disabled={busy} onPress={() => refreshFromNetwork()} style={styles.mainRow}>
        {busy ? (
          <ActivityIndicator color={tone.accent} style={styles.loader} />
        ) : iconUri ? (
          <Image source={{ uri: iconUri }} style={styles.icon} accessibilityIgnoresInvertColors />
        ) : (
          <Ionicons name="partly-sunny-outline" size={42} color={tone.accent} />
        )}
        <View style={styles.mainText}>
          <Text style={[styles.city, { color: tone.title }, textAlignStyle]} numberOfLines={1}>
            {snapshot?.city ?? '—'}
          </Text>
          <Text style={[styles.temp, { color: tone.temp }, textAlignStyle]}>{temp}°</Text>
          <Text style={[styles.hint, { color: tone.muted }, textAlignStyle]}>
            {t(lang, 'weatherTapForecast')}
          </Text>
        </View>
        <TouchableOpacity onPress={onToggleExpand} hitSlop={12}>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={22} color={tone.accent} />
        </TouchableOpacity>
      </TouchableOpacity>

      {expanded ? (
        <View style={[styles.forecastBlock, { borderTopColor: tone.divider }]}>
          {days.length === 0 ? (
            <Text style={[styles.emptyFc, { color: tone.muted }, textAlignStyle]}>
              {t(lang, 'weatherForecastEmpty')}
            </Text>
          ) : (
            days.slice(0, 3).map((item, idx) => (
              <View
                key={item.dt ?? `${item.dt_txt}-${idx}`}
                style={[
                  styles.forecastRow,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tone.divider },
                ]}
              >
                <Text style={[styles.dayLbl, { color: tone.title }]}>
                  {formatForecastItemDateLabel(lang, item, snapshot?.tzOffset ?? 0)}
                </Text>
                {item.weather?.[0]?.icon ? (
                  <Image
                    source={{ uri: `https://openweathermap.org/img/wn/${item.weather[0].icon}@2x.png` }}
                    style={styles.smallIcon}
                    accessibilityIgnoresInvertColors
                  />
                ) : null}
                <Text style={[styles.dayTemp, { color: tone.muted }]}>
                  {typeof item.main?.temp === 'number' ? `${Math.round(item.main.temp)}°` : '—'}
                </Text>
              </View>
            ))
          )}
        </View>
      ) : null}
    </Card>
  );
}

const lightTone = {
  title: colors.text,
  temp: colors.primaryDark,
  muted: colors.textMuted,
  accent: colors.primary,
  divider: colors.border,
};

const darkTone = {
  title: '#FFFFFF',
  temp: '#FFFFFF',
  muted: 'rgba(255, 255, 255, 0.82)',
  accent: '#FFFFFF',
  divider: 'rgba(255, 255, 255, 0.28)',
};

const styles = StyleSheet.create({
  card: {
    paddingVertical: spacing.sm + 4,
    borderColor: '#CFE4CF',
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
    position: 'relative',
  },
  cardBlocked: {
    opacity: 0.95,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  blockedRow: {
    alignItems: 'flex-start',
    gap: 12,
  },
  blockedBody: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    color: colors.textMuted,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  loader: {
    width: 48,
    height: 48,
  },
  icon: {
    width: 48,
    height: 48,
  },
  mainText: {
    flex: 1,
    gap: 2,
  },
  city: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  temp: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  hint: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '600',
  },
  forecastBlock: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
  },
  forecastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  dayLbl: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  smallIcon: {
    width: 32,
    height: 32,
  },
  dayTemp: {
    fontSize: 13,
    fontWeight: '700',
    width: 72,
    textAlign: 'right',
  },
  emptyFc: {
    fontSize: 13,
  },
});
