import { useEffect } from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import * as SplashScreen from 'expo-splash-screen';
import { useApp } from '../context/AppContext';

const INTRO_MS = 800;
const PULSE_UP_MS = 200;
const PULSE_DOWN_MS = 200;
const TEXT_FADE_MS = 600;
const TAGLINE_START_MS = 1200;
const TOTAL_MS = 3200;

export function SplashAnimationScreen({ navigation }) {
  const { authToken } = useApp();
  const { width } = useWindowDimensions();
  const logoSize = Math.min(width * 0.45, 280);

  const logoOpacity = useSharedValue(0);
  const logoScale = useSharedValue(0.8);
  const taglineOpacity = useSharedValue(0);

  const logoImageStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));

  const taglineStyle = useAnimatedStyle(() => ({
    opacity: taglineOpacity.value,
  }));

  useEffect(() => {
    let cancelled = false;

    SplashScreen.hideAsync().catch(() => {});

    const cubic = Easing.out(Easing.cubic);

    logoOpacity.value = withTiming(1, { duration: INTRO_MS, easing: cubic });
    logoScale.value = withSequence(
      withTiming(1, { duration: INTRO_MS, easing: cubic }),
      withTiming(1.05, { duration: PULSE_UP_MS, easing: cubic }),
      withTiming(1, { duration: PULSE_DOWN_MS, easing: cubic })
    );

    taglineOpacity.value = withDelay(
      TAGLINE_START_MS,
      withTiming(1, { duration: TEXT_FADE_MS, easing: cubic })
    );

    const navTimeout = setTimeout(() => {
      if (cancelled) return;
      SplashScreen.hideAsync().catch(() => {});
      navigation.replace(authToken ? 'MainTabs' : 'Auth');
    }, TOTAL_MS);

    return () => {
      cancelled = true;
      clearTimeout(navTimeout);
    };
  }, [authToken, navigation]);

  return (
    <View style={styles.root}>
      <View style={styles.center}>
        <Animated.View style={[styles.logoImageWrap, logoImageStyle]}>
          <Image
            source={require('../../assets/logo.png')}
            style={{ width: logoSize, height: logoSize }}
            resizeMode="contain"
          />
        </Animated.View>
      </View>
      <Animated.Text style={[styles.tagline, taglineStyle]}>
        Diagnostic intelligent
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#f0f5f0',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoImageWrap: {
    alignItems: 'center',
  },
  tagline: {
    position: 'absolute',
    bottom: 60,
    left: 0,
    right: 0,
    fontSize: 16,
    fontWeight: '600',
    color: '#2d7a3a',
    letterSpacing: 1.5,
    textAlign: 'center',
  },
});
