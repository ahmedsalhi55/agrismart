import { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { ScreenBackground } from '../components/ScreenBackground';
import { useApp } from '../context/AppContext';
import { layout } from '../theme/layout';
import { spacing } from '../theme/spacing';

export function SplashAnimationScreen({ navigation }) {
  const { authToken } = useApp();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const introSize = Math.min(Math.max(width * 0.55, 220), 320);
  const targetSize = layout.headerLogoSize;

  // HomeScreen uses React Native's built-in SafeAreaView, which only applies
  // top insets on iOS (no-op on Android). Mirror that here so the logo lands
  // exactly where the home header logo renders on both platforms.
  const safeTop = Platform.OS === 'ios' ? insets.top : 0;

  const target = useMemo(() => {
    const contentWidth = Math.min(width, layout.maxContentWidth);
    const contentOffsetX = (width - contentWidth) / 2;
    // Mirrors HomeScreen: brand container left + brandLogo marginLeft nudge.
    const targetLeft =
      contentOffsetX + layout.screenPadding + (layout.headerLogoLeftNudge || 0);
    // Matches HomeScreen's content paddingTop (spacing.xs) so the fly-to-header
    // animation lands exactly on the home logo.
    const targetTop = safeTop + spacing.xs;
    const scale = targetSize / introSize;
    return {
      tx: targetLeft + targetSize / 2 - width / 2,
      ty: targetTop + targetSize / 2 - height / 2,
      scale,
    };
  }, [width, height, safeTop, introSize, targetSize]);

  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.86)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;

    SplashScreen.hideAsync().catch(() => {});

    const intro = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 650,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: 650,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: 600,
        delay: 250,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    const flyToHeader = Animated.parallel([
      Animated.timing(translateX, {
        toValue: target.tx,
        duration: 850,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: target.ty,
        duration: 850,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: target.scale,
        duration: 850,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(taglineOpacity, {
        toValue: 0,
        duration: 350,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    const fadeOutOnly = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: 320,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(taglineOpacity, {
        toValue: 0,
        duration: 220,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    const exit = authToken ? flyToHeader : fadeOutOnly;

    Animated.sequence([intro, Animated.delay(authToken ? 550 : 700), exit]).start(({ finished }) => {
      if (cancelled || !finished) return;
      navigation.replace(authToken ? 'MainTabs' : 'Auth');
    });

    return () => {
      cancelled = true;
    };
  }, [authToken, navigation, opacity, scale, translateX, translateY, taglineOpacity, target]);

  return (
    <ScreenBackground style={styles.root}>
      <Animated.Image
        source={require('../../assets/logo.png')}
        style={{
          width: introSize,
          height: introSize,
          opacity,
          transform: [
            { translateX },
            { translateY },
            { scale },
          ],
        }}
        resizeMode="contain"
      />
      <Animated.Text
        style={[
          styles.tagline,
          { opacity: taglineOpacity, bottom: insets.bottom + 60 },
        ]}
      >
        Diagnostic intelligent
      </Animated.Text>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tagline: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '600',
    color: '#2d7a3a',
    letterSpacing: 1.5,
  },
});
