import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { ScreenBackground } from '../components/ScreenBackground';
import { PrimaryButton } from '../components/PrimaryButton';
import { Glass } from '../components/glass';
import { useTabBarSpace } from '../components/GlassTabBar';
import { LinkRow, Reveal, SectionLabel, SeverityTag, T, WeekRibbon, longDate } from '../components/agri';
import { NewsRow } from '../components/news';
import { FieldWindow, Sheet, useReduceMotion } from '../components/organic';
import { ListenHero, SpokenBlock, VoiceDock, VoiceNotice, blockSentences } from '../components/voice';
import { insightCopy } from '../components/insightCopy';
import { useApp } from '../context/AppContext';
import { buildInsights, irrigationNeed, plotLitresPerDay, todayFocus, tunisNow, weekRibbon } from '../agri/engine';
import { estimateMinutes } from '../agri/speech';
import { governorateName } from '../agri/governorates';
import { taskStatus, tasksNeedingAttention } from '../agri/tasks';
import { getFarmForecast } from '../services/farmForecast';
import { getNews } from '../services/news';
import { consumePendingNewsOpen } from '../services/push';
import { briefingAnnouncement } from '../agri/news';
import * as voice from '../services/voice';
import { formatClock, greetingKey, usePhoneClock } from '../utils/usePhoneClock';
import { t, tf } from '../i18n/strings';
import { colors, severityColors } from '../theme/colors';
import { layout } from '../theme/layout';
import { landscapeFor } from '../theme/photos';
import { spacing } from '../theme/spacing';
import { typeStyle } from '../theme/type';

/** WMO weather code → outline icon for the field window. */
function skyIcon(code, isDay) {
  if (code == null) return 'partly-sunny-outline';
  if (code === 0) return isDay ? 'sunny-outline' : 'moon-outline';
  if (code <= 2) return isDay ? 'partly-sunny-outline' : 'cloudy-night-outline';
  if (code === 3 || code === 45 || code === 48) return 'cloudy-outline';
  if (code >= 95) return 'thunderstorm-outline';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rainy-outline';
  return 'cloudy-outline';
}

/** Extra shade behind the header so ivory text stays legible on a bright sky. */
function TopShade({ height }) {
  return (
    // Sized by a positioned View: an absolute <svg> on web keeps its viewBox's square shape.
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height }} pointerEvents="none">
    <Svg width="100%" height="100%" viewBox="0 0 10 10" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="topShade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.forestDeep} stopOpacity="0.62" />
          <Stop offset="1" stopColor={colors.forestDeep} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="10" height="10" fill="url(#topShade)" />
    </Svg>
    </View>
  );
}

const NODE_ICON = { hello: 'chatbubble-ellipses', tasks: 'checkbox', outro: 'scan', announce: 'megaphone' };
// The subject of each insight, so the thread reads at a glance (severity is on its tag).
const INSIGHT_ICON = {
  frost: 'snow',
  heat: 'thermometer',
  irrigation: 'water',
  lateBlight: 'leaf',
  peacock: 'leaf',
  rain: 'rainy',
  spray: 'time',
  sprayNone: 'time',
  wind: 'flag',
};

/**
 * "What should I do on my farm today?" — told, not just shown. The sheet is a
 * spoken briefing: a thread of short messages (hello + weather, the one thing that
 * matters, tasks, what's ahead) that the phone reads aloud, lighting up each
 * sentence as it goes. Every node starts the reading from that message. Works
 * signed out and offline (the last forecast is cached).
 */
