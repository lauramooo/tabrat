import '../global.css';
import { Chevron, modalTitleStyle } from '@/components/design';
import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_900Black,
} from '@expo-google-fonts/poppins';
import { DMMono_400Regular, DMMono_500Medium } from '@expo-google-fonts/dm-mono';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import * as SplashScreen from 'expo-splash-screen';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { configureFonts, MD3LightTheme, PaperProvider } from 'react-native-paper';
import type { Session } from '@supabase/supabase-js';
import { AuthGate } from '@/components/AuthGate';
import { IntroScreen } from '@/components/IntroScreen';
import { OnboardingScreen } from '@/components/OnboardingScreen';
import { WelcomeScreen } from '@/components/WelcomeScreen';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { bootstrapAuthSync, refreshFromServer } from '@/lib/authSync';
import { listenForNotifications, registerPush } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { useSplitStore } from '@/store/useSplitStore';
import { getStorageItem, setStorageItem } from '@/app/settings';
import { setOnboardingPreviewListener } from '@/utils/onboardingPreview';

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

// On web a refresh reloads everything, so whether the intro has played is kept in sessionStorage:
// it plays again in a new tab, not on a refresh of this one. On a phone the app only starts from
// scratch when it's opened, so it always plays then.
const INTRO_SEEN_KEY = 'intro_seen';
function introSeenThisSession() {
  if (Platform.OS !== 'web') return false;
  try { return window.sessionStorage.getItem(INTRO_SEEN_KEY) === '1'; } catch { return false; }
}
function markIntroSeen() {
  if (Platform.OS !== 'web') return;
  try { window.sessionStorage.setItem(INTRO_SEEN_KEY, '1'); } catch {}
}

// The bill's tabs (see the Stack below).
const BILL_SHEET = { headerShown: false, presentation: 'transparentModal', animation: 'none' } as const;

