import { requireOptionalNativeModule } from 'expo';
import * as Linking from 'expo-linking';
import * as Updates from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { AppState, Image, Modal, Platform, StyleSheet, View } from 'react-native';
import { ConfirmModal } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { supabase } from '@/lib/supabase';
import { useSplitStore } from '@/store/useSplitStore';

// Keeps everyone on the newest app without swiping it away. Two ways a newer app can exist:
//
// - An `eas update` (JS only) is taken by itself when the app opens: "Updating to the latest
//   version" over the splash picture while it downloads, then a restart into it. expo-updates checks
//   on every launch already but would only apply it on the next cold start; this applies it now.
//   Coming back after a while counts as opening too (a phone keeps the app alive for days), checked
//   here since expo-updates only checks at launch.
// - A new build (native changes) can't arrive that way: an update can't reach an older build (the
//   fingerprint differs). The newest build number is read from `app_builds` (migration 0028) and
//   compared with this install's, and a pop-up offers to open TestFlight.
//
// Neither exists in Expo Go, a dev client, or on web: there nothing shows.

const ASC_APP_ID = '6819115805';
const TESTFLIGHT_APP = `itms-beta://beta.itunes.apple.com/v1/app/${ASC_APP_ID}`;
const TESTFLIGHT_WEB = `https://beta.itunes.apple.com/v1/app/${ASC_APP_ID}`;
const SPLASH = require('../../assets/images/splash-icon.png');
// The splash picture's size on screen (expo-splash-screen's imageWidth in app.json), so the updating
// screen and the restart after it look like the app opening.
const SPLASH_BOX = 260;
// Away at least this long and coming back is "opening the app": it checks again. Shorter (a glance at
// a message) and you carry on where you were. Also keeps checks well under Expo's rate limit.
const AWAY_FOR = 60_000;
// The longest the opening waits on an update before letting you in; one still downloading then is
// taken at the next opening instead.
const OPENING_WINDOW = 20_000;

const otaEnabled = Platform.OS !== 'web' && !__DEV__ && Updates.isEnabled;
// Only the store builds: a preview or dev build has its own build numbers.
const buildCheckEnabled = otaEnabled && Updates.channel === 'production';

type NewBuild = { build: number; url: string };

// This install's build number. expo-application's native side isn't in every build (it's only here as a
// dependency of expo-notifications), and importing the package where it's missing throws at load and takes
// the whole app down — so it's looked up optionally, and without it the new-build check just stays off.
const nativeBuildNumber = () =>
  Number(requireOptionalNativeModule<{ nativeBuildVersion?: string }>('ExpoApplication')?.nativeBuildVersion ?? NaN);

// Kept outside the component: it remounts as the root layout moves between sign-in and the app.
let openingUntil = 0;
let firstMount = true;
let lastBuildCheck = 0;
let knownNewBuild: NewBuild | null = null;
let dismissedBuild: number | null = null;
let restarting = false;

function restart() {
  if (restarting) return;
  restarting = true;
  Updates.reloadAsync({
    reloadScreenOptions: { backgroundColor: C.bg, image: SPLASH, fade: true },
  }).catch(() => { restarting = false; });
}

async function findNewBuild(): Promise<NewBuild | null> {
  if (!buildCheckEnabled || Date.now() - lastBuildCheck < AWAY_FOR) return knownNewBuild;
  lastBuildCheck = Date.now();
  const current = nativeBuildNumber();
  if (!Number.isFinite(current)) return null;
  const { data, error } = await supabase.from('app_builds')
    .select('build_number, store_url').eq('platform', Platform.OS).maybeSingle();
  if (error) return knownNewBuild;
  const url = data?.store_url || (Platform.OS === 'ios' ? TESTFLIGHT_APP : null);
  knownNewBuild = data && url && data.build_number > current ? { build: data.build_number, url } : null;
  return knownNewBuild;
}

async function openStore(url: string) {
  try { await Linking.openURL(url); return; } catch { /* TestFlight isn't installed */ }
  if (url === TESTFLIGHT_APP) Linking.openURL(TESTFLIGHT_WEB).catch(() => {});
}

