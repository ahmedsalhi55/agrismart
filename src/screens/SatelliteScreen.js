import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { ScreenBackground } from '../components/ScreenBackground';
import { PrimaryButton } from '../components/PrimaryButton';
import { SectionLabel, T } from '../components/agri';
import { SpeakButton } from '../components/voice';
import { FieldWindow, Sheet } from '../components/organic';
import { Viewfinder } from '../components/viewfinder';
import { useTabBarSpace } from '../components/GlassTabBar';
import { useApp } from '../context/AppContext';
import { governorateName } from '../agri/governorates';
import {
  FARMER_OBSERVATIONS,
  LEVEL_TONE,
  PATTERNS,
  RAIN_TONE,
  chartRange,
  farmPoint,
  formatChange,
  formatDay,
  formatDiff,
  formatMm,
  formatNdvi,
  gridCell,
  monthShort,
  parseCoords,
  satelliteCopy,
} from '../agri/satellite';
import { locateGovernorate } from '../agri/governorates';
import { getSatelliteReport, satelliteImageUrl } from '../services/satellite';
import { confirmCheck, latestCheck, openCheck } from '../services/fieldChecks';
import { locateFarm } from '../services/locate';
import { diagnosisTitle } from '../utils/diagnosisTitle';
import demo from '../data/satelliteDemo.json';
import { t, tf } from '../i18n/strings';
import { colors, ndviScale } from '../theme/colors';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';
import { inputFont, typeStyle } from '../theme/type';

const DEMO_IMAGES = {
  visual: require('../../assets/satellite/demo-visual.png'),
  ndvi: require('../../assets/satellite/demo-ndvi.png'),
};
const SQUARE_M = 2400; // the pictures cover 2.4 km × 2.4 km around the farm
const DEMO_POINT = { lat: demo.lat, lon: demo.lon };

const TONES = {
  accent: { fg: colors.accent, bg: colors.accentSoft },
  warning: { fg: colors.warning, bg: colors.warningSoft },
  primary: { fg: colors.primary, bg: colors.primarySoft },
  success: { fg: colors.success, bg: colors.primarySoft },
  muted: { fg: colors.textMuted, bg: colors.surfaceAlt },
  water: { fg: colors.water, bg: colors.waterSoft },
};

const DAY = 86400000;
const msOf = (d) => Date.parse(`${d}T00:00:00Z`);

// ---------------------------------------------------------------- charts

/** Axis ticks: two decimals, real minus sign. */
const tickLabel = (v, language) => formatNdvi(v, language).replace(/(\d)\d(\u2069?)$/, '$1$2');

/**
 * This season's dates over the band of earlier years at the same time, for one index:
 * 'ndvi' (greenness) or 'ndmi' (leaf water). A leaf-water value right after rain is drawn
 * hollow: shown, not counted.
 */
