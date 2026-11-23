/**
 * Building blocks of the farm-companion screens. One visual grammar: editorial type,
 * paper surfaces, colour that always travels with an icon and a word, generous
 * touch targets.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t, tf } from '../i18n/strings';
import { MONTHS, WEEKDAYS, WEEKDAYS_LONG } from '../i18n/agri';
import { colors, severityColors } from '../theme/colors';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';
import { typeStyle } from '../theme/type';
import { useReduceMotion } from './organic';

const align = (language) => ({
  textAlign: language === 'ar' ? 'right' : 'left',
  writingDirection: language === 'ar' ? 'rtl' : 'ltr',
});

// ---------------------------------------------------------------- text

export function T({ language, variant = 'body', style, children, ...rest }) {
  return (
    <Text style={[typeStyle(variant, language), align(language), style]} {...rest}>
      {children}
    </Text>
  );
}

export function SectionLabel({ language, children, dark }) {
  return (
    <View style={styles.sectionRow} accessibilityRole="header">
      <View style={[styles.sectionTick, dark && { backgroundColor: colors.lime }]} />
      <T language={language} variant="label" style={[styles.sectionLabel, dark && { color: colors.textOnDarkMuted }]}>
        {children}
      </T>
    </View>
  );
}

export function Rule({ dark }) {
  return <View style={[styles.rule, dark && { backgroundColor: 'rgba(246,241,230,0.14)' }]} />;
}

// ---------------------------------------------------------------- severity

export function SeverityTag({ severity = 0, language, dark }) {
  const s = severityColors[severity] || severityColors[0];
  const fg = dark ? colors.forestDeep : s.fg;
  const bg = dark ? (severity >= 2 ? colors.lime : colors.textOnDark) : s.bg;
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      <Ionicons name={s.icon} size={14} color={fg} />
      <Text style={[typeStyle('caption', language), styles.tagText, { color: fg }]}>
        {t(language, `severity.${severity}`)}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------- voice

// Read-aloud lives in ./voice (one shared player). Re-exported for existing imports.
export { SpeakButton } from './voice';

// ---------------------------------------------------------------- choices

/**
 * Choice chip. `picture` (an image source, e.g. a crop pictogram from
 * theme/cropIcons.js) stays visible when selected — the farmer recognises the picture —
 * and a check mark is added; an Ionicons `icon` is replaced by the check mark.
 */
export function Chip({ label, icon, picture, selected, onPress, disabled, language }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!selected, disabled: !!disabled }}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, disabled && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}
    >
      {picture && selected ? <Ionicons name="checkmark-circle" size={18} color={colors.lime} /> : null}
      {picture ? <Image source={picture} style={styles.chipPicture} accessible={false} /> : null}
      {!picture && icon ? <Ionicons name={selected ? 'checkmark-circle' : icon} size={18} color={selected ? colors.lime : colors.primary} /> : null}
      <Text style={[typeStyle('smallStrong', language), styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

/** Large full-width option with an icon, title and hint — for low-literacy choices. */
export function ChoiceRow({ language, icon, title, hint, selected, onPress, tone = colors.primary }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [styles.choice, selected && { borderColor: tone, backgroundColor: colors.surface }, pressed && { opacity: 0.85 }]}
    >
      <View style={[styles.choiceIcon, { backgroundColor: selected ? tone : colors.surfaceAlt }]}>
        <Ionicons name={icon} size={26} color={selected ? colors.textOnDark : tone} />
      </View>
      <View style={{ flex: 1 }}>
        <T language={language} variant="bodyStrong">
          {title}
        </T>
        {hint ? (
          <T language={language} variant="small">
            {hint}
          </T>
        ) : null}
      </View>
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={24} color={selected ? tone : colors.border} />
    </Pressable>
  );
}

/** A tappable list row with leading icon and direction-aware chevron. */
export function LinkRow({ language, icon, title, subtitle, onPress, tone = colors.primary }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.linkRow, pressed && { backgroundColor: colors.surfaceAlt }]}>
      <View style={styles.linkIcon}>
        <Ionicons name={icon} size={22} color={tone} />
      </View>
      <View style={{ flex: 1 }}>
        <T language={language} variant="bodyStrong">
          {title}
        </T>
        {subtitle ? (
          <T language={language} variant="small">
            {subtitle}
          </T>
        ) : null}
      </View>
      <Ionicons name={language === 'ar' ? 'chevron-back' : 'chevron-forward'} size={20} color={colors.textMuted} />
    </Pressable>
  );
}

// ---------------------------------------------------------------- dates

