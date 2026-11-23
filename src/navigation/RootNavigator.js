import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { GlassTabBar } from '../components/GlassTabBar';
import { colors } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { t } from '../i18n/strings';
import { TodayScreen } from '../screens/TodayScreen';
import { DiagnoseScreen } from '../screens/DiagnoseScreen';
import { NotebookScreen } from '../screens/NotebookScreen';
import { SatelliteScreen } from '../screens/SatelliteScreen';
import { FarmScreen } from '../screens/FarmScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { AddActivityScreen } from '../screens/AddActivityScreen';
import { AddPlotScreen } from '../screens/AddPlotScreen';
import { AddTaskScreen } from '../screens/AddTaskScreen';
import { AnalysisScreen } from '../screens/AnalysisScreen';
import { ResultScreen } from '../screens/ResultScreen';
import { GuidesScreen } from '../screens/GuidesScreen';
import { GuideDetailScreen } from '../screens/GuideDetailScreen';
import { ProfileSettingsScreen } from '../screens/ProfileSettingsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { ForgotPasswordScreen } from '../screens/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../screens/ResetPasswordScreen';
import { SplashAnimationScreen } from '../screens/SplashAnimationScreen';
import { NewsScreen } from '../screens/NewsScreen';
import { listenForNewsTaps } from '../services/push';

const Tab = createBottomTabNavigator();
// Used by the news-notification tap listener (services/push.js), outside any screen.
const navRef = createNavigationContainerRef();
const Stack = createStackNavigator();

const TABS = [
  { name: 'Today', component: TodayScreen, label: 'tab.today', icon: 'sunny' },
  { name: 'Diagnose', component: DiagnoseScreen, label: 'tab.diagnose', icon: 'scan' },
  // next to Diagnose: the satellite says where to look, the camera says what it is
  { name: 'Satellite', component: SatelliteScreen, label: 'tab.satellite', icon: 'mci:satellite-variant' },
  { name: 'Notebook', component: NotebookScreen, label: 'tab.notebook', icon: 'journal' },
  { name: 'Farm', component: FarmScreen, label: 'tab.farm', icon: 'home' },
];

const TAB_ICONS = Object.fromEntries(TABS.map((tab) => [tab.name, tab.icon]));

/**
 * Five tabs under a floating liquid-glass bar (`GlassTabBar`). The bar overlays the
 * screens, so each tab screen pads its scroll content with `useTabBarSpace()`.
 */
function MainTabs() {
  const { language } = useApp();
  return (
    <Tab.Navigator
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <GlassTabBar {...props} icons={TAB_ICONS} language={language} />}
    >
      {TABS.map((tab) => (
        <Tab.Screen key={tab.name} name={tab.name} component={tab.component} options={{ title: t(language, tab.label) }} />
      ))}
    </Tab.Navigator>
  );
}

/**
 * One stack for everything. There is no separate auth stack any more: the app works
 * signed out, and Login/Register are ordinary screens opened when an account is
 * actually needed (photo analysis, notebook backup).
 */
export function RootNavigator() {
  const { loading, language } = useApp();

  useEffect(() => listenForNewsTaps(navRef), []);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    // Web tab title: the screen's own (translated) title, else the app name — never
    // a raw route name like "GuideDetail".
    <NavigationContainer ref={navRef} documentTitle={{ formatter: (options) => options?.title || t(language, 'appName') }}>
      <Stack.Navigator
        initialRouteName="SplashAnimation"
        // headerMode 'float' is invisible here (all headers are hidden) but it turns off
        // @react-navigation/stack's web "page overflow" mode, which hands scrolling to
        // document.body — and Expo's web template sets body { overflow: hidden }, so
        // stack screens (Result, Onboarding, Settings, …) could not scroll at all.
        screenOptions={{ headerShown: false, headerMode: 'float' }}
      >
        <Stack.Screen name="SplashAnimation" component={SplashAnimationScreen} options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="Onboarding" component={OnboardingScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="MainTabs" component={MainTabs} options={{ animation: 'fade' }} />
        <Stack.Screen name="Analysis" component={AnalysisScreen} options={{ gestureEnabled: false }} />
        <Stack.Screen name="Result" component={ResultScreen} />
        <Stack.Screen name="AddActivity" component={AddActivityScreen} />
        <Stack.Screen name="AddPlot" component={AddPlotScreen} />
        <Stack.Screen name="AddTask" component={AddTaskScreen} />
        <Stack.Screen name="Guides" component={GuidesScreen} />
        <Stack.Screen name="GuideDetail" component={GuideDetailScreen} />
        <Stack.Screen name="News" component={NewsScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="ProfileSettings" component={ProfileSettingsScreen} />
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
        <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