export function TodayScreen({ navigation }) {
  const { language, farm, tasks, toggleTask } = useApp();
  const v = voice.useVoice();
  const reduce = useReduceMotion();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const tabSpace = useTabBarSpace();
  const [state, setState] = useState({ status: 'loading', forecast: null, stale: false });
  const [refreshing, setRefreshing] = useState(false);
  const [selectedDay, setSelectedDay] = useState(null);
  const [news, setNews] = useState(null);
  const scrollRef = useRef(null);
  const contentRef = useRef(null);
  const segRefs = useRef([]);
  const now = tunisNow();

  const load = useCallback(
    async (force = false) => {
      if (!farm) return;
      try {
        const res = await getFarmForecast(farm, { force });
        setState({ status: 'ready', forecast: res.forecast, stale: res.stale });
      } catch {
        setState((s) => (s.forecast ? { ...s, stale: true } : { status: 'error', forecast: null, stale: false }));
      }
    },
    [farm]
  );

  useEffect(() => {
    setState({ status: 'loading', forecast: null, stale: false });
    load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      load();
      // Leaving the tab silences the briefing — nothing keeps talking off-screen.
      return () => voice.stopPrefix('today:');
    }, [load])
  );

  // Live news: refreshed each time the tab is shown; the last answer stays offline.
  // A tap on a news notification during the splash opens the News screen from here.
  useFocusEffect(
    useCallback(() => {
      if (consumePendingNewsOpen()) navigation.navigate('News');
      let alive = true;
      getNews(language, { limit: 6 })
        .then((d) => alive && setNews(d))
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, [language, navigation])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    getNews(language, { limit: 6 })
      .then(setNews)
      .catch(() => {});
    await load(true);
    setRefreshing(false);
  };

  const insights = useMemo(
    () => (state.forecast && farm ? buildInsights(farm, state.forecast, now) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.forecast, farm, now.date, now.hour]
  );
  const focus = useMemo(() => todayFocus(insights), [insights]);
  const ribbon = useMemo(
    () => (state.forecast ? weekRibbon(state.forecast, insights, now) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.forecast, insights, now.date]
  );
  const rest = insights.filter((i) => i !== focus && (!selectedDay || i.date === selectedDay));
  const due = useMemo(() => tasksNeedingAttention(tasks, now.date), [tasks, now.date]);
  const plots = farm?.plots || [];

  // Greeting and header clock follow the phone's own clock (its time zone).
  const clock = usePhoneClock();
  const greeting = t(language, greetingKey(clock, language));
  const place = farm ? governorateName(farm.governorateId, language) : '';
  const current = state.forecast?.current;

  /** Litres per day for each plot of a crop, using the engine's daily estimate. */
  const plotLines = (crop) => {
    if (!state.forecast) return [];
    const need = irrigationNeed(state.forecast.days.filter((d) => d.date >= now.date), crop);
    if (!need) return [];
    return plots
      .filter((p) => p.crop === crop)
      .map((p) => ({ p, litres: plotLitresPerDay(need.avgDailyMm, p.areaM2) }))
      .filter((x) => x.litres != null);
  };

  // ------------------------------------------------------------ the briefing
  const segments = useMemo(() => {
    if (state.status !== 'ready') return [];
    const segs = [];
    const nowLine =
      current?.temp == null
        ? ''
        : current.rh != null && current.wind != null
          ? tf(language, 'brief.now', { temp: Math.round(current.temp), rh: Math.round(current.rh), wind: Math.round(current.wind) })
          : tf(language, 'brief.nowTemp', { temp: Math.round(current.temp) });
    segs.push({ id: 'hello', kind: 'hello', title: null, body: `${tf(language, 'brief.hello', { greeting, place })} ${nowLine}`.trim() });

    const fc = focus ? insightCopy(focus, language, now.date) : null;
    segs.push({
      id: 'focus',
      kind: 'focus',
      severity: focus?.severity ?? 0,
      insightKind: focus?.kind,
      title: fc ? fc.title : t(language, 'today.calmTitle'),
      body: fc ? fc.body : t(language, 'today.calmBody'),
      basis: fc?.basis,
    });

    // An AgriSmart announcement from the last 3 days is part of the briefing, so a
    // farmer who only listens hears it too.
    const ann = briefingAnnouncement(news?.announcements);
    if (ann) segs.push({ id: `announce-${ann.id}`, kind: 'announce', title: ann.title, body: ann.body || '' });

    if (due.length) {
      segs.push({
        id: 'tasks',
        kind: 'tasks',
        title: t(language, 'brief.tasksTitle'),
        intro: tf(language, 'brief.tasksIntro', { n: due.length }),
        tasks: due,
      });
    }

    rest.forEach((ins) => {
      const c = insightCopy(ins, language, now.date);
      segs.push({ id: ins.id, kind: 'insight', severity: ins.severity, insightKind: ins.kind, title: c.title, body: c.body, basis: c.basis, insight: ins });
    });

    segs.push({ id: 'outro', kind: 'outro', title: t(language, 'brief.outroTitle'), body: t(language, 'brief.outro') });
    return segs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, current, language, greeting, place, focus, due, insights, selectedDay, now.date, news]);

  /** What the player reads for each segment, sentence by sentence. */
  const spoken = useMemo(
    () =>
      segments.map((s) =>
        s.kind === 'tasks'
          ? [s.title, s.intro, ...s.tasks.map((task) => (/[.!?؟]$/.test(task.title.trim()) ? task.title.trim() : `${task.title.trim()}.`))]
          : blockSentences(s.title, s.body)
      ),
    [segments]
  );
  const minutes = useMemo(() => estimateMinutes(spoken.flat(), voice.RATES[v.rate]), [spoken, v.rate]);
  const key = `today:${language}:${selectedDay || 'all'}:${segments.map((s) => s.id).join(',')}`;
  // Content changed under the reader (refresh, day filter, language): stop it.
  useEffect(() => () => voice.stop(key), [key]);

  const mine = v.key === key && v.status !== 'idle';
  const activeSeg = mine ? v.seg : -1;
  const sentFor = (i) => (i === activeSeg ? v.sent : -1);

  const playFrom = (i) => {
    if (mine && activeSeg === i && v.status === 'playing') voice.pause();
    else voice.play(key, language, spoken, { seg: i, sent: 0 });
  };
  const onHero = () => {
    if (mine && (v.status === 'playing' || v.status === 'loading')) voice.pause();
    else if (mine && v.status === 'paused') voice.resume();
    else voice.play(key, language, spoken);
  };

  // First open of the day (phone date): the briefing reads itself — for farmers who
  // can't read the screen. Once a day, only while this tab is shown, and only if
  // "read aloud automatically" is on (Settings); the floating player can stop it.
  useEffect(() => {
    if (!focused || state.status !== 'ready' || !segments.length) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const d = new Date();
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if ((await voice.claimDailyAutoRead(day)) && !cancelled) voice.play(key, language, spoken);
    }, 1200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, state.status, key]);

  // Keep the message being read in view.
  useEffect(() => {
    if (activeSeg < 0 || v.status !== 'playing') return;
    const node = segRefs.current[activeSeg];
    if (!node || !contentRef.current || !scrollRef.current) return;
    try {
      node.measureLayout(
        contentRef.current,
        (x, y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - 140), animated: !reduce }),
        () => {}
      );
    } catch {
      /* measuring is best-effort */
    }
  }, [activeSeg, v.status, reduce]);

  // ------------------------------------------------------------ render helpers
  const renderNode = (seg, i) => {
    const active = i === activeSeg;
    const sev = seg.severity != null ? severityColors[seg.severity] || severityColors[0] : null;
    const bg = active ? colors.lime : sev ? sev.bg : colors.forest;
    const fg = active ? colors.forestDeep : sev ? sev.fg : colors.lime;
    const icon = active ? (v.status === 'paused' ? 'play' : 'volume-high') : INSIGHT_ICON[seg.insightKind] || (sev ? sev.icon : NODE_ICON[seg.kind]);
    const label = seg.title || seg.body;
    return (
      <Pressable
        onPress={() => playFrom(i)}
        accessibilityRole="button"
        accessibilityLabel={tf(language, 'brief.playFrom', { title: label })}
        hitSlop={8}
        style={({ pressed }) => [styles.node, { backgroundColor: bg }, active && styles.nodeActive, pressed && { opacity: 0.8 }]}
      >
        <Ionicons name={icon} size={18} color={fg} />
      </Pressable>
    );
  };

  const renderBody = (seg, i) => {
    const sent = sentFor(i);
    switch (seg.kind) {
      case 'hello':
        return <SpokenBlock language={language} body={seg.body} activeSent={sent} bodyStyle={[typeStyle('lead', language), styles.helloText]} />;
      case 'focus':
        return (
          <View style={{ gap: spacing.sm }}>
            {seg.severity > 0 ? <SeverityTag severity={seg.severity} language={language} /> : null}
            <SpokenBlock language={language} title={seg.title} body={seg.body} titleVariant="title" activeSent={sent} />
            {seg.basis ? (
              <T language={language} variant="small" style={styles.basis}>
                {seg.basis}
              </T>
            ) : null}
          </View>
        );
      case 'announce':
        return (
          <View style={{ gap: spacing.sm }}>
            <View style={styles.annTag}>
              <Ionicons name="megaphone" size={14} color={colors.primary} />
              <T language={language} variant="caption" style={{ color: colors.primary }}>
                {t(language, 'news.announcement')}
              </T>
            </View>
            <SpokenBlock language={language} title={seg.title} body={seg.body} activeSent={sent} />
          </View>
        );
      case 'tasks':
        return (
          <View>
            <SpokenBlock language={language} title={seg.title} body={seg.intro} activeSent={sent} />
            {seg.tasks.map((task, k) => {
              const overdue = taskStatus(task, now.date) === 'overdue';
              const lit = sent === k + 2;
              return (
                <Pressable
                  key={task.id}
                  onPress={() => toggleTask(task.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: task.done }}
                  style={[styles.taskRow, lit && styles.taskLit]}
                >
                  <Ionicons name={task.done ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <T language={language} variant="bodyStrong">
                      {task.title}
                    </T>
                    <T language={language} variant="small" style={overdue ? { color: colors.accent } : null}>
                      {t(language, overdue ? 'tasks.overdue' : 'tasks.today')}
                      {task.plotId ? ` · ${plots.find((p) => p.id === task.plotId)?.name || ''}` : ''}
                    </T>
                  </View>
                </Pressable>
              );
            })}
          </View>
        );
      case 'insight': {
        const lines = seg.insight.kind === 'irrigation' ? plotLines(seg.insight.crops[0]) : [];
        return (
          <View style={{ gap: 6 }}>
            {seg.severity > 0 ? <SeverityTag severity={seg.severity} language={language} /> : null}
            <SpokenBlock language={language} title={seg.title} body={seg.body} activeSent={sent} />
            {lines.map(({ p, litres }) => (
              <View key={p.id} style={styles.litreRow}>
                <Ionicons name="water" size={16} color={colors.water} />
                <T language={language} variant="bodyStrong" style={{ color: colors.water, flex: 1 }}>
                  {tf(language, 'plots.litres', { name: p.name, litres: litres.toLocaleString('fr-FR') })}
                </T>
              </View>
            ))}
            <T language={language} variant="small" style={styles.basis}>
              {seg.basis}
            </T>
          </View>
        );
      }
      case 'outro':
      default:
        return (
          <View style={{ gap: spacing.sm }}>
            <SpokenBlock language={language} title={seg.title} body={seg.body} activeSent={sent} />
            <Pressable
              onPress={() => navigation.navigate('Diagnose')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9 }]}
            >
              <Ionicons name="scan" size={20} color={colors.forestDeep} />
              <Text style={[typeStyle('bodyStrong', language), { color: colors.forestDeep }]}>{t(language, 'today.diagnoseCtaBtn')}</Text>
              <Ionicons name={language === 'ar' ? 'arrow-back' : 'arrow-forward'} size={18} color={colors.forestDeep} />
            </Pressable>
          </View>
        );
    }
  };

  const showDock = mine;
  const clockText = formatClock(clock);

  return (
    <ScreenBackground>
      {/* The photo runs under the status bar: light icons while this tab is shown. */}
      {focused ? <StatusBar style="light" /> : null}
      <View style={styles.safe}>
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: tabSpace + (showDock ? 130 : spacing.md) }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        >
          <View ref={contentRef} collapsable={false}>
            {/* Field window, edge to edge under the status bar: who and where on top,
                then now, then the week. The header geometry is shared with the splash
                animation through layout.headerLogoTarget(). */}
            <FieldWindow photo={landscapeFor(farm)} height={insets.top + 392}>
              <TopShade height={insets.top + 130} />
              <View style={[styles.windowInner, { paddingTop: insets.top + layout.headerTop }]}>
                <View style={styles.header}>
                  {/* Logo straight on the photo, big enough to read "AgriSmart": the
                      on-dark variant (ivory wordmark, padding cropped). Same spot the splash
                      animation lands on — see layout.headerLogoTarget(). */}
                  <Image source={require('../../assets/logo-on-dark.png')} style={styles.logo} resizeMode="contain" accessibilityRole="image" accessibilityLabel="AgriSmart" />
                  <View style={{ flex: 1 }}>
                    <T language={language} variant="title" style={styles.greeting} numberOfLines={1} accessibilityRole="header">
                      {greeting}
                    </T>
                    <View style={styles.placeRow}>
                      <Ionicons name="location" size={14} color={colors.lime} />
                      <T language={language} variant="small" style={styles.place} numberOfLines={1}>
                        {place}
                      </T>
                      {state.stale ? (
                        <View style={styles.offline} accessibilityRole="alert" accessibilityLabel={t(language, 'today.offline')}>
                          <Ionicons name="cloud-offline-outline" size={13} color={colors.forestDeep} />
                          <Text style={[typeStyle('caption', language), { color: colors.forestDeep }]}>{t(language, 'today.offlineShort')}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  {/* The phone's own clock — always shown, offline too. */}
                  <Glass tint="dark" style={styles.chip}>
                      <View style={styles.chipRow} accessible accessibilityLabel={tf(language, 'today.clockA11y', { time: clockText })}>
                        <Ionicons name="time-outline" size={14} color={colors.textOnDark} />
                        <Text style={[typeStyle('statSmall', language), styles.chipText]}>{clockText}</Text>
                      </View>
                  </Glass>
                </View>
                <View style={styles.now}>
                  <Text
                    style={[typeStyle('stat', language), styles.temp]}
                    accessibilityLabel={current?.temp != null ? `${Math.round(current.temp)}°` : undefined}>
                    {current?.temp != null ? `${Math.round(current.temp)}°` : '–'}
                  </Text>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Ionicons name={skyIcon(current?.code, current?.isDay)} size={26} color={colors.lime} />
                    {current?.rh != null ? (
                      <T language={language} variant="small" style={styles.onDark}>
                        {tf(language, 'today.humidity', { v: Math.round(current.rh) })}
                      </T>
                    ) : null}
                    {current?.wind != null ? (
                      <T language={language} variant="small" style={styles.onDark}>
                        {tf(language, 'today.wind', { v: Math.round(current.wind) })}
                      </T>
                    ) : null}
                  </View>
                </View>
                {ribbon.length ? (
                  <WeekRibbon
                    dark
                    days={ribbon}
                    today={now.date}
                    language={language}
                    selected={selectedDay}
                    onSelect={(d) => setSelectedDay((cur) => (cur === d ? null : d))}
                  />
                ) : null}
              </View>
            </FieldWindow>

            <Sheet>
              <View style={styles.inner}>
                {state.status === 'loading' ? (
                  <View style={{ gap: spacing.sm }}>
                    <View style={[styles.skeleton, { height: 84, borderRadius: 26 }]} />
                    <View style={[styles.skeleton, { width: '92%', height: 30 }]} />
                    <View style={[styles.skeleton, { width: '70%' }]} />
                  </View>
                ) : null}

                {state.status === 'error' ? (
                  <View style={{ gap: spacing.sm }}>
                    <T language={language} variant="body">
                      {t(language, 'today.noForecast')}
                    </T>
                    <PrimaryButton title={t(language, 'common.retry')} variant="outline" icon="refresh" onPress={() => load(true)} />
                  </View>
                ) : null}

                {state.status === 'ready' ? (
                  <Reveal>
                    {/* The day itself as the heading, not a generic overline. */}
                    <View style={styles.briefHead}>
                      <T language={language} variant="small">
                        {t(language, 'brief.label')}
                      </T>
                      <T language={language} variant="title" accessibilityRole="header">
                        {longDate(selectedDay || now.date, language)}
                      </T>
                    </View>
                    <ListenHero
                      language={language}
                      status={mine ? v.status : 'idle'}
                      onPress={onHero}
                      minutes={minutes}
                      parts={spoken.map((s) => s.length)}
                      activeSeg={activeSeg}
                      activeSent={mine ? v.sent : -1}
                      marks={segments.map((s) => (s.severity >= 2 ? (severityColors[s.severity] || severityColors[2]).fg : null))}
                    />
                    {v.lastKey === key && v.missing === language && !mine ? (
                      <View style={{ marginTop: spacing.sm }}>
                        <VoiceNotice language={language} />
                      </View>
                    ) : null}

                    {/* The thread: one node per message; the line ties them into one conversation. */}
                    <View style={styles.thread}>
                      {segments.map((seg, i) => {
                        const active = i === activeSeg;
                        const last = i === segments.length - 1;
                        return (
                          <View
                            key={seg.id}
                            ref={(r) => {
                              segRefs.current[i] = r;
                            }}
                            collapsable={false}
                            style={styles.msg}
                          >
                            <View style={styles.rail}>
                              {renderNode(seg, i)}
                              {!last ? <View style={[styles.line, active && { backgroundColor: colors.lime }]} /> : null}
                            </View>
                            <View style={[styles.msgBody, active && styles.msgBodyActive, last && { paddingBottom: 0 }]}>{renderBody(seg, i)}</View>
                          </View>
                        );
                      })}
                    </View>
                  </Reveal>
                ) : null}

                {/* Live farming news: the latest headlines; the whole list (and older
                    announcements) on the News screen. */}
                {news?.items?.length ? (
                  <View style={styles.news}>
                    <SectionLabel language={language}>{t(language, 'news.label')}</SectionLabel>
                    {news.items.slice(0, 3).map((item, i, arr) => (
                      <NewsRow key={item.id} item={item} language={language} nowMs={Date.now()} last={i === arr.length - 1} />
                    ))}
                    <LinkRow
                      language={language}
                      icon="newspaper-outline"
                      title={t(language, 'news.seeAll')}
                      subtitle={news.stale ? t(language, 'news.offline') : t(language, 'news.seeAllHint')}
                      onPress={() => navigation.navigate('News')}
                    />
                  </View>
                ) : null}
              </View>
            </Sheet>
          </View>
        </ScrollView>
        <VoiceDock language={language} prefix={key} bottom={tabSpace - 6} titles={segments.map((s) => s.title || t(language, 'brief.label'))} />
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  windowInner: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding - 6,
    paddingBottom: spacing.xl + 8,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingHorizontal: 6, height: layout.headerRowH },
  logo: { width: layout.headerLogoW, height: layout.headerLogoH },
  greeting: {
    color: colors.textOnDark,
    textShadowColor: 'rgba(0, 0, 0, 0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  place: { color: colors.textOnDark, flexShrink: 1 },
  chip: { alignSelf: 'center' },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 4 },
  // the clock reads at a glance: Plex semibold, tabular-looking Latin digits
  chipText: { color: colors.textOnDark },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 999, backgroundColor: colors.lime, marginStart: 4 },
  now: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: 6 },
  temp: { color: colors.textOnDark },
  onDark: { color: colors.textOnDark },
  inner: { paddingHorizontal: layout.screenPadding, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  basis: { color: colors.textMuted },
  skeleton: { height: 16, borderRadius: 6, backgroundColor: colors.surfaceAlt },

  briefHead: { gap: 2, marginBottom: spacing.md },

  thread: { marginTop: spacing.xl },
  msg: { flexDirection: 'row', gap: spacing.sm + 2 },
  rail: { width: 36, alignItems: 'center' },
  node: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  nodeActive: { borderWidth: 3, borderColor: colors.limeSoft, width: 40, height: 40, borderRadius: 20, marginTop: -2 },
  line: { flex: 1, width: 2, marginVertical: 4, borderRadius: 1, backgroundColor: colors.hairline },
  msgBody: { flex: 1, paddingTop: 6, paddingBottom: spacing.xl },
  msgBodyActive: {},
  helloText: {},

  taskRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.touchTarget + 8, paddingVertical: spacing.xs, paddingHorizontal: 6, borderRadius: 12 },
  taskLit: { backgroundColor: colors.limeSoft },
  litreRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  annTag: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.primarySoft },
  news: { marginTop: spacing.xl, gap: spacing.xs },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.sm,
    minHeight: layout.touchTarget,
    paddingHorizontal: spacing.md + 2,
    borderRadius: 999,
    backgroundColor: colors.lime,
  },
});