/** 'YYYY-MM-DD' -> weekday name, computed in UTC so the device timezone can't shift it. */
export function weekdayName(date, language) {
  const [y, m, d] = date.split('-').map(Number);
  return (WEEKDAYS[language] || WEEKDAYS.fr)[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** 'YYYY-MM-DD' -> full weekday ("Mercredi" / "الأربعاء"). */
export function weekdayLong(date, language) {
  const [y, m, d] = String(date || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const lang = language === 'ar' ? 'ar' : 'fr';
  const s = WEEKDAYS_LONG[lang][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return lang === 'fr' ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** 'YYYY-MM-DD' -> "jeudi 19 novembre" / "الخميس 19 نوفمبر" (Tunisian month names). */
export function longDate(date, language) {
  const [y, m, d] = String(date || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const lang = language === 'ar' ? 'ar' : 'fr';
  const wd = WEEKDAYS_LONG[lang][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const s = `${wd} ${d} ${MONTHS[lang][m - 1]}`;
  return lang === 'fr' ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export function relativeDayName(date, today, language) {
  const [y, m, d] = date.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  const diff = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000);
  if (diff === 0) return t(language, 'common.today');
  if (diff === 1) return t(language, 'common.tomorrow');
  return weekdayName(date, language);
}

// ---------------------------------------------------------------- week ribbon

const SKY_ICON = { clear: 'sunny-outline', rain: 'rainy-outline', heat: 'thermometer-outline', frost: 'snow-outline', wind: 'flag-outline' };

/**
 * The week as an almanac row: day, sky, high/low, rain, and a bar of hours good for
 * spraying. A dot marks the day's worst risk. `dark` renders on the field window.
 */
export function WeekRibbon({ days, today, language, selected, onSelect, dark }) {
  const ink = dark ? colors.textOnDark : colors.text;
  const muted = dark ? colors.textOnDarkMuted : colors.textMuted;
  return (
    <View style={styles.ribbon} accessibilityRole="list">
      {days.map((d) => {
        const sev = severityColors[d.maxSeverity] || severityColors[0];
        const isSel = selected === d.date;
        const sprayFill = Math.min(1, d.sprayHours / 8);
        const a11y = `${relativeDayName(d.date, today, language)}, ${Math.round(d.tmax ?? 0)}°/${Math.round(d.tmin ?? 0)}°, ${t(
          language,
          `severity.${d.maxSeverity}`
        )}`;
        return (
          <Pressable
            key={d.date}
            onPress={() => onSelect?.(d.date)}
            accessibilityRole="button"
            accessibilityLabel={a11y}
            accessibilityState={{ selected: isSel }}
            style={[styles.day, isSel && { backgroundColor: dark ? 'rgba(246,241,230,0.12)' : colors.surface }]}
          >
            <Text style={[typeStyle('caption', language), styles.dayName, { color: d.date === today ? ink : muted }]} numberOfLines={1}>
              {d.date === today ? t(language, 'common.todayShort') : relativeDayName(d.date, today, language)}
            </Text>
            <View style={[styles.dot, { backgroundColor: d.maxSeverity > 0 ? (dark ? colors.lime : sev.fg) : 'transparent' }]} />
            <Ionicons name={SKY_ICON[d.sky] || 'sunny-outline'} size={20} color={ink} />
            <Text style={[typeStyle('statSmall', language), styles.dayMax, { color: ink }]}>{d.tmax != null ? `${Math.round(d.tmax)}°` : '–'}</Text>
            <Text style={[typeStyle('caption', language), styles.dayMin, { color: muted }]}>{d.tmin != null ? `${Math.round(d.tmin)}°` : '–'}</Text>
            <Text style={[typeStyle('caption', language), styles.dayRain, { color: dark ? colors.waterOnDark : colors.water }]}>{d.rain >= 1 ? `${Math.round(d.rain)}mm` : ' '}</Text>
            <View style={[styles.sprayTrack, { backgroundColor: dark ? 'rgba(246,241,230,0.16)' : colors.hairline }]}>
              <View style={[styles.sprayFill, { width: `${sprayFill * 100}%`, backgroundColor: dark ? colors.lime : colors.primary }]} />
            </View>
            <Text style={[typeStyle('caption', language), styles.sprayText, { color: dark ? colors.lime : colors.primary }]}>
              {d.sprayHours > 0 ? tf(language, 'today.sprayH', { h: d.sprayHours }) : t(language, 'today.noSpray')}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------- candidate scale

/**
 * Uncertainty made visible: one 0–100 % axis with the model's top candidates placed
 * on it, the 70 % line below which the service rejects a photo, and the 90 % "likely"
 * zone. Shows how sure the model is *relative to its own thresholds* — a bare
 * percentage can't.
 */
export function CandidateScale({ candidates, language, ranked = false }) {
  // candidates: [{ label, confidence, primary }]
  // ranked: order only — for Pl@ntNet answers, whose scores are not on our model's
  // 70 % / 90 % scale, so neither the zones nor the percentages would mean anything.
  const pct = (v) => `${Math.max(0, Math.min(100, v * 100))}%`;
  return (
    <View
      accessible
      accessibilityLabel={candidates.map((c) => (ranked ? c.label : `${c.label} ${Math.round(c.confidence * 100)}%`)).join(', ')}
    >
      {!ranked ? (
      <>
      <View style={styles.scaleTrack}>
        <View style={[styles.scaleZone, { left: '90%', right: 0 }]} />
        <View style={[styles.scaleRejected, { left: 0, width: '70%' }]} />
        <View style={[styles.scaleTick, { left: '70%' }]} />
        <View style={[styles.scaleTick, { left: '90%' }]} />
        {candidates.map((c) => (
          <View
            key={c.label}
            style={[
              styles.scaleMark,
              { left: pct(c.confidence) },
              c.primary ? styles.scaleMarkPrimary : styles.scaleMarkAlt,
            ]}
          />
        ))}
      </View>
      {/* The axis runs 0→100 % left to right in both languages. `direction` is inline:
          react-native-web strips it from StyleSheet.create in development. */}
      <View style={[styles.scaleLegend, { direction: 'ltr' }]}>
        <Text style={[typeStyle('caption', language), styles.scaleLegendText]}>{t(language, 'res.scaleRejected')}</Text>
        <Text style={[typeStyle('caption', language), styles.scaleLegendText]}>{t(language, 'res.scalePossible')}</Text>
        <Text style={[typeStyle('caption', language), styles.scaleLegendText, { color: colors.primary }]}>{t(language, 'res.scaleLikely')}</Text>
      </View>
      </>
      ) : null}
      {candidates.map((c) => (
        <View key={`row-${c.label}`} style={styles.candRow}>
          <View style={[styles.candDot, c.primary ? styles.scaleMarkPrimary : styles.scaleMarkAlt]} />
          <T language={language} variant={c.primary ? 'bodyStrong' : 'body'} style={{ flex: 1 }}>
            {c.label}
          </T>
          {!ranked ? (
            <Text style={[typeStyle(c.primary ? 'bodyStrong' : 'small', language), { color: c.primary ? colors.text : colors.textMuted }]}>
              {`${Math.round(c.confidence * 100)}%`}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- motion

/** Gentle fade-and-rise on mount — native driver; instant when reduce motion is on. */
export function Reveal({ children, delay = 0, style }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      return;
    }
    Animated.timing(v, { toValue: 1, duration: 420, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, delay, reduce]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: spacing.xl, marginBottom: spacing.sm },
  sectionTick: { width: 14, height: 2, borderRadius: 1, backgroundColor: colors.primary },
  sectionLabel: { textTransform: 'uppercase' },
  rule: { height: 1, backgroundColor: colors.hairline },

  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  tagText: {},


  chipPicture: { width: 22, height: 22 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.forest, borderColor: colors.forest },
  chipText: { color: colors.text },
  chipTextOn: { color: colors.textOnDark },

  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceAlt,
    minHeight: layout.touchTarget + 20,
  },
  choiceIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },

  linkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.touchTarget + 8, paddingVertical: spacing.sm },
  // a plain icon, not a pastel tile: the row's words carry it
  linkIcon: { width: 26, alignItems: 'center', justifyContent: 'center' },

  ribbon: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', paddingVertical: spacing.xs, borderRadius: 14, gap: 3 },
  dayName: { letterSpacing: 0 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dayMax: {},
  dayMin: {},
  dayRain: { minHeight: 14 },
  sprayTrack: { alignSelf: 'stretch', marginHorizontal: 7, height: 4, borderRadius: 2, overflow: 'hidden' },
  sprayFill: { height: 4 },
  sprayText: {},

  scaleTrack: { height: 22, marginTop: spacing.sm, justifyContent: 'center' },
  scaleRejected: { position: 'absolute', height: 6, borderRadius: 3, backgroundColor: colors.hairline },
  scaleZone: { position: 'absolute', height: 6, borderRadius: 3, backgroundColor: colors.limeSoft, borderWidth: 1, borderColor: colors.lime },
  scaleTick: { position: 'absolute', width: 1.5, height: 16, backgroundColor: colors.border },
  scaleMark: { position: 'absolute', width: 16, height: 16, borderRadius: 8, marginLeft: -8, borderWidth: 2.5 },
  scaleMarkPrimary: { backgroundColor: colors.forest, borderColor: colors.lime },
  scaleMarkAlt: { backgroundColor: colors.surface, borderColor: colors.textMuted },
  scaleLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, marginBottom: spacing.sm },
  scaleLegendText: { letterSpacing: 0 },
  candRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
  candDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
});