function SeasonChart({ report, width, language, tone, idx }) {
  const h = 170;
  const left = 44;
  const right = 10;
  const top = 12;
  const bottom = 24;
  const v = (idx === 'ndmi' ? report.water : report.verdict) || {};
  const pts = (report.series || []).filter((p) => p[idx] != null);
  const end = msOf(report.date);
  const start = end - 150 * DAY;
  const range = chartRange([...pts.map((p) => p[idx]), v.min, v.max, report.current?.[idx]].filter((x) => x != null));
  const x = (d) => left + ((msOf(d) - start) / (end - start)) * (width - left - right);
  const y = (val) => top + (1 - (val - range.min) / (range.max - range.min)) * (h - top - bottom);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p[idx]).toFixed(1)}`).join(' ');
  const recentFrom = end - 30 * DAY;
  const bandX = x(new Date(recentFrom).toISOString().slice(0, 10));
  const months = [];
  for (let m = new Date(start); m <= new Date(end); m.setUTCMonth(m.getUTCMonth() + 1)) {
    const first = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), 1));
    if (first.getTime() >= start) months.push(first.toISOString().slice(0, 10));
  }
  const ticks = [range.min + (range.max - range.min) * 0.15, (range.min + range.max) / 2, range.max - (range.max - range.min) * 0.15];
  const caption = typeStyle('caption', 'fr');
  const ink = idx === 'ndmi' ? colors.water : colors.primary;
  const soft = idx === 'ndmi' ? colors.waterSoft : colors.primarySoft;
  return (
    <View style={styles.ltr} dir="ltr">
      <Svg width={width} height={h} accessible={false}>
        {/* earlier years, only over the weeks they were measured for (the last 30 days) */}
        {v.min != null && v.max != null ? <Rect x={bandX} y={y(v.max)} width={width - right - bandX} height={Math.max(2, y(v.min) - y(v.max))} fill={soft} /> : null}
        {v.median != null ? <Line x1={bandX} x2={width - right} y1={y(v.median)} y2={y(v.median)} stroke={ink} strokeDasharray="4 4" strokeWidth={1} opacity={0.7} /> : null}
        {ticks.map((tk) => (
          <SvgText key={tk} x={left - 6} y={y(tk) + 4} fontSize={10} fill={colors.textMuted} textAnchor="end" fontFamily={caption.fontFamily}>
            {tickLabel(tk, language)}
          </SvgText>
        ))}
        {months.map((m) => (
          <SvgText key={m} x={x(m)} y={h - 6} fontSize={10} fill={colors.textMuted} textAnchor="middle" fontFamily={typeStyle('caption', language).fontFamily}>
            {monthShort(m, language)}
          </SvgText>
        ))}
        <Line x1={left} x2={width - right} y1={h - bottom} y2={h - bottom} stroke={colors.border} strokeWidth={1} />
        {line ? <Path d={line} stroke={ink} strokeWidth={1.8} fill="none" /> : null}
        {pts.map((p) => {
          const recent = msOf(p.date) >= recentFrom;
          const hollow = idx === 'ndmi' && p.wet;
          const fill = recent ? tone.fg : ink;
          return (
            <Circle
              key={p.date}
              cx={x(p.date)}
              cy={y(p[idx])}
              r={recent ? 4.5 : 3}
              fill={hollow ? colors.background : fill}
              stroke={hollow ? fill : colors.background}
              strokeWidth={hollow ? 2 : 1.5}
            />
          );
        })}
      </Svg>
    </View>
  );
}

/** One bar per year: the same weeks, every year; this year in its verdict's colour. */
function YearsChart({ report, width, language, tone, idx }) {
  const h = 170;
  const top = 18;
  const bottom = 22;
  const rows = (report.years || []).filter((yr) => yr[idx] != null).map((yr) => ({ year: yr.year, value: yr[idx], now: false }));
  if (report.current?.[idx] != null)
    rows.push({
      year: Number(report.date.slice(0, 4)),
      value: report.current[idx],
      now: true,
    });
  if (!rows.length) return null;
  const range = chartRange(rows.map((r) => r.value));
  const floor = range.min;
  const gap = 6;
  const bw = (width - gap * (rows.length - 1)) / rows.length;
  const y = (val) => top + (1 - (val - floor) / (range.max - floor)) * (h - top - bottom);
  const cap = typeStyle('caption', 'fr').fontFamily;
  const soft = idx === 'ndmi' ? colors.waterSoft : colors.primarySoft;
  return (
    <View style={styles.ltr} dir="ltr">
      <Svg width={width} height={h} accessible={false}>
        {rows.map((r, i) => {
          const bx = i * (bw + gap);
          const by = y(r.value);
          return (
            <G key={r.year}>
              <Rect x={bx} y={by} width={bw} height={Math.max(2, h - bottom - by)} rx={4} fill={r.now ? tone.fg : soft} />
              <SvgText x={bx + bw / 2} y={by - 5} fontSize={idx === 'ndmi' ? 8.5 : 9.5} fill={r.now ? tone.fg : colors.textMuted} textAnchor="middle" fontFamily={cap}>
                {formatNdvi(r.value, language)}
              </SvgText>
              <SvgText
                x={bx + bw / 2}
                y={h - 6}
                fontSize={10}
                fill={r.now ? colors.text : colors.textMuted}
                textAnchor="middle"
                fontFamily={cap}
                fontWeight={r.now ? '600' : '400'}
              >
                {String(r.year)}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

/** Rain over the same 60 days of every year (mm), this year in the rain status colour. */
function RainChart({ rain, width, language, tone }) {
  const h = 150;
  const top = 18;
  const bottom = 22;
  const rows = (rain.years || []).map((yr) => ({
    year: yr.year,
    mm: yr.mm,
    now: false,
  }));
  if (rain.mm != null) rows.push({ year: Number(rain.to.slice(0, 4)), mm: rain.mm, now: true });
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.mm), rain.normal || 0, 1) * 1.1;
  const gap = 6;
  const bw = (width - gap * (rows.length - 1)) / rows.length;
  const y = (val) => top + (1 - val / max) * (h - top - bottom);
  const cap = typeStyle('caption', 'fr').fontFamily;
  return (
    <View style={styles.ltr} dir="ltr">
      <Svg width={width} height={h} accessible={false}>
        {rows.map((r, i) => {
          const bx = i * (bw + gap);
          const by = y(r.mm);
          return (
            <G key={r.year}>
              <Rect x={bx} y={by} width={bw} height={Math.max(2, h - bottom - by)} rx={4} fill={r.now ? tone.fg : colors.waterSoft} />
              <SvgText x={bx + bw / 2} y={by - 5} fontSize={9.5} fill={r.now ? tone.fg : colors.textMuted} textAnchor="middle" fontFamily={cap}>
                {formatMm(Math.round(r.mm), language)}
              </SvgText>
              <SvgText
                x={bx + bw / 2}
                y={h - 6}
                fontSize={10}
                fill={r.now ? colors.text : colors.textMuted}
                textAnchor="middle"
                fontFamily={cap}
                fontWeight={r.now ? '600' : '400'}
              >
                {String(r.year)}
              </SvgText>
            </G>
          );
        })}
        {rain.normal != null ? <Line x1={0} x2={width} y1={y(rain.normal)} y2={y(rain.normal)} stroke={colors.water} strokeDasharray="4 4" strokeWidth={1} /> : null}
      </Svg>
    </View>
  );
}

/** One measured signal: what it is, the number against the usual, and its level word. */
function SignalRow({ language, icon, label, hint, value, level, tone }) {
  return (
    <View style={styles.signal}>
      <View style={[styles.signalIcon, { backgroundColor: tone.bg }]}>
        <MaterialCommunityIcons name={icon} size={20} color={tone.fg} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.signalHead}>
          <T language={language} variant="smallStrong" style={{ flexShrink: 1 }}>
            {label}
          </T>
          <View style={[styles.levelChip, { backgroundColor: tone.bg }]}>
            <T language={language} variant="caption" style={{ color: tone.fg }}>
              {level}
            </T>
          </View>
        </View>
        <T language={language} variant="body">
          {value}
        </T>
        <T language={language} variant="caption">
          {hint}
        </T>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- screen

/**
 * "The satellite sees, the farmer confirms." Sentinel-2 greenness (NDVI) and leaf water
 * (NDMI) in a 500 m circle around the farm, compared with the same weeks of every
 * earlier year, with the rain of the last 60 days as context, read together into one
 * pattern (early water stress · set-in stress · another cause · normal). Honest about
 * what it is: measured → meaning → possible causes → what to do. A drop sends the
 * farmer to photograph a leaf; the field check then keeps three kinds of evidence apart
 * (satellite measure, AI suggestion, what the farmer saw). Farms without a precise
 * position can set one here (GPS or typed coordinates); meanwhile a real example — an
 * olive plantation near Sfax, live, with today's snapshot bundled for offline.
 */
export function SatelliteScreen({ navigation }) {
  const { language, farm, saveFarmProfile, history } = useApp();
  const tabSpace = useTabBarSpace();
  const { width: screenW } = useWindowDimensions();
  const point = farmPoint(farm);
  const [mode, setMode] = useState(point ? 'mine' : 'demo');
  const [view, setView] = useState('visual');
  const [idx, setIdx] = useState('ndvi'); // which index the charts show
  const [chartW, setChartW] = useState(null); // measured: the window width can include a scrollbar
  const [live, setLive] = useState({
    status: 'idle',
    report: null,
    stale: false,
  });
  const [example, setExample] = useState({ status: 'idle', report: null });
  const [check, setCheck] = useState(null);
  const [showLoc, setShowLoc] = useState(false);
  const [coords, setCoords] = useState('');
  const [locMsg, setLocMsg] = useState(null);
  const [locBusy, setLocBusy] = useState(false);

  const load = useCallback(async () => {
    if (!point) return;
    setLive((s) => ({ ...s, status: 'loading' }));
    try {
      const r = await getSatelliteReport(point);
      setLive({ status: 'ready', report: r.report, stale: r.stale });
    } catch {
      setLive({ status: 'error', report: null, stale: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point?.lat, point?.lon]);

  // The example, live: today's data for the same grove; the bundled snapshot meanwhile
  // and whenever the server can't be reached.
  const loadExample = useCallback(async () => {
    setExample((s) => ({ ...s, status: 'loading' }));
    try {
      const r = await getSatelliteReport(DEMO_POINT);
      setExample({ status: 'ready', report: r.report });
    } catch {
      setExample({ status: 'error', report: null });
    }
  }, []);

  useEffect(() => {
    if (point) setMode('mine');
    else if (mode === 'mine') setMode('demo');
    setLive({ status: 'idle', report: null, stale: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point?.lat, point?.lon]);
  useEffect(() => {
    if (mode === 'mine' && live.status === 'idle') load();
    if (mode === 'demo' && example.status === 'idle') loadExample();
  }, [mode, live.status, example.status, load, loadExample]);

  const isDemo = mode === 'demo';
  const where = isDemo ? DEMO_POINT : point;
  const exampleLive = isDemo && example.report;
  const report = isDemo ? example.report || demo.report : live.report;
  const copy = report ? satelliteCopy(report) : null;
  const pattern = copy?.pattern || 'insufficient';
  const look = PATTERNS[pattern];
  const tone = TONES[look.tone];

  // the field check for this place (evidence: satellite → AI → farmer)
  const refreshCheck = useCallback(async () => {
    if (!where) return;
    setCheck(await latestCheck(where).catch(() => null));
  }, [where?.lat, where?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(
    useCallback(() => {
      refreshCheck();
    }, [refreshCheck]),
  );

  const contentW = Math.min(screenW, layout.maxContentWidth) - layout.screenPadding * 2;
  const headerH = Math.min(Math.min(screenW, layout.maxContentWidth), 440);
  const ring = Math.max(18, (headerH * (2 * (report?.radiusM || 500))) / SQUARE_M);

  const image = useMemo(() => {
    if (!report?.image) return null;
    if (isDemo && !exampleLive) return DEMO_IMAGES[view];
    return {
      uri: satelliteImageUrl({
        item: report.image.item,
        kind: view,
        lat: where.lat,
        lon: where.lon,
      }),
    };
  }, [report, isDemo, exampleLive, view, where?.lat, where?.lon]);

  const p = copy?.params || {};
  // the three measured signals, each with its number against the usual and a level word
  const greenStatus = copy?.status || 'insufficient';
  const signals = copy
    ? [
        {
          key: 'green',
          icon: 'leaf',
          label: t(language, 'sat.sigGreen'),
          hint: t(language, 'sat.sigGreenHint'),
          value:
            greenStatus === 'insufficient' && p.now == null
              ? t(language, 'sat.sigNone')
              : tf(language, 'sat.sigGreenVal', {
                  now: formatNdvi(p.now, language),
                  usual: formatNdvi(p.usual, language),
                  pct: formatChange(p.change, language),
                }),
          level: t(language, `sat.lvl.${greenStatus}`),
          tone: TONES[LEVEL_TONE[greenStatus]],
        },
        {
          key: 'water',
          icon: 'water-outline',
          label: t(language, 'sat.sigWater'),
          hint: t(language, 'sat.sigWaterHint'),
          value:
            p.waterNow == null
              ? t(language, 'sat.sigNone')
              : tf(language, 'sat.sigWaterVal', {
                  now: formatNdvi(p.waterNow, language),
                  usual: formatNdvi(p.waterUsual, language),
                  diff: formatDiff(p.waterDiff, language),
                }),
          level: t(language, report?.water?.reason === 'wet_soil' ? 'sat.lvl.wet_soil' : `sat.lvl.${copy.waterStatus}`),
          tone: TONES[LEVEL_TONE[copy.waterStatus]],
        },
        {
          key: 'rain',
          icon: 'weather-rainy',
          label: tf(language, 'sat.sigRain', { days: p.rainDays }),
          hint: t(language, 'sat.sigRainHint'),
          value:
            p.rainMm == null || p.rainNormal == null
              ? t(language, 'sat.sigRainNone')
              : tf(language, p.rainRatio == null ? 'sat.sigRainValLow' : 'sat.sigRainVal', {
                  mm: formatMm(p.rainMm, language),
                  normal: formatMm(p.rainNormal, language),
                  pct: p.rainRatio == null ? '' : `${Math.round(p.rainRatio * 100)} %`,
                }),
          level: t(language, `sat.rlvl.${copy.rainStatus}`),
          tone: TONES[RAIN_TONE[copy.rainStatus]],
        },
      ]
    : [];
  const meaning = copy ? t(language, copy.meaningKey) : '';
  const noteParams = {
    mm: formatMm(p.rainMm, language),
    normal: formatMm(p.rainNormal, language),
    days: p.rainDays,
    k: p.waterDates ?? '',
    n: p.dates ?? '',
  };
  const notes = copy ? copy.notes.map((k) => tf(language, k, noteParams)) : [];
  const causes = copy?.causesKey ? t(language, copy.causesKey) : '';
  const todo = copy ? t(language, copy.todoKey) : '';
  const spoken = copy ? [t(language, copy.titleKey), ...signals.map((s) => `${s.label}: ${s.level}. ${s.value}.`), meaning, ...notes, causes, todo].filter(Boolean).join(' ') : '';
  const cell = report ? gridCell(report) : null;
  const rainTone = TONES[RAIN_TONE[copy?.rainStatus || 'unknown']];
  const idxTone = TONES[LEVEL_TONE[idx === 'ndmi' ? copy?.waterStatus || 'insufficient' : greenStatus]];
  const cropToCheck = isDemo ? demo.crop : farm?.crops?.[0];
  const lang = language === 'ar' ? 'ar' : 'fr';
  const label = isDemo
    ? tf(language, 'sat.demoLabel', { place: demo.place[lang] })
    : tf(language, 'sat.liveLabel', {
        place: farm ? governorateName(farm.governorateId, language) : '',
      });
  const year = report ? report.date.slice(0, 4) : '';

  // ---- the farm's position: GPS, or coordinates typed from a map
  const savePoint = async (lat, lon) => {
    const gov = locateGovernorate(lat, lon);
    await saveFarmProfile({
      ...(farm || {}),
      lat,
      lon,
      source: 'gps',
      governorateId: gov?.governorate?.id || farm?.governorateId,
    });
    setShowLoc(false);
    setCoords('');
    setLocMsg(
      tf(language, 'sat.locSaved', {
        lat: lat.toFixed(5),
        lon: lon.toFixed(5),
      }),
    );
  };
  const useGps = async () => {
    setLocBusy(true);
    setLocMsg(null);
    try {
      const r = await locateFarm();
      if (r.ok) await savePoint(r.lat, r.lon);
      else setLocMsg(t(language, r.reason === 'denied' || r.reason === 'blocked' ? 'sat.locDenied' : r.reason === 'outside' ? 'sat.locOutside' : 'sat.locFailed'));
    } finally {
      setLocBusy(false);
    }
  };
  const saveTyped = async () => {
    const c = parseCoords(coords);
    if (!c) {
      setLocMsg(t(language, 'sat.locBad'));
      return;
    }
    await savePoint(c.lat, c.lon);
  };

  // ---- the field check: photograph a leaf, then say what was seen
  const goPhotograph = async () => {
    const id = await openCheck({
      report,
      point: where,
      crop: cropToCheck,
    }).catch(() => null);
    refreshCheck();
    navigation.navigate('Diagnose', {
      crop: cropToCheck,
      fieldCheckId: id,
      at: Date.now(),
    });
  };
  const confirm = async (observed) => {
    let id = check?.id;
    if (!id) id = await openCheck({ report, point: where, crop: cropToCheck }).catch(() => null);
    if (id) await confirmCheck(id, observed);
    refreshCheck();
  };
  const sameDate = check && check.satellite_observation?.date === report?.date;
  const aiDiagnosis = sameDate && check.ai_diagnosis ? history.find((d) => d.id === check.ai_diagnosis.diagnosisId) : null;
  // which kinds of evidence exist — one bar each, not a ladder (the farmer may confirm
  // without a photo)
  const have = [true, Boolean(sameDate && check?.ai_diagnosis), Boolean(sameDate && check?.farmer_confirmation)];
  const [editObs, setEditObs] = useState(false);

  const locationCard = (
    <View style={styles.notice}>
      <Ionicons name="locate-outline" size={20} color={colors.primary} />
      <View style={{ flex: 1, gap: spacing.sm }}>
        <T language={language} variant="smallStrong" style={{ color: colors.text }}>
          {t(language, 'sat.locTitle')}
        </T>
        {!point ? (
          <T language={language} variant="small" style={{ color: colors.text }}>
            {t(language, 'sat.needGps')}
          </T>
        ) : null}
        <PrimaryButton title={t(language, locBusy ? 'sat.locBusy' : 'sat.locUse')} variant="outline" icon="navigate" busy={locBusy} onPress={useGps} />
        <T language={language} variant="caption">
          {t(language, 'sat.locOr')}
        </T>
        <View style={styles.coordRow}>
          <TextInput
            value={coords}
            onChangeText={setCoords}
            placeholder={t(language, 'sat.locPlaceholder')}
            placeholderTextColor={colors.textMuted}
            keyboardType="numbers-and-punctuation"
            autoCorrect={false}
            style={[inputFont('fr'), styles.coordInput]}
            accessibilityLabel={t(language, 'sat.locPlaceholder')}
            onSubmitEditing={saveTyped}
          />
        </View>
        <PrimaryButton title={t(language, 'sat.locSave')} variant="primary" icon="checkmark" onPress={saveTyped} style={styles.coordBtn} />
        <T language={language} variant="caption">
          {t(language, 'sat.locHint')}
        </T>
      </View>
    </View>
  );

  return (
    <ScreenBackground>
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: tabSpace }} keyboardShouldPersistTaps="handled">
          {/* The farm seen from the satellite: a real Sentinel-2 picture (2.4 km), true
              colour or vegetation index, with the measured 500 m circle drawn to scale. */}
          <FieldWindow photo={image || undefined} plain={!image} light height={headerH}>
            <Viewfinder top={14} bottom={44}>
              <T language={language} variant="label" style={{ color: colors.lime }}>
                {label}
              </T>
              <T language={language} variant="title" style={{ color: colors.textOnDark }} accessibilityRole="header">
                {t(language, 'sat.title')}
              </T>
              {report?.image ? (
                <T language={language} variant="caption" style={{ color: colors.textOnDarkMuted }}>
                  {tf(language, 'sat.meta', {
                    date: formatDay(report.image.date, language),
                    cloud: Math.round(report.image.cloud ?? 0),
                  })}
                </T>
              ) : null}
            </Viewfinder>
            {report?.image ? (
              <View
                pointerEvents="none"
                style={[
                  styles.mark,
                  {
                    width: ring,
                    height: ring,
                    marginLeft: -ring / 2,
                    marginTop: -ring / 2,
                  },
                ]}
              >
                <View style={[styles.markRing, { borderRadius: ring / 2 }]} />
                <View style={styles.markDot} />
              </View>
            ) : null}
            {report?.image ? (
              <View style={styles.toggleWrap} pointerEvents="box-none">
                <View style={styles.toggle} accessibilityRole="radiogroup">
                  {['visual', 'ndvi'].map((k) => (
                    <Pressable
                      key={k}
                      onPress={() => setView(k)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: view === k }}
                      style={[styles.toggleBtn, view === k && styles.toggleOn]}
                    >
                      <T
                        language={language}
                        variant="caption"
                        style={{
                          color: view === k ? colors.forestDeep : colors.textOnDark,
                        }}
                      >
                        {t(language, k === 'visual' ? 'sat.viewTrue' : 'sat.viewNdvi')}
                      </T>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
          </FieldWindow>

          <Sheet>
            <View style={styles.inner}>
              {point ? (
                <View style={styles.modeRow}>
                  <View style={styles.modes} accessibilityRole="radiogroup">
                    {[
                      ['mine', 'sat.mine'],
                      ['demo', 'sat.example'],
                    ].map(([id, key]) => (
                      <Pressable
                        key={id}
                        onPress={() => setMode(id)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: mode === id }}
                        style={[styles.modeBtn, mode === id && styles.modeOn]}
                      >
                        <T
                          language={language}
                          variant="smallStrong"
                          style={{
                            color: mode === id ? colors.textOnDark : colors.primary,
                          }}
                        >
                          {t(language, key)}
                        </T>
                      </Pressable>
                    ))}
                  </View>
                  <PrimaryButton title={t(language, 'sat.locChange')} variant="quiet" icon="locate" onPress={() => setShowLoc((v) => !v)} style={styles.quiet} />
                </View>
              ) : null}
              {!point || showLoc ? locationCard : null}
              {locMsg ? (
                <T language={language} variant="small" style={{ marginBottom: spacing.sm }} accessibilityLiveRegion="polite">
                  {locMsg}
                </T>
              ) : null}

              {!isDemo && live.status === 'loading' ? (
                <View style={styles.loading}>
                  <ActivityIndicator color={colors.primary} />
                  <T language={language} variant="small">
                    {tf(language, 'sat.loading', {
                      n: new Date().getUTCFullYear() - 2017,
                    })}
                  </T>
                </View>
              ) : null}
              {!isDemo && live.status === 'error' ? (
                <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
                  <T language={language} variant="body">
                    {t(language, 'sat.error')}
                  </T>
                  <PrimaryButton title={t(language, 'sat.retry')} variant="outline" icon="refresh" onPress={load} />
                </View>
              ) : null}
              {(!isDemo && live.stale && report) || (isDemo && example.status === 'error') ? (
                <T language={language} variant="small" style={{ marginBottom: spacing.sm }}>
                  {tf(language, 'sat.lastKnown', {
                    date: formatDay(report?.date, language),
                  })}
                </T>
              ) : null}

              {report && copy ? (
                <View>
                  {/* The combined verdict: colour + icon + words, never colour alone. */}
                  <View style={[styles.verdict, { backgroundColor: tone.bg }]}>
                    <View style={[styles.verdictIcon, { backgroundColor: colors.background }]}>
                      <MaterialCommunityIcons name={look.icon} size={24} color={tone.fg} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <T language={language} variant="caption">
                        {formatDay(report.date, language)}
                      </T>
                      <T language={language} variant="heading" style={{ color: tone.fg }}>
                        {t(language, copy.titleKey)}
                      </T>
                    </View>
                  </View>

                  {/* Measured: three signals, each against the same weeks of earlier years. */}
                  <SectionLabel language={language}>{t(language, 'sat.sigTitle')}</SectionLabel>
                  <View style={styles.signals}>
                    {signals.map((s) => (
                      <SignalRow key={s.key} language={language} icon={s.icon} label={s.label} hint={s.hint} value={s.value} level={s.level} tone={s.tone} />
                    ))}
                  </View>

                  {/* The two satellite measures together: which of four cases the farm is in. */}
                  <View style={styles.grid} accessible accessibilityLabel={`${t(language, 'sat.gridTitle')}. ${t(language, copy.titleKey)}`}>
                    <T language={language} variant="smallStrong" style={{ marginBottom: spacing.xs }}>
                      {t(language, 'sat.gridTitle')}
                    </T>
                    <View style={styles.gridRow}>
                      <View style={styles.gridAxis} />
                      {['ok', 'low'].map((g) => (
                        <View key={g} style={styles.gridHead}>
                          <T language={language} variant="caption" style={{ textAlign: 'center' }}>
                            {t(language, g === 'ok' ? 'sat.gridGreenOk' : 'sat.gridGreenLow')}
                          </T>
                        </View>
                      ))}
                    </View>
                    {['ok', 'low'].map((w) => (
                      <View key={w} style={styles.gridRow}>
                        <View style={styles.gridAxis}>
                          <T language={language} variant="caption">
                            {t(language, w === 'ok' ? 'sat.gridWaterOk' : 'sat.gridWaterLow')}
                          </T>
                        </View>
                        {['ok', 'low'].map((g) => {
                          const here = cell && cell.green === g && cell.water === w;
                          return (
                            <View
                              key={g}
                              style={[
                                styles.gridCell,
                                here && {
                                  borderColor: tone.fg,
                                  backgroundColor: tone.bg,
                                },
                              ]}
                            >
                              {here ? <Ionicons name="location" size={16} color={tone.fg} /> : null}
                              <T
                                language={language}
                                variant={here ? 'smallStrong' : 'caption'}
                                style={{
                                  textAlign: 'center',
                                  color: here ? tone.fg : colors.textMuted,
                                }}
                              >
                                {t(language, `sat.cell.${g}_${w}`)}
                              </T>
                            </View>
                          );
                        })}
                      </View>
                    ))}
                    <T language={language} variant="caption" style={{ marginTop: spacing.xs }}>
                      {t(language, cell ? 'sat.gridHere' : 'sat.gridNone')}
                    </T>
                  </View>

                  {/* Then what it means, then why it could be, then what to do. */}
                  {[
                    ['bulb-outline', 'sat.meaningTitle', [meaning, ...notes].join(' ')],
                    ['help-circle-outline', 'sat.causesTitle', causes],
                    ['walk-outline', 'sat.todoTitle', todo],
                  ]
                    .filter(([, , body]) => body)
                    .map(([icon, key, body]) => (
                      <View key={key} style={styles.step}>
                        <Ionicons name={icon} size={20} color={colors.primary} style={styles.stepIcon} />
                        <View style={{ flex: 1, gap: 2 }}>
                          <T language={language} variant="smallStrong" style={{ color: colors.primary }}>
                            {t(language, key)}
                          </T>
                          <T language={language} variant="body">
                            {body}
                          </T>
                        </View>
                      </View>
                    ))}

                  <View style={styles.actions}>
                    <SpeakButton text={spoken} language={language} compact />
                    {look.inspect ? <PrimaryButton title={t(language, 'sat.photo')} variant="accent" icon="camera" onPress={goPhotograph} style={{ flex: 1 }} /> : null}
                  </View>

                  {/* Evidence, never merged: what the satellite measured, what the AI
                      suggested from the photo, what the farmer saw on the ground. */}
                  {look.inspect ? (
                    <View style={styles.evidence}>
                      <View style={styles.evHead}>
                        <T language={language} variant="heading" style={{ flex: 1 }}>
                          {t(language, 'sat.evTitle')}
                        </T>
                        <T language={language} variant="caption">
                          {tf(language, 'sat.levelOf', {
                            n: have.filter(Boolean).length,
                          })}
                        </T>
                      </View>
                      <View style={styles.levels}>
                        {have.map((on, i) => (
                          <View
                            key={i}
                            style={[
                              styles.levelBar,
                              on && {
                                backgroundColor: i === 2 ? colors.success : colors.primary,
                              },
                            ]}
                          />
                        ))}
                      </View>

                      <View style={styles.evRow}>
                        <View style={[styles.evDot, styles.evDone]}>
                          <MaterialCommunityIcons name="satellite-variant" size={16} color={colors.textOnDark} />
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <T language={language} variant="smallStrong">
                            {t(language, 'sat.ev1')}
                          </T>
                          <T language={language} variant="small" style={{ color: tone.fg }}>
                            {t(language, copy.titleKey)}
                          </T>
                          <T language={language} variant="small">
                            {tf(language, 'sat.ev1Body', {
                              now: formatNdvi(p.now, language),
                              pct: formatChange(p.change, language),
                              date: formatDay(report.date, language),
                            })}
                          </T>
                        </View>
                      </View>

                      <View style={styles.evRow}>
                        <View style={[styles.evDot, have[1] && styles.evDone]}>
                          <Ionicons name="sparkles" size={15} color={have[1] ? colors.textOnDark : colors.textMuted} />
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <T language={language} variant="smallStrong">
                            {t(language, 'sat.ev2')}
                          </T>
                          {aiDiagnosis ? (
                            <Pressable
                              onPress={() =>
                                navigation.navigate('Result', {
                                  diagnosisId: aiDiagnosis.id,
                                  diagnosis: aiDiagnosis,
                                })
                              }
                              accessibilityRole="link"
                            >
                              <T language={language} variant="small" style={{ color: colors.primary }}>
                                {diagnosisTitle(aiDiagnosis, language)}
                              </T>
                            </Pressable>
                          ) : (
                            <T language={language} variant="small">
                              {t(language, 'sat.ev2None')}
                            </T>
                          )}
                        </View>
                      </View>

                      <View style={styles.evRow}>
                        <View style={[styles.evDot, have[2] && { backgroundColor: colors.success }]}>
                          <Ionicons name="person" size={15} color={have[2] ? colors.textOnDark : colors.textMuted} />
                        </View>
                        <View style={{ flex: 1, gap: spacing.xs }}>
                          <T language={language} variant="smallStrong">
                            {t(language, 'sat.ev3')}
                          </T>
                          {have[2] && !editObs ? (
                            <View style={styles.obsDone}>
                              <T language={language} variant="small" style={{ flex: 1, color: colors.success }}>
                                {t(language, `sat.obs.${check.farmer_confirmation.observed}`)}
                              </T>
                              <PrimaryButton title={t(language, 'sat.ev3Change')} variant="quiet" onPress={() => setEditObs(true)} style={styles.quiet} />
                            </View>
                          ) : (
                            <View style={{ gap: spacing.xs }}>
                              <T language={language} variant="small">
                                {t(language, 'sat.ev3Ask')}
                              </T>
                              <View style={styles.obsWrap}>
                                {FARMER_OBSERVATIONS.map((o) => (
                                  <Pressable
                                    key={o.id}
                                    onPress={async () => {
                                      await confirm(o.id);
                                      setEditObs(false);
                                    }}
                                    accessibilityRole="button"
                                    style={({ pressed }) => [styles.obsChip, pressed && { opacity: 0.7 }]}
                                  >
                                    <Ionicons name={o.icon} size={16} color={colors.primary} />
                                    <T
                                      language={language}
                                      variant="smallStrong"
                                      style={{
                                        color: colors.primary,
                                        flexShrink: 1,
                                      }}
                                    >
                                      {t(language, `sat.obs.${o.id}`)}
                                    </T>
                                  </Pressable>
                                ))}
                              </View>
                            </View>
                          )}
                        </View>
                      </View>

                      <T language={language} variant="caption" style={{ marginTop: spacing.sm }}>
                        {t(language, 'sat.evRule')}
                      </T>
                    </View>
                  ) : null}

                  <View onLayout={(e) => setChartW(Math.floor(e.nativeEvent.layout.width))} />
                  <SectionLabel language={language}>{t(language, 'sat.seasonTitle')}</SectionLabel>
                  {/* which index the two charts show */}
                  <View style={[styles.modes, styles.idxToggle]} accessibilityRole="radiogroup">
                    {[
                      ['ndvi', 'sat.idxGreen', 'leaf'],
                      ['ndmi', 'sat.idxWater', 'water-outline'],
                    ].map(([id, key, icon]) => (
                      <Pressable
                        key={id}
                        onPress={() => setIdx(id)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: idx === id }}
                        style={[
                          styles.modeBtn,
                          styles.idxBtn,
                          idx === id && {
                            backgroundColor: id === 'ndmi' ? colors.water : colors.forest,
                          },
                        ]}
                      >
                        <MaterialCommunityIcons name={icon} size={16} color={idx === id ? colors.textOnDark : id === 'ndmi' ? colors.water : colors.primary} />
                        <T
                          language={language}
                          variant="smallStrong"
                          style={{
                            color: idx === id ? colors.textOnDark : id === 'ndmi' ? colors.water : colors.primary,
                          }}
                        >
                          {t(language, key)}
                        </T>
                      </Pressable>
                    ))}
                  </View>
                  <SeasonChart report={report} width={chartW || contentW} language={language} tone={idxTone} idx={idx} />
                  <View style={styles.legendRow}>
                    <View
                      style={[
                        styles.swatch,
                        {
                          backgroundColor: idx === 'ndmi' ? colors.waterSoft : colors.primarySoft,
                        },
                      ]}
                    />
                    <T language={language} variant="caption">
                      {t(language, 'sat.seasonUsual')}
                    </T>
                  </View>
                  <T language={language} variant="caption">
                    {t(language, 'sat.seasonHint')}
                  </T>
                  {idx === 'ndmi' && (report.series || []).some((s) => s.wet) ? (
                    <T language={language} variant="caption">
                      {t(language, 'sat.seasonWet')}
                    </T>
                  ) : null}

                  <SectionLabel language={language}>{t(language, 'sat.yearsTitle')}</SectionLabel>
                  <YearsChart report={report} width={chartW || contentW} language={language} tone={idxTone} idx={idx} />
                  <T language={language} variant="caption">
                    {tf(language, 'sat.yearsHint', {
                      idx: t(language, idx === 'ndmi' ? 'sat.idxWater' : 'sat.idxGreen'),
                      date: formatDay(report.date, language, false),
                      from: report.years?.[0]?.year ?? '',
                      year,
                    })}
                  </T>

                  {report.rain?.years?.length ? (
                    <View>
                      <SectionLabel language={language}>
                        {tf(language, 'sat.rainTitle', {
                          days: report.rain.windowDays,
                        })}
                      </SectionLabel>
                      <RainChart rain={report.rain} width={chartW || contentW} language={language} tone={rainTone} />
                      <View style={styles.legendRow}>
                        <View style={styles.dashRow}>
                          {[0, 1, 2].map((i) => (
                            <View key={i} style={styles.dashSeg} />
                          ))}
                        </View>
                        <T language={language} variant="caption">
                          {t(language, 'sat.rainUsual')}
                        </T>
                      </View>
                      <T language={language} variant="caption">
                        {tf(language, 'sat.rainPeriod', {
                          from: formatDay(report.rain.from, language, false),
                          to: formatDay(report.rain.to, language, false),
                        })}
                      </T>
                    </View>
                  ) : null}

                  {view === 'ndvi' ? (
                    <View style={styles.scale}>
                      <T language={language} variant="caption">
                        {t(language, 'sat.legendLow')}
                      </T>
                      <View style={styles.scaleBar}>
                        {ndviScale.map((c) => (
                          <View key={c} style={{ flex: 1, backgroundColor: c }} />
                        ))}
                      </View>
                      <T language={language} variant="caption">
                        {t(language, 'sat.legendHigh')}
                      </T>
                    </View>
                  ) : null}

                </View>
              ) : null}
            </View>
          </Sheet>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  inner: {
    paddingHorizontal: layout.screenPadding,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  mark: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markRing: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 2,
    borderColor: colors.lime,
  },
  markDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.lime,
  },
  toggleWrap: {
    position: 'absolute',
    top: 30,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  toggle: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(14, 36, 25, 0.72)',
  },
  toggleBtn: {
    paddingHorizontal: spacing.md,
    minHeight: 32,
    justifyContent: 'center',
    borderRadius: 999,
  },
  toggleOn: { backgroundColor: colors.lime },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  modes: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 999,
    backgroundColor: colors.surfaceAlt,
  },
  coordRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  coordInput: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    textAlign: 'left',
    writingDirection: 'ltr',
  },
  coordBtn: {
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: spacing.lg,
  },
  evidence: {
    marginTop: spacing.xl,
    padding: spacing.md,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  evHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  levels: { flexDirection: 'row', gap: 4, marginBottom: spacing.xs },
  levelBar: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
  },
  evRow: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.xs },
  evDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  evDone: { backgroundColor: colors.primary },
  obsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  obsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    minHeight: 40,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  obsDone: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  modeBtn: {
    paddingHorizontal: spacing.md,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: 999,
  },
  modeOn: { backgroundColor: colors.forest },
  notice: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 16,
    backgroundColor: colors.primarySoft,
    marginBottom: spacing.md,
  },
  quiet: { alignSelf: 'flex-start', minHeight: 36, paddingHorizontal: 0 },
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
  verdict: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 18,
  },
  verdictIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  step: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  stepIcon: { width: 22, marginTop: 2 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.xs,
  },
  swatch: { width: 14, height: 10, borderRadius: 2 },
  scale: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  scaleBar: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  // charts read left to right (time, years) in both languages; SVG text-anchor follows
  // the text direction, so without this the Arabic axis labels slide into the plot
  ltr: { direction: 'ltr' },
  signals: { gap: spacing.sm },
  signal: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  signalIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  levelChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 999,
  },
  grid: {
    marginTop: spacing.lg,
    padding: spacing.sm,
    borderRadius: 16,
    backgroundColor: colors.surfaceAlt,
  },
  gridRow: { flexDirection: 'row', gap: 6, marginTop: 6 },
  gridAxis: { width: 92, justifyContent: 'center' },
  gridHead: { flex: 1, justifyContent: 'flex-end' },
  gridCell: {
    flex: 1,
    minHeight: 64,
    padding: 6,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  idxToggle: { alignSelf: 'flex-start', marginBottom: spacing.sm },
  idxBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dashRow: { flexDirection: 'row', gap: 2, width: 16 },
  dashSeg: { width: 4, height: 1.5, backgroundColor: colors.water },
});
