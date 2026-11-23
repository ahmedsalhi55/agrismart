import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '../components/ScreenBackground';
import { PrimaryButton } from '../components/PrimaryButton';
import { Chip, Reveal, SectionLabel, T, longDate, relativeDayName, weekdayLong } from '../components/agri';
import { FieldWindow, Sheet } from '../components/organic';
import { useConfirm } from '../components/confirm';
import { useApp } from '../context/AppContext';
import { useTabBarSpace } from '../components/GlassTabBar';
import { ACTIVITY_TYPES, buildTimeline, calendarWeeks, entriesByDay, tunisDate, tunisTime } from '../agri/notebook';
import { sortTasks, taskStatus } from '../agri/tasks';
import { tunisNow } from '../agri/engine';
import { cropName } from '../agri/crops';
import { diagnosisTitle } from '../utils/diagnosisTitle';
import { MONTHS, WEEKDAY_INITIALS } from '../i18n/agri';
import { t, tf } from '../i18n/strings';
import { colors } from '../theme/colors';
import { cropPicture } from '../theme/cropIcons';
import { layout } from '../theme/layout';
import { radius, spacing } from '../theme/spacing';

const SYNC = {
  synced: { icon: 'cloud-done-outline', tone: colors.success, key: 'nb.synced' },
  pending: { icon: 'cloud-upload-outline', tone: colors.warning, key: 'nb.pending' },
  local: { icon: 'phone-portrait-outline', tone: colors.textMuted, key: 'nb.localOnly' },
};

/**
 * Photo thumbnail that degrades to an icon. Photos live in a cache folder the OS may
 * purge (and web blob: URLs die on reload); a restored diagnosis has no photo at all.
 */
function Thumb({ uri }) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return (
      <View style={[styles.thumb, styles.thumbIcon]}>
        <Ionicons name="leaf" size={24} color={colors.primary} />
      </View>
    );
  }
  return <Image source={{ uri }} style={styles.thumb} onError={() => setFailed(true)} />;
}

/** Trash button at the end of a row (long press on the row works too). */
function DeleteButton({ language, label, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={tf(language, 'nb.deleteA11y', { title: label })}
      hitSlop={4}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
    >
      <Ionicons name="trash-outline" size={21} color={colors.textMuted} />
    </Pressable>
  );
}

/**
 * The diary page: the last four weeks, Monday first. A lime dot for an examination,
 * a blue one for logged work; today ringed. Tapping a day shows only that day.
 */
