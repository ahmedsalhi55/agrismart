/**
 * Voice UI: everything that reads aloud goes through the shared player in
 * `src/services/voice.js`, so only one thing ever speaks and every screen can show
 * which sentence is being read.
 *
 *   SpeakButton  — read one text (compact or labelled).
 *   SpokenBlock  — a title + body whose current sentence lights up while read.
 *   ListenHero   — the big "listen to my day" control with a live waveform.
 *   VoiceDock    — floating player: progress, previous / pause / next, speed.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { sentences } from '../agri/speech';
import * as voice from '../services/voice';
import { t, tf } from '../i18n/strings';
import { colors } from '../theme/colors';
import { spacing } from '../theme/spacing';
import { typeStyle } from '../theme/type';

const align = (language) => ({
  textAlign: language === 'ar' ? 'right' : 'left',
  writingDirection: language === 'ar' ? 'rtl' : 'ltr',
});

/** Sentences of a block as the player reads them: the title first, then the body. */
export function blockSentences(title, body) {
  return [...(title ? [title] : []), ...sentences(body)];
}

/** Small stable hash so a SpeakButton's key follows its text. */
function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

// ---------------------------------------------------------------- button

export function SpeakButton({ text, language, compact, dark, autoPlay }) {
  const v = voice.useVoice();
  const key = useMemo(() => `say:${language}:${hash(String(text || ''))}`, [text, language]);
  const active = v.key === key && v.status !== 'idle';
  const playing = active && v.status !== 'paused';
  useEffect(() => () => voice.stop(key), [key]);
  // autoPlay: read once on arrival (e.g. a diagnosis result) when auto-reading is on.
  useEffect(() => {
    if (!autoPlay || !text) return undefined;
    const timer = setTimeout(() => {
      if (voice.canAutoRead()) voice.play(key, language, [sentences(text)]);
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlay, key]);

  const toggle = () => {
    if (playing) voice.stop(key);
    else if (text) voice.play(key, language, [sentences(text)]);
  };
  const label = t(language, playing ? 'common.stop' : 'common.listen');
  const fg = dark ? colors.forestDeep : colors.primary;
  return (
    <View style={{ gap: 6, alignSelf: compact ? 'auto' : 'stretch' }}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy: v.status === 'loading' && active }}
        hitSlop={8}
        style={({ pressed }) => [
          styles.speak,
          dark && { backgroundColor: colors.lime },
          playing && !dark && { backgroundColor: colors.lime },
          compact && styles.speakCompact,
          pressed && { opacity: 0.75 },
        ]}
      >
        <Ionicons name={playing ? 'stop' : 'volume-high'} size={compact ? 18 : 20} color={playing ? colors.forestDeep : fg} />
        {!compact ? <Text style={[typeStyle('smallStrong', language), styles.speakText, { color: playing ? colors.forestDeep : fg }]}>{label}</Text> : null}
      </Pressable>
      {v.lastKey === key && v.missing === language && !compact ? <VoiceNotice language={language} /> : null}
    </View>
  );
}

// ---------------------------------------------------------------- missing voice

