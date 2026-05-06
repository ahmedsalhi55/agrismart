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
import { WEATHER_COORDS_CACHE_KEY, WEATHER_UI_CACHE_KEY } from '../constants/weatherKeys';
import { OPEN_WEATHER_MAP_API_KEY } from '../config';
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
  const [hidden, setHidden] = useState(Platform.OS === 'web');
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
    if (!OPEN_WEATHER_MAP_API_KEY || Platform.OS === 'web') return;

    await readCacheIntoState();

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
      setHidden(true);
      await setWeatherBackgroundDisabledAsync(true);
      await unregisterWeatherBackgroundFetchAsync();
      return;
    }

    setHidden(false);
    if (!notifGranted) {
      await setWeatherBackgroundDisabledAsync(true);
      await unregisterWeatherBackgroundFetchAsync();
    }

    try {
      setBusy(true);
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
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
      if (!OPEN_WEATHER_MAP_API_KEY || Platform.OS === 'web') {
        setHidden(true);
        unregisterWeatherBackgroundFetchAsync().catch(() => {});
        return;
      }
      refreshFromNetwork().catch(() => {});
    }, [refreshFromNetwork])
  );

  const onToggleExpand = useCallback(() => setExpanded((e) => !e), []);

  if (hidden) return null;

  const iconUri = snapshot?.icon ? `https://openweathermap.org/img/wn/${snapshot.icon}@2x.png` : null;
  const temp =
    snapshot?.tempC != null && Number.isFinite(snapshot.tempC) ? Math.round(snapshot.tempC) : '—';

  const days = snapshot?.rawDays ?? [];

  return (
    <Card style={styles.card}>
      <TouchableOpacity disabled={busy} onPress={() => refreshFromNetwork()} style={styles.mainRow}>
        {busy ? (
          <ActivityIndicator color={colors.primary} style={styles.loader} />
        ) : iconUri ? (
          <Image source={{ uri: iconUri }} style={styles.icon} accessibilityIgnoresInvertColors />
        ) : (
          <Ionicons name="partly-sunny-outline" size={42} color={colors.primary} />
        )}
        <View style={styles.mainText}>
          <Text style={[styles.city, textAlignStyle]} numberOfLines={1}>
            {snapshot?.city ?? '—'}
          </Text>
          <Text style={[styles.temp, textAlignStyle]}>{temp}°</Text>
          <Text style={[styles.hint, textAlignStyle]}>{t(lang, 'weatherTapForecast')}</Text>
        </View>
        <TouchableOpacity onPress={onToggleExpand} hitSlop={12}>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={22} color={colors.primary} />
        </TouchableOpacity>
      </TouchableOpacity>

      {expanded ? (
        <View style={styles.forecastBlock}>
          {days.length === 0 ? (
            <Text style={[styles.emptyFc, textAlignStyle]}>{t(lang, 'weatherForecastEmpty')}</Text>
          ) : (
            days.slice(0, 3).map((item, idx) => (
              <View key={item.dt ?? `${item.dt_txt}-${idx}`} style={[styles.forecastRow, idx > 0 && styles.forecastSep]}>
                <Text style={styles.dayLbl}>
                  {formatForecastItemDateLabel(lang, item, snapshot?.tzOffset ?? 0)}
                </Text>
                {item.weather?.[0]?.icon ? (
                  <Image
                    source={{ uri: `https://openweathermap.org/img/wn/${item.weather[0].icon}@2x.png` }}
                    style={styles.smallIcon}
                    accessibilityIgnoresInvertColors
                  />
                ) : null}
                <Text style={styles.dayTemp}>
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

const styles = StyleSheet.create({
  card: {
    paddingVertical: spacing.sm + 4,
    borderColor: '#CFE4CF',
    backgroundColor: colors.surfaceAlt,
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
    borderTopColor: colors.border,
  },
  forecastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  forecastSep: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  dayLbl: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  smallIcon: {
    width: 32,
    height: 32,
  },
  dayTemp: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    width: 72,
    textAlign: 'right',
  },
  emptyFc: {
    fontSize: 13,
    color: colors.textMuted,
  },
});
