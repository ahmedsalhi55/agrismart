import { Component, useEffect } from 'react';
import { Text, View } from 'react-native';
import './src/tasks/weatherBackgroundTask';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppProvider } from './src/context/AppContext';
import { RootNavigator } from './src/navigation/RootNavigator';
import { configureWeatherNotificationsAsync } from './src/services/weatherNotifications';
import { useFonts } from 'expo-font';
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { IBMPlexSansArabic_400Regular } from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular';
import { IBMPlexSansArabic_500Medium } from '@expo-google-fonts/ibm-plex-sans-arabic/500Medium';
import { IBMPlexSansArabic_600SemiBold } from '@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold';
import { setFontsReady, typeStyle } from './src/theme/type';
import { colors } from './src/theme/colors';
import { warmUpVoices } from './src/services/voice';

SplashScreen.preventAutoHideAsync();

class ErrorBoundary extends Component {
  state = { hasError: false, error: null };

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('App crash:', error, info);
  }

  render() {
    if (this.state.hasError) {
      // Outside AppProvider, so the language is unknown: say it in both. Never show
      // the raw error message to a farmer (it is logged above).
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 14, backgroundColor: colors.background }}>
          <Text style={[typeStyle('heading', 'ar'), { textAlign: 'center', writingDirection: 'rtl' }]}>
            حدث خطأ غير متوقع. أغلق التطبيق وأعد فتحه.
          </Text>
          <Text style={[typeStyle('body', 'fr'), { color: colors.textMuted, textAlign: 'center' }]}>
            Une erreur inattendue est survenue. Fermez puis rouvrez l'application.
          </Text>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  // Bundled fonts (no network). If loading fails we continue on system fonts.
  // Figtree for French, IBM Plex Sans Arabic for Arabic; 400 / 500 / 600 only (src/theme/type.js).
  const [fontsLoaded, fontError] = useFonts({
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
  });
  setFontsReady(Boolean(fontsLoaded) && !fontError);

  useEffect(() => {
    configureWeatherNotificationsAsync().catch(() => {});
    // Start the speech engine now so the first "Listen" press speaks at once.
    warmUpVoices().catch(() => {});
  }, []);

  if (!fontsLoaded && !fontError) return null; // native splash stays up meanwhile

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <AppProvider>
            <StatusBar style="dark" />
            <RootNavigator />
          </AppProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