export function VoiceNotice({ language, dark }) {
  const fg = dark ? colors.textOnDark : colors.warning;
  return (
    <View style={[styles.notice, dark && { backgroundColor: 'rgba(246,241,230,0.08)' }]} accessibilityRole="alert">
      <Ionicons name="volume-mute" size={18} color={fg} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[typeStyle('small', language), align(language), { color: fg }]}>
          {t(language, `voice.missing.${language}`)} {t(language, Platform.OS === 'android' ? 'voice.installHint' : 'voice.installHintOther')}
        </Text>
        {Platform.OS === 'android' ? (
          <Pressable onPress={voice.openVoiceSettings} accessibilityRole="button" hitSlop={6}>
            <Text style={[typeStyle('smallStrong', language), align(language), { color: dark ? colors.lime : colors.primary }]}>
              {t(language, 'voice.openSettings')}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- highlighted text

/**
 * Title + body. While this block is being read (`activeSent` ≥ 0) the current
 * sentence gets a lime wash — a fill, never lime text — so a farmer can follow
 * along with a finger.
 */
export function SpokenBlock({ language, title, body, titleVariant = 'heading', activeSent = -1, titleStyle, bodyStyle }) {
  const bodySents = useMemo(() => sentences(body), [body]);
  const offset = title ? 1 : 0;
  return (
    <View style={{ gap: 4 }}>
      {title ? (
        <Text style={[typeStyle(titleVariant, language), align(language), titleStyle]} accessibilityRole="header">
          <Text style={activeSent === 0 ? styles.mark : null}>{title}</Text>
        </Text>
      ) : null}
      {bodySents.length ? (
        <Text style={[typeStyle('body', language), align(language), bodyStyle]}>
          {bodySents.map((s, i) => (
            <Text key={i} style={activeSent === i + offset ? styles.mark : null}>
              {i > 0 ? ' ' : ''}
              {s}
            </Text>
          ))}
        </Text>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- hero

/**
 * "Listen to my day". Not a media-player card: a play disc and a plain title on the
 * page, and under them the briefing itself as a strip — one segment per message,
 * as long as the message, filling as it is read. It shows what is coming (a short
 * calm day vs. a long one with warnings) and where the reader is.
 *
 * @param parts      sentence count of each message
 * @param activeSeg  message being read (-1 when idle); activeSent: sentence in it
 * @param marks      optional colour per segment (severity of that message)
 */
export function ListenHero({ language, status, onPress, minutes, parts = [], activeSeg = -1, activeSent = -1, marks = [] }) {
  const playing = status === 'playing' || status === 'loading';
  const label = t(language, playing ? 'brief.pause' : status === 'paused' ? 'brief.resume' : 'brief.listen');
  const total = parts.length;
  return (
    <View style={styles.listen}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}. ${tf(language, 'brief.meta', { min: minutes, n: total })}`}
        style={({ pressed }) => [styles.listenRow, pressed && { opacity: 0.85 }]}
      >
        <View style={[styles.listenDisc, playing && styles.listenDiscOn]}>
          <Ionicons
            name={playing ? 'pause' : 'play'}
            size={26}
            color={playing ? colors.forestDeep : colors.lime}
            style={playing ? null : styles.playNudge}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[typeStyle('heading', language), align(language)]}>{label}</Text>
          <Text style={[typeStyle('small', language), align(language)]}>{tf(language, 'brief.meta', { min: minutes, n: total })}</Text>
        </View>
      </Pressable>
      {total ? (
        <View style={styles.strip} accessible={false} importantForAccessibility="no-hide-descendants">
          {parts.map((n, i) => {
            const done = activeSeg > i;
            const now = activeSeg === i;
            const frac = now ? Math.min(1, (Math.max(0, activeSent) + 1) / Math.max(1, n)) : 0;
            return (
              <View key={i} style={[styles.stripSeg, { flex: Math.max(1, n) }, done && { backgroundColor: colors.primary }]}>
                {now ? <View style={[styles.stripFill, { width: `${Math.round(frac * 100)}%` }]} /> : null}
                {!done && !now && marks[i] ? <View style={[styles.stripMark, { backgroundColor: marks[i] }]} /> : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- dock

/**
 * Floating player for content whose key starts with `prefix`. `titles[i]` names
 * segment i. Hidden when nothing of that prefix is loaded.
 */
export function VoiceDock({ language, prefix, titles, bottom = spacing.md }) {
  const v = voice.useVoice();
  const visible = v.key?.startsWith(prefix) && v.status !== 'idle';
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(rise, { toValue: visible ? 1 : 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [visible, rise]);
  if (!visible) return null;
  const playing = v.status === 'playing' || v.status === 'loading';
  const n = titles.length;
  const rtl = language === 'ar';
  const btn = (icon, onPress, a11y, size = 24) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} hitSlop={6} style={({ pressed }) => [styles.dockBtn, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={size} color={colors.textOnDark} />
    </Pressable>
  );
  return (
    <Animated.View
      style={[
        styles.dock,
        { bottom, opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] },
      ]}
    >
      <View style={styles.dockProgress}>
        {titles.map((_, i) => (
          <View key={i} style={[styles.dockStep, { backgroundColor: i < v.seg ? colors.textOnDarkMuted : i === v.seg ? colors.lime : 'rgba(246,241,230,0.18)' }]} />
        ))}
      </View>
      <View style={styles.dockRow}>
        <View style={{ flex: 1 }}>
          <Text style={[typeStyle('label', language), align(language), { color: colors.lime, letterSpacing: 0 }]}>
            {tf(language, 'voice.position', { i: Math.min(v.seg + 1, n), n })}
          </Text>
          <Text numberOfLines={1} style={[typeStyle('smallStrong', language), align(language), { color: colors.textOnDark }]}>
            {titles[v.seg] || ''}
          </Text>
        </View>
        {btn('close', () => voice.stop(), t(language, 'voice.close'), 22)}
      </View>
      <View style={styles.dockControls}>
        <Pressable
          onPress={voice.toggleRate}
          accessibilityRole="button"
          accessibilityLabel={t(language, 'voice.speed')}
          accessibilityState={{ selected: v.rate === 'slow' }}
          style={({ pressed }) => [styles.rate, v.rate === 'slow' && { backgroundColor: colors.lime, borderColor: colors.lime }, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="speedometer-outline" size={15} color={v.rate === 'slow' ? colors.forestDeep : colors.textOnDark} />
          <Text style={[typeStyle('label', language), { color: v.rate === 'slow' ? colors.forestDeep : colors.textOnDark, letterSpacing: 0 }]}>
            {t(language, v.rate === 'slow' ? 'voice.slow' : 'voice.normal')}
          </Text>
        </Pressable>
        <View style={styles.transport}>
          {btn(rtl ? 'play-skip-forward' : 'play-skip-back', voice.prev, t(language, 'voice.prev'), 24)}
          <Pressable
            onPress={playing ? voice.pause : voice.resume}
            accessibilityRole="button"
            accessibilityLabel={t(language, playing ? 'brief.pause' : 'brief.resume')}
            style={({ pressed }) => [styles.dockPlay, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name={playing ? 'pause' : 'play'} size={26} color={colors.forestDeep} style={playing ? null : styles.playNudgeSmall} />
          </Pressable>
          {btn(rtl ? 'play-skip-back' : 'play-skip-forward', voice.next, t(language, 'voice.next'), 24)}
        </View>
        <View style={styles.rateBalance} />
      </View>
      {v.missing === language ? <VoiceNotice language={language} dark /> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  speak: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    minHeight: 40,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
  },
  speakCompact: { minHeight: 36, width: 36, justifyContent: 'center', paddingHorizontal: 0 },
  speakText: {},
  notice: { flexDirection: 'row', gap: 8, padding: spacing.sm, borderRadius: 14, backgroundColor: colors.warningSoft },
  mark: { backgroundColor: colors.limeSoft, color: colors.text, borderRadius: 4 },


  listen: { gap: spacing.sm + 2 },
  listenRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64 },
  listenDisc: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forestDeep },
  listenDiscOn: { backgroundColor: colors.lime },
  strip: { flexDirection: 'row', gap: 3, height: 6 },
  stripSeg: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  stripFill: { height: 6, backgroundColor: colors.lime },
  stripMark: { position: 'absolute', top: 0, bottom: 0, width: 6, borderRadius: 3 },
  playNudge: { marginLeft: 4 },
  playNudgeSmall: { marginLeft: 3 },

  dock: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    maxWidth: 700,
    alignSelf: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm + 2,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderRadius: 24,
    backgroundColor: colors.forestDeep,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  dockProgress: { flexDirection: 'row', gap: 4, paddingHorizontal: 4 },
  dockStep: { flex: 1, height: 3, borderRadius: 2 },
  dockRow: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  dockControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  transport: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rateBalance: { width: 84 },
  dockBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dockPlay: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime },
  rate: { width: 84, minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(246,241,230,0.3)' },
});
