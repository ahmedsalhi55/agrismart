import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  useWindowDimensions,
  View,
} from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { useApp } from '../context/AppContext';

export function SplashAnimationScreen({ navigation }) {
  const { authToken } = useApp();
  const { width } = useWindowDimensions();
  const logoSize = Math.min(width * 0.45, 280);

  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;

    SplashScreen.hideAsync().catch(() => {});

    Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 800,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1,
          duration: 800,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(logoScale, {
          toValue: 1.05,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(() => {
      if (cancelled) return;
      SplashScreen.hideAsync().catch(() => {});
      navigation.replace(authToken ? 'MainTabs' : 'Auth');
    }, 3200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [authToken, navigation]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#f0f5f0',
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <Animated.Image
        source={require('../../assets/logo.png')}
        style={{
          width: logoSize,
          height: logoSize,
          opacity: logoOpacity,
          transform: [{ scale: logoScale }],
        }}
        resizeMode="contain"
      />
      <Animated.Text
        style={{
          opacity: taglineOpacity,
          fontSize: 16,
          fontWeight: '600',
          color: '#2d7a3a',
          letterSpacing: 1.5,
          marginTop: 16,
          position: 'absolute',
          bottom: 60,
          left: 0,
          right: 0,
          textAlign: 'center',
        }}
      >
        Diagnostic intelligent
      </Animated.Text>
    </View>
  );
}