export function UpdatePrompt() {
  const { isUpdatePending, isDownloading } = Updates.useUpdates();
  // Whether the app is "opening" (just launched, or back after a while): only then does an update
  // restart it, never in the middle of using it.
  const [opening, setOpening] = useState(() => {
    if (otaEnabled && firstMount) openingUntil = Date.now() + OPENING_WINDOW;
    firstMount = false;
    return Date.now() < openingUntil;
  });
  // Our own check (coming back to the app) found one and is downloading it.
  const [fetching, setFetching] = useState(false);
  const [newBuild, setNewBuild] = useState<NewBuild | null>(knownNewBuild);
  const [dismissed, setDismissed] = useState(dismissedBuild);
  const awaySince = useRef<number | null>(null);

  // The opening ends after OPENING_WINDOW: whatever's still downloading waits for the next one.
  useEffect(() => {
    if (!opening) return;
    const t = setTimeout(() => { setOpening(false); setFetching(false); }, Math.max(0, openingUntil - Date.now()));
    return () => clearTimeout(t);
  }, [opening]);

  // At launch expo-updates checks and downloads by itself; once that's done, restart into it.
  useEffect(() => {
    if (opening && isUpdatePending) restart();
  }, [opening, isUpdatePending]);

  useEffect(() => {
    if (!otaEnabled) return;
    let alive = true;
    const checkBuild = () => { void findNewBuild().then((b) => { if (alive) setNewBuild(b); }); };
    checkBuild();

    const checkUpdate = async () => {
      try {
        const { isAvailable } = await Updates.checkForUpdateAsync();
        if (!isAvailable || !alive || Date.now() >= openingUntil) return;
        setFetching(true);
        await Updates.fetchUpdateAsync();
        if (Date.now() < openingUntil) restart();
      } catch { /* offline, or the server's busy: the next opening tries again */ }
      finally { if (alive && !restarting) setFetching(false); }
    };

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') { awaySince.current = Date.now(); return; }
      if (state !== 'active' || awaySince.current === null) return;
      const away = Date.now() - awaySince.current;
      awaySince.current = null;
      if (away < AWAY_FOR) return;
      checkBuild();
      // An unsaved bill isn't kept anywhere, so restarting would lose it: that waits for the next opening.
      const { items, savedSplitId } = useSplitStore.getState();
      if (items.length > 0 && !savedSplitId) return;
      openingUntil = Date.now() + OPENING_WINDOW;
      setOpening(true);
      void checkUpdate();
    });
    return () => { alive = false; sub.remove(); };
  }, []);

  const updating = otaEnabled && opening && (isDownloading || isUpdatePending || fetching);
  // A new build wins over an update only once nothing's being installed.
  const askForBuild = !updating && !!newBuild && dismissed !== newBuild.build;

  return (
    <>
      <Modal visible={updating} transparent animationType="fade" statusBarTranslucent>
        <View style={s.screen}>
          <Image source={SPLASH} style={s.splash} resizeMode="contain" fadeDuration={0} />
          <Text style={s.label}>Updating to the latest version…</Text>
        </View>
      </Modal>
      <ConfirmModal
        visible={askForBuild}
        onClose={() => { dismissedBuild = newBuild?.build ?? null; setDismissed(dismissedBuild); }}
        onConfirm={() => { if (newBuild) void openStore(newBuild.url); }}
        title="Update available"
        body={Platform.OS === 'ios' ? 'A new version of Tab Rat is out. Open TestFlight and tap Update to get it.' : 'A new version of Tab Rat is out.'}
        cancelLabel="Later"
        confirmLabel={Platform.OS === 'ios' ? 'Open TestFlight' : 'Update now'}
      />
    </>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  splash: { width: SPLASH_BOX, height: SPLASH_BOX },
  // Under the picture without moving it off the splash's centre, so the restart doesn't jump.
  label: { ...Type.body, color: C.textSub, position: 'absolute', top: '50%', marginTop: SPLASH_BOX / 2 },
});