function Calendar({ language, today, byDay, selected, onSelect }) {
  const weeks = useMemo(() => calendarWeeks(today), [today]);
  return (
    <View style={styles.cal}>
      <View style={styles.calRow}>
        {WEEKDAY_INITIALS[language === 'ar' ? 'ar' : 'fr'].map((w, i) => (
          <T key={i} language={language} variant="caption" style={styles.calHead}>
            {w}
          </T>
        ))}
      </View>
      {weeks.map((row, r) => (
        <View key={r} style={styles.calRow}>
          {row.map((c) => {
            const n = byDay[c.date];
            const isToday = c.date === today;
            const on = selected === c.date;
            return (
              <Pressable
                key={c.date}
                disabled={c.future}
                onPress={() => onSelect(on ? null : c.date)}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: c.future }}
                accessibilityLabel={tf(language, 'nb.calendarA11y', { date: longDate(c.date, language), e: n?.diagnoses || 0, w: n?.activities || 0 })}
                style={({ pressed }) => [styles.calCell, pressed && { opacity: 0.7 }]}
              >
                <View style={[styles.calDay, isToday && styles.calToday, on && styles.calOn]}>
                  <T language="fr" variant="statSmall" style={[styles.calNum, c.future && styles.calFuture, on && { color: colors.forestDeep }]}>
                    {c.day}
                  </T>
                </View>
                <View style={styles.calDots}>
                  {n?.diagnoses ? <View style={[styles.dot, { backgroundColor: colors.lime }]} /> : null}
                  {n?.activities ? <View style={[styles.dot, { backgroundColor: colors.waterOnDark }]} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Farm notebook: a diary page, tasks, then diagnoses and logged work grouped by day. */
export function NotebookScreen({ navigation }) {
  const tabSpace = useTabBarSpace();
  const {
    language,
    history,
    journal,
    authToken,
    removeDiagnosis,
    removeActivity,
    clearNotebook,
    tasks,
    toggleTask,
    removeTask,
    syncNow,
    syncStatus,
    lastRestoreCount,
    photoQueue,
    removeQueuedPhoto,
    runQueue,
  } = useApp();
  const [checking, setChecking] = useState(false);
  const [filter, setFilter] = useState('all');
  const [day, setDay] = useState(null);
  const [confirm, confirmSheet] = useConfirm(language);
  const today = tunisNow().date;
  const rtl = language === 'ar';
  const lang = rtl ? 'ar' : 'fr';

  const timeline = useMemo(() => buildTimeline(history, journal), [history, journal]);
  const byDay = useMemo(() => entriesByDay(timeline), [timeline]);
  const recent = useMemo(() => {
    const first = calendarWeeks(today)[0][0].date;
    return Object.entries(byDay).reduce((s, [d, c]) => (d >= first ? { e: s.e + c.diagnoses, w: s.w + c.activities } : s), { e: 0, w: 0 });
  }, [byDay, today]);

  const groups = useMemo(() => {
    const out = [];
    for (const e of timeline) {
      if (filter !== 'all' && e.kind !== filter) continue;
      const date = tunisDate(e.at);
      if (day && date !== day) continue;
      if (!out.length || out[out.length - 1].date !== date) out.push({ date, entries: [] });
      out[out.length - 1].entries.push(e);
    }
    return out;
  }, [timeline, filter, day]);

  const pendingCount = history.filter((d) => d.syncState === 'pending' || d.syncState === 'local').length;
  const waiting = photoQueue.filter((q) => q.status === 'waiting').length;
  const checkNow = async () => {
    setChecking(true);
    try {
      await runQueue();
    } finally {
      setChecking(false);
    }
  };

  // Every delete asks first, in the app's own sheet (see components/confirm.js).
  const ask = async (opts, action) => {
    if (await confirm(opts)) await action();
  };
  // A synced diagnosis also leaves the account: say so before deleting it.
  const deleteDiagnosis = (d) =>
    ask(
      {
        title: t(language, 'nb.deleteTitle'),
        message: `${diagnosisTitle(d, language)}\n${t(language, authToken && d.syncState !== 'local' ? 'nb.deleteBodyAccount' : 'nb.deleteBody')}`,
      },
      () => removeDiagnosis(d.id)
    );
  const deleteActivity = (a, label) => ask({ title: t(language, 'nb.deleteTitle'), message: `${label}\n${t(language, 'nb.deleteBody')}` }, () => removeActivity(a.id));
  const deleteTask = (task) =>
    ask({ title: t(language, 'nb.deleteTaskTitle'), message: tf(language, 'nb.deleteTaskBody', { title: task.title }) }, () => removeTask(task.id));
  const deleteQueued = (q) => ask({ title: t(language, 'nb.deleteTitle'), message: t(language, 'nb.deleteBody') }, () => removeQueuedPhoto(q.id));
  const entryCount = history.length + journal.length;
  const clearAll = () =>
    ask(
      {
        title: t(language, 'nb.clearTitle'),
        message: tf(language, authToken ? 'nb.clearBodyAccount' : 'nb.clearBody', { n: entryCount }),
        confirmText: t(language, 'nb.clearAll'),
      },
      async () => {
        await clearNotebook();
        setDay(null);
      }
    );
  const sortedTasks = useMemo(() => sortTasks(tasks, today), [tasks, today]);
  const [ty, tm] = today.split('-').map(Number);

  return (
    <ScreenBackground>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: tabSpace }}>
          {/* The diary page: what was noted these four weeks, on a calendar. */}
          <FieldWindow plain height={352}>
            <View style={styles.head}>
              <View style={styles.headTop}>
                <View style={{ flex: 1 }}>
                  <T language={language} variant="label" style={{ color: colors.lime }}>
                    {`${MONTHS[lang][tm - 1]} ${ty}`}
                  </T>
                  <T language={language} variant="title" style={{ color: colors.textOnDark }} accessibilityRole="header">
                    {t(language, 'nb.title')}
                  </T>
                </View>
                <Pressable
                  onPress={() => navigation.navigate('AddActivity')}
                  accessibilityRole="button"
                  accessibilityLabel={t(language, 'nb.add')}
                  style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.85 }]}
                >
                  <Ionicons name="add" size={20} color={colors.forestDeep} />
                  <T language={language} variant="smallStrong" style={{ color: colors.forestDeep }}>
                    {t(language, 'nb.addShort')}
                  </T>
                </Pressable>
              </View>
              <Calendar language={language} today={today} byDay={byDay} selected={day} onSelect={setDay} />
              <View style={styles.legend}>
                <View style={[styles.dot, { backgroundColor: colors.lime }]} />
                <T language={language} variant="caption" style={styles.onDarkMuted}>
                  {tf(language, 'nb.legendExamN', { n: recent.e })}
                </T>
                <View style={[styles.dot, { backgroundColor: colors.waterOnDark, marginStart: spacing.sm }]} />
                <T language={language} variant="caption" style={styles.onDarkMuted}>
                  {tf(language, 'nb.legendWorkN', { n: recent.w })}
                </T>
                <View style={{ flex: 1 }} />
                <T language={language} variant="caption" style={styles.onDarkMuted}>
                  {t(language, 'nb.lastWeeks')}
                </T>
              </View>
            </View>
          </FieldWindow>

          <Sheet>
            <View style={styles.content}>
              {authToken && (pendingCount > 0 || syncStatus !== 'idle') ? (
                <View style={styles.syncBar}>
                  <Ionicons name={syncStatus === 'error' ? 'alert-circle' : 'cloud-upload'} size={18} color={syncStatus === 'error' ? colors.danger : colors.warning} />
                  <T language={language} variant="small" style={{ flex: 1 }}>
                    {syncStatus === 'syncing'
                      ? t(language, 'nb.syncing')
                      : syncStatus === 'error'
                        ? t(language, 'nb.syncFailed')
                        : `${pendingCount} · ${t(language, 'nb.pending')}`}
                  </T>
                  {syncStatus !== 'syncing' ? (
                    <PrimaryButton title={t(language, 'nb.syncNow')} variant="quiet" onPress={() => syncNow()} style={styles.smallBtn} />
                  ) : null}
                </View>
              ) : null}
              {lastRestoreCount > 0 ? (
                <T language={language} variant="small" style={{ marginBottom: spacing.sm, color: colors.success }}>
                  {tf(language, 'nb.restored', { n: lastRestoreCount })}
                </T>
              ) : null}

              {photoQueue.length ? (
                <View style={styles.queue} accessibilityLiveRegion="polite">
                  <View style={styles.metaRow}>
                    <Ionicons name="cloud-offline" size={20} color={colors.warning} />
                    <T language={language} variant="heading" style={{ flex: 1 }}>
                      {t(language, 'queue.waitingTitle')}
                    </T>
                  </View>
                  {waiting ? (
                    <T language={language} variant="small">
                      {t(language, 'queue.waitingBody')}
                    </T>
                  ) : null}
                  {photoQueue.map((q) => (
                    <View key={q.id} style={styles.entry}>
                      <Thumb uri={q.imageUri} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <T language={language} variant="caption">
                          {q.crop ? cropName(q.crop, language) : t(language, 'nb.diagnosis')}
                        </T>
                        <T language={language} variant="bodyStrong" style={{ color: q.status === 'waiting' ? colors.text : colors.warning }}>
                          {q.status === 'waiting'
                            ? t(language, 'queue.waiting')
                            : q.reason === 'not_this_crop' && q.crop
                              ? tf(language, 'queue.notThisCrop', { crop: cropName(q.crop, language) })
                              : t(language, q.reason === 'unsure' ? 'queue.unsure' : q.reason === 'unsupported_crop' ? 'queue.unsupported' : 'queue.badPhoto')}
                        </T>
                      </View>
                      <DeleteButton language={language} label={t(language, 'nb.diagnosis')} onPress={() => deleteQueued(q)} />
                    </View>
                  ))}
                  {waiting ? <PrimaryButton title={t(language, 'queue.tryNow')} variant="outline" icon="refresh" busy={checking} onPress={checkNow} /> : null}
                </View>
              ) : null}

              {/* Tasks: tick when done, trash to delete (with its reminder). */}
              <SectionLabel language={language}>{t(language, 'tasks.title')}</SectionLabel>
              {sortedTasks.length ? (
                sortedTasks.map((task) => {
                  const status = taskStatus(task, today);
                  return (
                    <View key={task.id} style={styles.entry}>
                      <Pressable
                        onPress={() => toggleTask(task.id)}
                        onLongPress={() => deleteTask(task)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: task.done }}
                        accessibilityLabel={task.title}
                        style={({ pressed }) => [styles.taskRow, pressed && styles.pressed]}
                      >
                        <Ionicons name={task.done ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={colors.primary} />
                        <View style={{ flex: 1, gap: 2 }}>
                          <T language={language} variant="bodyStrong" style={task.done ? { color: colors.textMuted, textDecorationLine: 'line-through' } : null}>
                            {task.title}
                          </T>
                          <T language={language} variant="small" style={status === 'overdue' ? { color: colors.accent } : null}>
                            {status === 'done' ? t(language, 'nb.taskDone') : `${t(language, `tasks.${status}`)} · ${relativeDayName(task.due, today, language)}`}
                          </T>
                        </View>
                      </Pressable>
                      <DeleteButton language={language} label={task.title} onPress={() => deleteTask(task)} />
                    </View>
                  );
                })
              ) : (
                <T language={language} variant="small">
                  {t(language, 'tasks.empty')}
                </T>
              )}
              <PrimaryButton title={t(language, 'tasks.add')} variant="quiet" icon="add" onPress={() => navigation.navigate('AddTask')} style={styles.addTask} />

              {/* What to show: everything, examinations, or logged work — and one day. */}
              {timeline.length ? (
                <View style={styles.filters}>
                  {[
                    ['all', 'nb.filterAll'],
                    ['diagnosis', 'nb.filterExams'],
                    ['activity', 'nb.filterWork'],
                  ].map(([id, key]) => (
                    <Chip key={id} language={language} label={t(language, key)} selected={filter === id} onPress={() => setFilter(id)} />
                  ))}
                </View>
              ) : null}
              {day ? (
                <View style={styles.dayBar}>
                  <Ionicons name="calendar-outline" size={18} color={colors.primary} />
                  <T language={language} variant="bodyStrong" style={{ flex: 1 }}>
                    {longDate(day, language)}
                  </T>
                  <PrimaryButton title={t(language, 'nb.showAll')} variant="quiet" onPress={() => setDay(null)} style={styles.smallBtn} />
                </View>
              ) : null}

              {!timeline.length && !photoQueue.length ? (
                <Reveal style={styles.empty}>
                  <Ionicons name="journal" size={40} color={colors.primary} />
                  <T language={language} variant="heading">
                    {t(language, 'nb.emptyTitle')}
                  </T>
                  <T language={language} variant="body">
                    {t(language, 'nb.emptyBody')}
                  </T>
                </Reveal>
              ) : timeline.length && !groups.length ? (
                <T language={language} variant="body" style={{ color: colors.textMuted, marginTop: spacing.md }}>
                  {t(language, day ? 'nb.dayEmpty' : 'nb.filterEmpty')}
                </T>
              ) : null}

              {groups.map((g) => {
                const [gy, gm, gd] = g.date.split('-').map(Number);
                return (
                  <View key={g.date} style={styles.group}>
                    {/* A diary heading: the day's number, then its name and month (not
                        repeated when one day is picked: the bar above names it). */}
                    {day ? null : (
                    <View style={styles.dayHead} accessibilityRole="header">
                      <T language="fr" variant="title" style={styles.dayNum}>
                        {gd}
                      </T>
                      <View>
                        <T language={language} variant="bodyStrong">
                          {g.date === today ? relativeDayName(g.date, today, language) : weekdayLong(g.date, language)}
                        </T>
                        <T language={language} variant="caption">
                          {`${MONTHS[lang][gm - 1]} ${gy}`}
                        </T>
                      </View>
                    </View>
                    )}
                    <View style={[styles.rail, rtl ? styles.railRtl : styles.railLtr]}>
                      {g.entries.map((e) => {
                        if (e.kind === 'diagnosis') {
                          const d = e.item;
                          const s = SYNC[d.syncState] || SYNC.local;
                          const title = diagnosisTitle(d, language);
                          return (
                            <View key={e.id}>
                              <View style={[styles.node, rtl ? styles.nodeRtl : styles.nodeLtr, { backgroundColor: colors.lime, borderColor: colors.forest }]} />
                              <View style={styles.entry}>
                                <Pressable
                                  onPress={() => navigation.navigate('Result', { diagnosisId: d.id, diagnosis: d })}
                                  onLongPress={() => deleteDiagnosis(d)}
                                  accessibilityRole="button"
                                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                                >
                                  <Thumb uri={d.imageUri} />
                                  <View style={{ flex: 1, gap: 3 }}>
                                    <View style={styles.metaRow}>
                                      {d.crop && cropPicture(d.crop) ? <Image source={cropPicture(d.crop)} style={styles.pic} accessible={false} /> : null}
                                      <T language={language} variant="caption" style={{ flexShrink: 1 }}>
                                        {[d.crop ? cropName(d.crop, language) : t(language, 'nb.diagnosis'), tunisTime(d.createdAt)].filter(Boolean).join(' · ')}
                                      </T>
                                    </View>
                                    <T language={language} variant="bodyStrong" numberOfLines={2}>
                                      {title}
                                    </T>
                                    <View style={styles.metaRow}>
                                      <Ionicons name={s.icon} size={14} color={s.tone} />
                                      <T language={language} variant="caption" style={{ color: s.tone, flexShrink: 1 }}>
                                        {t(language, s.key)}
                                        {d.feedback === 'wrong' || d.feedback === 'confirmed'
                                          ? ` · ${t(language, d.feedback === 'wrong' ? 'nb.feedbackWrong' : 'nb.feedbackConfirmed')}`
                                          : ''}
                                      </T>
                                    </View>
                                  </View>
                                </Pressable>
                                <DeleteButton language={language} label={title} onPress={() => deleteDiagnosis(d)} />
                              </View>
                            </View>
                          );
                        }
                        const a = e.item;
                        const type = ACTIVITY_TYPES.find((x) => x.id === a.type) || ACTIVITY_TYPES[ACTIVITY_TYPES.length - 1];
                        const label = t(language, `act.${type.id}`);
                        return (
                          <View key={e.id}>
                            <View style={[styles.node, rtl ? styles.nodeRtl : styles.nodeLtr, { backgroundColor: colors.waterSoft, borderColor: colors.water }]} />
                            <View style={styles.entry}>
                              <Pressable onLongPress={() => deleteActivity(a, label)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                                <View style={[styles.thumb, styles.thumbIcon, { backgroundColor: colors.waterSoft }]}>
                                  <Ionicons name={type.icon} size={24} color={colors.water} />
                                </View>
                                <View style={{ flex: 1, gap: 3 }}>
                                  <View style={styles.metaRow}>
                                    {a.crop && cropPicture(a.crop) ? <Image source={cropPicture(a.crop)} style={styles.pic} accessible={false} /> : null}
                                    <T language={language} variant="caption" style={{ flexShrink: 1 }}>
                                      {[a.crop ? cropName(a.crop, language) : null, tunisTime(a.at)].filter(Boolean).join(' · ')}
                                    </T>
                                  </View>
                                  <T language={language} variant="bodyStrong">
                                    {label}
                                  </T>
                                  {a.note ? (
                                    <T language={language} variant="small" numberOfLines={3}>
                                      {a.note}
                                    </T>
                                  ) : null}
                                </View>
                              </Pressable>
                              <DeleteButton language={language} label={label} onPress={() => deleteActivity(a, label)} />
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                );
              })}

              {entryCount ? <PrimaryButton title={t(language, 'nb.clearAll')} variant="danger" icon="trash-outline" onPress={clearAll} style={styles.clearAll} /> : null}
            </View>
          </Sheet>
        </ScrollView>
      </SafeAreaView>
      {confirmSheet}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  head: {
    flex: 1,
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl + 14,
    gap: spacing.md,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  headTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: 999, backgroundColor: colors.lime },
  onDarkMuted: { color: colors.textOnDarkMuted },

  cal: { gap: 2 },
  calRow: { flexDirection: 'row' },
  calHead: { flex: 1, textAlign: 'center', color: colors.textOnDarkMuted },
  calCell: { flex: 1, alignItems: 'center', height: 40, justifyContent: 'center' },
  calDay: { width: 30, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  calToday: { borderWidth: 1.5, borderColor: colors.lime },
  calOn: { backgroundColor: colors.lime, borderColor: colors.lime },
  // the calendar's own compact size (tabular Figtree from the statSmall role)
  calNum: { color: colors.textOnDark, fontSize: 14, lineHeight: 18 },
  calFuture: { opacity: 0.35 },
  calDots: { flexDirection: 'row', gap: 3, height: 6, marginTop: 2 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 5 },

  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.xxl,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  syncBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
    paddingStart: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.warningSoft,
  },
  smallBtn: { minHeight: 40, paddingHorizontal: spacing.sm },
  queue: { marginBottom: spacing.sm, gap: spacing.xs, padding: spacing.md, borderRadius: radius.sm, backgroundColor: colors.warningSoft },
  iconBtn: { width: layout.touchTarget, height: layout.touchTarget, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  addTask: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 0 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.lg },
  dayBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm, paddingStart: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.primarySoft },
  empty: { marginTop: spacing.xl, gap: spacing.sm, alignItems: 'flex-start' },

  group: { marginTop: spacing.lg },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  dayNum: { minWidth: 34, textAlign: 'center', color: colors.primary, fontVariant: ['tabular-nums'] },
  entry: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  row: { flex: 1, flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: 4, minHeight: layout.touchTarget + 20, alignItems: 'center', borderRadius: 14 },
  taskRow: { flex: 1, flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.xs, minHeight: layout.touchTarget + 8, alignItems: 'center', borderRadius: 14 },
  rail: { borderColor: colors.hairline },
  railLtr: { marginLeft: 16, paddingLeft: 18, borderLeftWidth: 2 },
  railRtl: { marginRight: 16, paddingRight: 18, borderRightWidth: 2 },
  node: { position: 'absolute', top: 38, width: 14, height: 14, borderRadius: 7, borderWidth: 2.5 },
  nodeLtr: { left: -26 },
  nodeRtl: { right: -26 },
  pressed: { backgroundColor: colors.surfaceAlt },
  thumb: { width: 64, height: 64, borderRadius: 16, backgroundColor: colors.surfaceAlt },
  thumbIcon: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  pic: { width: 16, height: 16 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  clearAll: { marginTop: spacing.xl },
});
