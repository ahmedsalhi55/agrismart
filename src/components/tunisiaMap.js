import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { TUNISIA_BOUNDS, TUNISIA_RINGS } from '../data/tunisiaOutline';
import { GOVERNORATES } from '../agri/governorates';
import { colors } from '../theme/colors';
import { useReduceMotion } from './organic';

/**
 * Tunisia drawn from real data, for forest panels: the coastline (Natural Earth), the
 * 24 governorate seats as faint points, and the farm — its GPS point or its
 * governorate's seat — in lime. Not decoration: it answers "where is my farm".
 *
 * Projection: equirectangular, longitudes shrunk by cos(34°) (the country's middle
 * latitude) so the shape isn't stretched. Physical coordinates: a map doesn't mirror
 * in Arabic.
 *
 * @param height  drawn height; the width follows the country's shape (~0.49 × height)
 * @param mark    { lat, lon } of the farm, or null
 * @param reveal  seats appear one by one, north to south (welcome screen)
 */
const K = Math.cos((34 * Math.PI) / 180);
const B = TUNISIA_BOUNDS;
const ASPECT = ((B.lonMax - B.lonMin) * K) / (B.latMax - B.latMin);

export const mapWidthFor = (height) => Math.round(height * ASPECT);

export function TunisiaMap({ height = 180, mark = null, reveal = false }) {
  const width = mapWidthFor(height);
  const s = height / (B.latMax - B.latMin);
  const P = (lon, lat) => [((lon - B.lonMin) * K * s).toFixed(1), ((B.latMax - lat) * s).toFixed(1)];
  const d = useMemo(
    () => TUNISIA_RINGS.map((r) => `M${r.map(([x, y]) => P(x, y).join(',')).join(' L')} Z`).join(' '),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [height]
  );
  const seats = useMemo(() => [...GOVERNORATES].sort((a, b) => b.lat - a.lat), []);

  const reduce = useReduceMotion();
  const [shown, setShown] = useState(reveal && !reduce ? 0 : seats.length);
  const timer = useRef(null);
  useEffect(() => {
    if (!reveal || reduce) {
      setShown(seats.length);
      return undefined;
    }
    setShown(0);
    let n = 0;
    timer.current = setInterval(() => {
      n += 1;
      setShown(n);
      if (n >= seats.length) clearInterval(timer.current);
    }, 70);
    return () => clearInterval(timer.current);
  }, [reveal, reduce, seats.length]);

  const halo = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!mark || reduce) return undefined;
    const loop = Animated.loop(Animated.timing(halo, { toValue: 1, duration: 2200, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [mark, reduce, halo]);

  const m = mark ? P(mark.lon, mark.lat).map(Number) : null;

  return (
    <View style={{ width, height }} accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none">
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Path d={d} fill={colors.forestMid} stroke="rgba(214, 232, 200, 0.55)" strokeWidth={1.2} strokeLinejoin="round" />
        <G>
          {seats.slice(0, shown).map((g) => {
            const [x, y] = P(g.lon, g.lat);
            return <Circle key={g.id} cx={x} cy={y} r={1.9} fill={colors.textOnDarkMuted} opacity={0.7} />;
          })}
        </G>
        {m ? (
          <>
            <Circle cx={m[0]} cy={m[1]} r={9} fill="none" stroke={colors.lime} strokeOpacity={0.45} strokeWidth={1.5} />
            <Circle cx={m[0]} cy={m[1]} r={4.5} fill={colors.lime} />
          </>
        ) : null}
      </Svg>
      {m && !reduce ? (
        <Animated.View
          style={{
            position: 'absolute',
            left: m[0] - 14,
            top: m[1] - 14,
            width: 28,
            height: 28,
            borderRadius: 14,
            borderWidth: 1.5,
            borderColor: colors.lime,
            opacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
            transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.4] }) }],
          }}
        />
      ) : null}
    </View>
  );
}
