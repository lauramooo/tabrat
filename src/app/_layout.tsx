import '../global.css';
import { CircleIconButton } from '@/components/design';
import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_900Black,
} from '@expo-google-fonts/poppins';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import * as SplashScreen from 'expo-splash-screen';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { configureFonts, MD3LightTheme, PaperProvider } from 'react-native-paper';
import type { Session } from '@supabase/supabase-js';
import { AuthGate } from '@/components/AuthGate';
import { OnboardingScreen } from '@/components/OnboardingScreen';
import { WelcomeScreen } from '@/components/WelcomeScreen';
import { C } from '@/constants/colors';
import { bootstrapAuthSync } from '@/lib/authSync';
import { supabase } from '@/lib/supabase';
import { getStorageItem, setStorageItem } from '@/app/settings';

const WELCOME_SEEN_KEY = 'welcome_seen';

SplashScreen.preventAutoHideAsync().catch(() => {});

const fontConfig = {
  displayLarge:  { fontFamily: 'Poppins_900Black', letterSpacing: 0 },
  displayMedium: { fontFamily: 'Poppins_900Black', letterSpacing: 0 },
  displaySmall:  { fontFamily: 'Poppins_900Black', letterSpacing: 0 },
  headlineLarge:  { fontFamily: 'Poppins_900Black', letterSpacing: 0 },
  headlineMedium: { fontFamily: 'Poppins_900Black', letterSpacing: 0 },
  headlineSmall:  { fontFamily: 'Poppins_900Black', letterSpacing: 0 },
  titleLarge:  { fontFamily: 'Poppins_600SemiBold' },
  titleMedium: { fontFamily: 'Poppins_600SemiBold' },
  titleSmall:  { fontFamily: 'Poppins_500Medium' },
  bodyLarge:   { fontFamily: 'Poppins_400Regular' },
  bodyMedium:  { fontFamily: 'Poppins_400Regular' },
  bodySmall:   { fontFamily: 'Poppins_400Regular' },
  labelLarge:  { fontFamily: 'Poppins_500Medium' },
  labelMedium: { fontFamily: 'Poppins_500Medium' },
  labelSmall:  { fontFamily: 'Poppins_400Regular' },
};

const paperTheme = {
  ...MD3LightTheme,
  fonts: configureFonts({ config: fontConfig }),
  colors: {
    ...MD3LightTheme.colors,
    primary: '#000000',
    onPrimary: '#FFFFFF',
    primaryContainer: '#F5F2EB',
    onPrimaryContainer: '#000000',
    secondary: '#5FA876',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#E4F2EC',
    onSecondaryContainer: '#000000',
    background: C.bg,
    onBackground: '#1A1A1A',
    surface: C.card,
    onSurface: '#000000',
    surfaceVariant: '#F5F2EB',
    onSurfaceVariant: '#606060',
    outline: '#E8E6E1',
    outlineVariant: '#E8E6E1',
    error: '#D95F52',
    onError: '#FFFFFF',
    errorContainer: '#FDECEA',
    onErrorContainer: '#1A1A1A',
    // Snackbars (undo combine, "Split saved") sit on C.card; Paper's default inverse text is
    // near-white, which made their message unreadable.
    inverseOnSurface: C.text,
  },
};

