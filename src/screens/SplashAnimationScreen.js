import { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { ScreenBackground } from '../components/ScreenBackground';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { colors } from '../theme/colors';
import { headerLogoTarget } from '../theme/layout';
import { typeStyle } from '../theme/type';

/** Upper bound on time spent on the splash, whatever the animation does. */
const SPLASH_MAX_MS = 4000;

export function SplashAnimationScreen({ navigation }) {
  // A farm profile (not an account) decides where the app opens: Today or onboarding.
  const { farm, language } = useApp();
  const hasFarm = Boolean(farm);
  const rtl = language === 'ar';
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const introSize = Math.min(Math.max(width * 0.55, 220), 320);

  // Land exactly on the Today header logo (straight on the photo). Today draws its
  // photo under the status bar and offsets the header by the top inset on every
  // platform, so the same geometry applies on iOS, Android and web.
  const target = useMemo(() => {
    // The full padded logo.png flies; its mark lands on the header's cropped logo.
    const { fullCx, fullCy, fullSize } = headerLogoTarget({ width, insetsTop: insets.top, rtl });
    return { tx: fullCx - width / 2, ty: fullCy - height / 2, scale: fullSize / introSize };
  }, [width, height, insets.top, introSize, rtl]);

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

    const exit = hasFarm ? flyToHeader : fadeOutOnly;

    let left = false;
    const leave = () => {
      if (cancelled || left) return;
      left = true;
      navigation.replace(hasFarm ? 'MainTabs' : 'Onboarding');
    };

    Animated.sequence([intro, Animated.delay(hasFarm ? 550 : 700), exit]).start(({ finished }) => {
      if (finished) leave();
    });
    // Never strand a farmer on the splash: if animation frames are paused (app
    // backgrounded at launch, battery saver, hidden browser tab) the sequence may not
    // finish, so leave anyway after the animation's full length plus a margin.
    const fallback = setTimeout(leave, SPLASH_MAX_MS);

    return () => {
      cancelled = true;
      clearTimeout(fallback);
    };
  }, [hasFarm, navigation, opacity, scale, translateX, translateY, taglineOpacity, target]);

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
          typeStyle('smallStrong', language),
          styles.tagline,
          // Letter-spacing breaks Arabic joining — Latin only.
          { opacity: taglineOpacity, bottom: insets.bottom + 60, letterSpacing: language === 'ar' ? 0 : 1.2 },
        ]}
      >
        {t(language, 'app.tagline')}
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
    color: colors.primary,
  },
});
