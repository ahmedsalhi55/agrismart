import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Rect, Stop } from 'react-native-svg';

const PALETTES = {
  'clear-day': { from: '#FFE7A0', to: '#FFC36B' },
  'clear-night': { from: '#2A3858', to: '#4D5E85' },
  'pcloud-day': { from: '#DCEBFA', to: '#B3D2EE' },
  'pcloud-night': { from: '#3A476A', to: '#5C6A92' },
  cloudy: { from: '#E6ECEF', to: '#C0CCD3' },
  rain: { from: '#A1B5BE', to: '#6F8088' },
  storm: { from: '#5C6772', to: '#3D4751' },
  snow: { from: '#EAF3F9', to: '#C8DAE4' },
  mist: { from: '#D9DFE1', to: '#B5BFC3' },
  unknown: { from: '#F7FBF6', to: '#E3EFDC' },
};

export function classifyWeatherIcon(icon) {
  if (!icon || typeof icon !== 'string') return 'unknown';
  const code = icon.slice(0, 2);
  const isNight = icon.endsWith('n');
  if (code === '01') return isNight ? 'clear-night' : 'clear-day';
  if (code === '02') return isNight ? 'pcloud-night' : 'pcloud-day';
  if (code === '03' || code === '04') return 'cloudy';
  if (code === '09' || code === '10') return 'rain';
  if (code === '11') return 'storm';
  if (code === '13') return 'snow';
  if (code === '50') return 'mist';
  return 'unknown';
}

function GradientLayer({ kind }) {
  const { from, to } = PALETTES[kind] || PALETTES.unknown;
  const id = useId();
  const gradId = `wb-${id.replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <Defs>
        <SvgGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={from} stopOpacity="1" />
          <Stop offset="1" stopColor={to} stopOpacity="1" />
        </SvgGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradId})`} />
    </Svg>
  );
}

function Sun({ tone = 'day' }) {
  const core = tone === 'night' ? '#F4ECCB' : '#FFD96B';
  const halo = tone === 'night' ? 'rgba(244, 236, 203, 0.25)' : 'rgba(255, 200, 90, 0.45)';
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.08,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [scale]);
  return (
    <Animated.View
      style={[styles.sunWrap, { transform: [{ scale }] }]}
      pointerEvents="none"
    >
      <View style={[styles.sunHalo, { backgroundColor: halo }]} />
      <View style={[styles.sunCore, { backgroundColor: core }]} />
    </Animated.View>
  );
}

function CloudShape({ size = 80, color = 'rgba(255,255,255,0.78)', style }) {
  return (
    <View style={[{ width: size, height: size * 0.62 }, style]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 100 62">
        <Path
          d="M22 54 Q4 54 4 38 Q4 23 21 22 Q26 8 44 8 Q62 8 66 22 Q86 22 86 40 Q86 54 70 54 Z"
          fill={color}
        />
      </Svg>
    </View>
  );
}

function CloudsCluster({ tone = 'day' }) {
  const a = useRef(new Animated.Value(0)).current;
  const b = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const drift = (val, distance, dur) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(val, {
            toValue: distance,
            duration: dur,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: dur,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ])
      );
    const la = drift(a, 8, 5200);
    const lb = drift(b, -10, 6400);
    la.start();
    lb.start();
    return () => {
      la.stop();
      lb.stop();
    };
  }, [a, b]);

  const baseColor =
    tone === 'night' ? 'rgba(220, 226, 240, 0.55)' : 'rgba(255, 255, 255, 0.82)';
  const dimColor =
    tone === 'night' ? 'rgba(190, 198, 215, 0.35)' : 'rgba(255, 255, 255, 0.55)';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        style={[
          styles.cloudA,
          { transform: [{ translateX: a }] },
        ]}
      >
        <CloudShape size={104} color={baseColor} />
      </Animated.View>
      <Animated.View
        style={[
          styles.cloudB,
          { transform: [{ translateX: b }] },
        ]}
      >
        <CloudShape size={70} color={dimColor} />
      </Animated.View>
    </View>
  );
}

function buildParticles(count, lengthRange, durationRange) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push({
      xPct: Math.random() * 100,
      delay: Math.random() * 1600,
      duration: durationRange[0] + Math.random() * (durationRange[1] - durationRange[0]),
      length: lengthRange[0] + Math.random() * (lengthRange[1] - lengthRange[0]),
      thickness: 1 + Math.random() * 1.2,
      angle: -8 + Math.random() * 6,
    });
  }
  return out;
}