export default function RootLayout() {
  const router = useRouter();
  const [fontsLoaded] = useFonts({
    Poppins_900Black,
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
  });

  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean | undefined>(undefined);
  const [welcomeSeen, setWelcomeSeen] = useState<boolean | undefined>(undefined);
  const justSignedIn = useRef(false);
  // A tap-to-join link (tabrat://join/<code>) opened while signed out: remembered here so the
  // join happens right after sign-in/onboarding instead of being dropped for the Feed.
  const pendingJoinCode = useRef<string | null>(null);
  const openedUrl = Linking.useURL();
  useEffect(() => {
    if (!openedUrl) return;
    // tabrat://join/123456 parses as host "join" + path "123456"; a dev (exp://…/--/join/123456)
    // link has it all in the path; the Universal Link (…/tabrat/join?code=123456) carries it as a
    // query param.
    const { hostname, path, queryParams } = Linking.parse(openedUrl);
    const m = /(?:^|\/)join\/(\d{6})$/.exec([hostname, path].filter(Boolean).join('/'));
    const q = /(?:^|\/)join(?:\.html)?$/.test(path ?? '') ? String(queryParams?.code ?? '') : '';
    const code = m?.[1] ?? (/^\d{6}$/.test(q) ? q : null);
    if (code) pendingJoinCode.current = code;
  }, [openedUrl]);

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded]);

  useEffect(() => {
    getStorageItem(WELCOME_SEEN_KEY).then((v) => setWelcomeSeen(!!v));
  }, []);

  // Reads the cached session from AsyncStorage — near-instant, not a network round-trip — to
  // decide whether to show the sign-in gate or the app. Also drives the pull-on-login/
  // guest-migration sync in the background once signed in.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_IN') justSignedIn.current = true;
      setSession(s);
    });
    bootstrapAuthSync();
    return () => sub.subscription.unsubscribe();
  }, []);

  // Whenever a session exists, check whether this account has finished onboarding (has a
  // username) — covers a brand-new signup and any pre-existing account that closed the app
  // mid-onboarding, not just fresh sign-ins.
  useEffect(() => {
    if (!session) { setNeedsOnboarding(undefined); return; }
    let cancelled = false;
    supabase.from('profiles').select('username').eq('id', session.user.id).maybeSingle()
      .then(({ data }) => { if (!cancelled) setNeedsOnboarding(!data?.username); });
    return () => { cancelled = true; };
  }, [session]);

  // Swapping from AuthGate/onboarding to the real <Stack> doesn't touch the router — on web
  // especially, whatever URL happened to already be in the address bar (stale from a previous
  // session, or wherever an OAuth redirect landed) is what the Stack renders once it mounts.
  // Force a fresh sign-in back to the Feed instead of wherever that URL happens to point — wait
  // for onboarding to actually finish first so this doesn't fire while it's still showing.
  useEffect(() => {
    if (session && needsOnboarding === false && justSignedIn.current) {
      justSignedIn.current = false;
      const code = pendingJoinCode.current;
      pendingJoinCode.current = null;
      if (code) router.replace({ pathname: '/join/[code]', params: { code } });
      else router.replace('/');
    }
  }, [session, needsOnboarding, router]);

  if (!fontsLoaded || session === undefined || welcomeSeen === undefined) return null;

  if (!session) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }]} />
        <StatusBar style="dark" />
        {welcomeSeen ? (
          <AuthGate />
        ) : (
          <WelcomeScreen onGetStarted={() => { setStorageItem(WELCOME_SEEN_KEY, '1'); setWelcomeSeen(true); }} />
        )}
      </GestureHandlerRootView>
    );
  }

  if (needsOnboarding === undefined) return null;

  if (needsOnboarding) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }]} />
        <StatusBar style="dark" />
        <OnboardingScreen onComplete={() => setNeedsOnboarding(false)} />
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }]} />
      <PaperProvider
        theme={paperTheme}
        settings={{
          // Only hand-picked Figma icons are used app-wide — never Paper's stock icon set.
          icon: () => null,
        }}
      >
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: 'transparent' },
            headerTransparent: true,
            headerTintColor: C.text,
            headerTitleStyle: { fontFamily: 'Poppins_900Black', fontSize: 20, color: C.text },
            contentStyle: { backgroundColor: 'transparent' },
            headerShadowVisible: false,
            headerLeft: () => (
              <CircleIconButton variant="back" size={28} color={C.text} onPress={() => router.back()} style={{ paddingHorizontal: 12 }} />
            ),
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="settings" options={{ title: 'Settings', presentation: 'modal' }} />
          <Stack.Screen name="upload" options={{ title: 'Upload' }} />
          <Stack.Screen name="review" options={{ title: 'Review items' }} />
          <Stack.Screen name="people" options={{ title: 'Add rats' }} />
          <Stack.Screen name="assign" options={{ title: 'Assign items' }} />
          <Stack.Screen name="summary" options={{ title: 'Summary' }} />
          <Stack.Screen name="groups" options={{ title: 'Groups' }} />
          <Stack.Screen name="tabs" options={{ title: 'Split history' }} />
          <Stack.Screen name="friends" options={{ title: 'Rats' }} />
          <Stack.Screen name="trip/new" options={{ title: 'New trip' }} />
          <Stack.Screen name="trip/[id]" options={{ title: 'Trips', headerBackTitle: 'Trips' }} />
          {/* The Expenses tab of a trip/home — switching tabs is instant, not a slide to a new page. */}
          <Stack.Screen name="trip/expenses" options={{ animation: 'none' }} />
          <Stack.Screen name="home/expenses" options={{ animation: 'none' }} />
          <Stack.Screen name="trip/expense" options={{ title: 'Add expense' }} />
          {/* Shown as a centered pop-up over the trip (fade, see-through backdrop) rather than a page. */}
          <Stack.Screen name="trip/manual-entry" options={{ presentation: 'transparentModal', animation: 'fade', headerShown: false }} />
          <Stack.Screen name="trip/edit-categories" options={{ title: 'Edit categories' }} />
          <Stack.Screen name="expense-entry" options={{ title: 'New expense' }} />
          <Stack.Screen name="home/new" options={{ title: 'New home' }} />
          <Stack.Screen name="home/[id]" options={{ title: 'Home' }} />
          <Stack.Screen name="home/edit-categories" options={{ title: 'Edit categories' }} />
          <Stack.Screen name="receipts" options={{ title: 'Receipts' }} />
        </Stack>
      </PaperProvider>
    </GestureHandlerRootView>
  );
}