export default function RootLayout() {
  const router = useRouter();
  const [fontsLoaded] = useFonts({
    Poppins_900Black,
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    DMMono_400Regular,
    DMMono_500Medium,
  });

  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean | undefined>(undefined);
  const [welcomeSeen, setWelcomeSeen] = useState<boolean | undefined>(undefined);
  // TEMPORARY onboarding preview (see utils/onboardingPreview.ts): intro → welcome → sign in →
  // profile page 1 → profile page 2 (opens on the intro), stepped with the keyboard's left/right arrows (web); either end closes it.
  const [preview, setPreview] = useState<number | null>(null);
  useEffect(() => {
    setOnboardingPreviewListener(() => setPreview(0));
    return () => setOnboardingPreviewListener(null);
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || preview === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      // Leave the arrows to a text field that's being typed in.
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const next = preview + (e.key === 'ArrowRight' ? 1 : -1);
      setPreview(next < 0 || next > 4 ? null : next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview]);
  // The opening animation plays when the app is opened, not again on every web refresh of the same tab.
  const [introDone, setIntroDone] = useState(introSeenThisSession);
  const finishIntro = () => { markIntroSeen(); setIntroDone(true); };
  const justSignedIn = useRef(false);
  // A tap-to-join link (tabrat://join/<code>) opened while signed out: remembered here so the
  // join happens right after sign-in/onboarding instead of being dropped for the home screen.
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
    // While the opening screen is up, it takes the splash away itself, once its picture is drawn
    // over it; hiding it any sooner shows a blank frame and the logo jumping in.
    if (fontsLoaded && introDone) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, introDone]);

  useEffect(() => {
    getStorageItem(WELCOME_SEEN_KEY).then((v) => setWelcomeSeen(!!v));
  }, []);

  // Reads the cached session from AsyncStorage — near-instant, not a network round-trip — to
  // decide whether to show the sign-in gate or the app. Also drives the pull-on-login/
  // guest-migration sync in the background once signed in.
  useEffect(() => {
    let signedInUser: string | undefined;
    supabase.auth.getSession().then(({ data }) => { signedInUser = data.session?.user.id; setSession(data.session); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Supabase repeats SIGNED_IN whenever the browser tab regains focus; that's the same person
      // still signed in, not a fresh sign-in, so it mustn't send them back to the home screen.
      if (event === 'SIGNED_IN' && s?.user.id !== signedInUser) justSignedIn.current = true;
      signedInUser = s?.user.id;
      setSession(s);
    });
    const stopSync = bootstrapAuthSync();
    return () => { sub.subscription.unsubscribe(); stopSync(); };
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
  // Force a fresh sign-in back to the home screen instead of wherever that URL happens to point — wait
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

  // Into the app proper: this phone is where your invites go (asked for permission here, not during
  // sign-up), and a tapped invite opens what you were added to — read from the server first, since
  // it's only just yours.
  const inApp = introDone && !!session && needsOnboarding === false;
  const userId = session?.user.id;
  useEffect(() => {
    if (!inApp) return;
    registerPush();
    return listenForNotifications(
      () => { void refreshFromServer({ force: true }); },
      async ({ kind, id }) => {
        await refreshFromServer({ force: true });
        if (kind === 'trip') router.push({ pathname: '/trip/[id]', params: { id } });
        else if (kind === 'home') router.push({ pathname: '/home/[id]', params: { id } });
        else {
          const { history, loadSplit } = useSplitStore.getState();
          const bill = history.find((r) => r.id === id);
          if (bill) { loadSplit(bill, true); router.push('/summary'); }
        }
      },
    );
  }, [inApp, userId, router]);

  if (!fontsLoaded) return null;
  // The opening animation runs while the session is still being read, so nothing waits on it
  // beyond its own length.
  if (!introDone) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style="dark" />
        <IntroScreen onDone={finishIntro} />
      </GestureHandlerRootView>
    );
  }
  // Already played (a web refresh): just the background while the session is read.
  if (session === undefined || welcomeSeen === undefined) {
    return <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }]} />;
  }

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

  if (preview !== null) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }]} />
        <StatusBar style="dark" />
        {preview === 0 ? (
          <IntroScreen onDone={() => setPreview(1)} />
        ) : preview === 1 ? (
          <WelcomeScreen onGetStarted={() => setPreview(2)} />
        ) : preview === 2 ? (
          <AuthGate preview={() => setPreview(3)} />
        ) : (
          <OnboardingScreen preview onComplete={() => setPreview(null)}
            previewPage={preview === 4 ? 1 : 0} onPreviewPage={(p) => setPreview(p + 3)} />
        )}
      </GestureHandlerRootView>
    );
  }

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
            headerTitleStyle: modalTitleStyle,
            headerTitleAlign: 'center',
            contentStyle: { backgroundColor: 'transparent' },
            headerShadowVisible: false,
            headerLeft: () => (
              <Chevron direction="left" size="big" accessibilityLabel="Back" onPress={() => router.back()} style={{ paddingHorizontal: 12 }} />
            ),
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="settings" options={{ title: 'Settings', presentation: 'modal' }} />
          {/* A bill's four steps are tabs of one page, not four pages: moving between them
              replaces the screen, so without animation: 'none' each tap slid in like a whole new screen.
              The page is a full-height card over wherever the bill was opened from (BillSheet in
              FlowSteps), which animates itself, rising in and dropping out, like group-expense below. */}
          <Stack.Screen name="(bill)" options={BILL_SHEET} />
          <Stack.Screen name="activity" options={{ title: 'Activity' }} />
          <Stack.Screen name="trip/new" options={{ title: 'New trip' }} />
          <Stack.Screen name="trip/[id]" options={{ title: 'Trips', headerBackTitle: 'Trips' }} />
          {/* The Balance tab of a trip/home — switching tabs is instant, not a slide to a new page. */}
          <Stack.Screen name="trip/balance" options={{ animation: 'none' }} />
          <Stack.Screen name="home/balance" options={{ animation: 'none' }} />
          {/* A sheet over the group's page (FullModal): it animates itself, rising in and dropping out. */}
          <Stack.Screen name="group-expense" options={{ headerShown: false, presentation: 'transparentModal', animation: 'none' }} />
          <Stack.Screen name="trip/edit-categories" options={{ title: 'Edit categories' }} />
          <Stack.Screen name="home/new" options={{ title: 'New home' }} />
          <Stack.Screen name="home/[id]" options={{ title: 'Home' }} />
          <Stack.Screen name="home/edit-categories" options={{ title: 'Edit categories' }} />
        </Stack>
      </PaperProvider>
    </GestureHandlerRootView>
  );
}