function Rain({ heavy = false }) {
  const count = heavy ? 20 : 14;
  const drops = useMemo(() => buildParticles(count, [10, 18], [700, 1300]), [count]);
  const values = useRef(drops.map(() => new Animated.Value(0))).current;
  const [boxH, setBoxH] = useState(120);

  useEffect(() => {
    const anims = drops.map((d, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(d.delay),
          Animated.timing(values[i], {
            toValue: 1,
            duration: d.duration,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(values[i], {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      )
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [drops, values]);

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e) => setBoxH(e.nativeEvent.layout.height)}
    >
      {drops.map((d, i) => {
        const ty = values[i].interpolate({
          inputRange: [0, 1],
          outputRange: [-d.length - 4, boxH + 4],
        });
        return (
          <Animated.View
            key={i}
            style={[
              styles.raindrop,
              {
                left: `${d.xPct}%`,
                width: d.thickness,
                height: d.length,
                transform: [{ translateY: ty }, { rotate: `${d.angle}deg` }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

function Snow() {
  const flakes = useMemo(() => {
    const arr = [];
    for (let i = 0; i < 16; i++) {
      arr.push({
        xPct: Math.random() * 100,
        delay: Math.random() * 2400,
        duration: 3200 + Math.random() * 2400,
        size: 3 + Math.random() * 4,
        sway: 8 + Math.random() * 14,
      });
    }
    return arr;
  }, []);
  const yVals = useRef(flakes.map(() => new Animated.Value(0))).current;
  const xVals = useRef(flakes.map(() => new Animated.Value(0))).current;
  const [boxH, setBoxH] = useState(120);

  useEffect(() => {
    const anims = flakes.flatMap((f, i) => [
      Animated.loop(
        Animated.sequence([
          Animated.delay(f.delay),
          Animated.timing(yVals[i], {
            toValue: 1,
            duration: f.duration,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
          Animated.timing(yVals[i], {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(xVals[i], {
            toValue: 1,
            duration: f.duration / 2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(xVals[i], {
            toValue: -1,
            duration: f.duration / 2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      ),
    ]);
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [flakes, yVals, xVals]);

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e) => setBoxH(e.nativeEvent.layout.height)}
    >
      {flakes.map((f, i) => {
        const ty = yVals[i].interpolate({
          inputRange: [0, 1],
          outputRange: [-f.size - 4, boxH + 4],
        });
        const tx = xVals[i].interpolate({
          inputRange: [-1, 1],
          outputRange: [-f.sway, f.sway],
        });
        return (
          <Animated.View
            key={i}
            style={[
              styles.snowflake,
              {
                left: `${f.xPct}%`,
                width: f.size,
                height: f.size,
                borderRadius: f.size,
                transform: [{ translateY: ty }, { translateX: tx }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

function MistLines() {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: 5400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(a, { toValue: 0, duration: 5400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [a]);
  const tx = a.interpolate({ inputRange: [0, 1], outputRange: [-12, 12] });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: tx }] }]} pointerEvents="none">
      <View style={[styles.mistLine, { top: '32%', opacity: 0.55 }]} />
      <View style={[styles.mistLine, { top: '54%', opacity: 0.45 }]} />
      <View style={[styles.mistLine, { top: '74%', opacity: 0.35 }]} />
    </Animated.View>
  );
}

function Lightning() {
  const flash = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(2500 + Math.random() * 1800),
        Animated.timing(flash, { toValue: 1, duration: 80, useNativeDriver: true }),
        Animated.timing(flash, { toValue: 0, duration: 140, useNativeDriver: true }),
        Animated.delay(160),
        Animated.timing(flash, { toValue: 0.7, duration: 80, useNativeDriver: true }),
        Animated.timing(flash, { toValue: 0, duration: 220, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [flash]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: '#FAF6D9', opacity: flash }]}
    />
  );
}

export function WeatherBackdrop({ icon }) {
  const kind = classifyWeatherIcon(icon);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <GradientLayer kind={kind} />
      {kind === 'clear-day' ? <Sun tone="day" /> : null}
      {kind === 'clear-night' ? <Sun tone="night" /> : null}
      {kind === 'pcloud-day' ? (
        <>
          <Sun tone="day" />
          <CloudsCluster tone="day" />
        </>
      ) : null}
      {kind === 'pcloud-night' ? (
        <>
          <Sun tone="night" />
          <CloudsCluster tone="night" />
        </>
      ) : null}
      {kind === 'cloudy' ? <CloudsCluster tone="day" /> : null}
      {kind === 'rain' ? (
        <>
          <CloudsCluster tone="day" />
          <Rain />
        </>
      ) : null}
      {kind === 'storm' ? (
        <>
          <CloudsCluster tone="night" />
          <Rain heavy />
          <Lightning />
        </>
      ) : null}
      {kind === 'snow' ? (
        <>
          <CloudsCluster tone="day" />
          <Snow />
        </>
      ) : null}
      {kind === 'mist' ? <MistLines /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sunWrap: {
    position: 'absolute',
    right: -18,
    top: -14,
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sunHalo: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
  },
  sunCore: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  cloudA: {
    position: 'absolute',
    top: 8,
    left: -16,
  },
  cloudB: {
    position: 'absolute',
    top: 36,
    right: -8,
  },
  raindrop: {
    position: 'absolute',
    top: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 1,
  },
  snowflake: {
    position: 'absolute',
    top: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
  },
  mistLine: {
    position: 'absolute',
    left: -10,
    right: -10,
    height: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 4,
  },
});
