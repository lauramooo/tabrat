import { PressBtn } from '@/components/PressBtn';
import { Tabs } from 'expo-router';
import { useCallback, useRef, useState, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { BellIcon, HomeTypeIcon, PlusIcon, RatIcon } from '@/components/FigmaIcons';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { useMyPhoto } from '@/utils/sortPeople';
import { FAB_ICON_SIZE, fabCircleStyle, PlusMenu, type Point } from '@/components/PlusMenu';
import { FooterBar } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useActivity } from '@/utils/useActivity';

// What the tab bar is handed, taken from expo-router's own Tabs (v56 doesn't allow importing @react-navigation/*).
type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];
import { Text } from '@/components/design/Text';

// -- Tab bar icons — each tab maps straight to its shared FigmaIcons component,
// so changing an icon there updates the tab bar automatically. --------------

const TAB_ICONS = { home: HomeTypeIcon, rats: RatIcon, activity: BellIcon };

// Every icon's longest side, in its own artboard units (home 15x14, rats 18x13, activity 15x16). Scaling them all by the same factor keeps their line weight and visual size
// matched; sizing each to the same longest side would shrink the wide rat.
const TAB_ICON_ARTBOARD = { home: 15, rats: 18, activity: 16 };
const TAB_ICON_SCALE = 1.5;
// A fixed box so every icon is centered the same way and the labels below stay on one line.
const TAB_ICON_BOX = { width: 30, height: 24 };

// The You tab's icon is your own photo (or the plain placeholder), ringed in black while it's the tab you're on.
const YOU_SIZE = 24;

function YouIcon({ focused }: { focused: boolean }) {
  const photo = useMyPhoto();
  return (
    <View style={[TAB_ICON_BOX, { alignItems: 'center', justifyContent: 'center' }]}>
      <View style={[s.youRing, focused && s.youRingActive]}>
        <ProfileAvatar photoUri={photo} size={YOU_SIZE} />
      </View>
    </View>
  );
}

function TabIcon({ name, color }: { name: keyof typeof TAB_ICONS; color: string }) {
  const Icon = TAB_ICONS[name];
  return (
    <View style={[TAB_ICON_BOX, { alignItems: 'center', justifyContent: 'center' }]}>
      <Icon color={color} size={TAB_ICON_ARTBOARD[name] * TAB_ICON_SCALE} />
      {name === 'activity' && <ActivityBadge />}
    </View>
  );
}

// On the Activity tab's bell: how many things need you (a number), or a dot for something that merely
// involves you; neither shows nothing.
function ActivityBadge() {
  const { badge, dot } = useActivity();
  if (badge > 0) return <View style={s.count}><Text style={s.countText}>{badge > 9 ? '9+' : badge}</Text></View>;
  return dot ? <View style={s.dot} /> : null;
}

// -- Custom tab bar ------------------------------------------------------------

const TABS = [
  { name: 'index',    label: 'Home',     figmaIcon: 'home'     as const },
  { name: 'rats',     label: 'Rats',     figmaIcon: 'rats'     as const },
  { name: 'activity', label: 'Activity', figmaIcon: 'activity' as const },
  { name: 'you',      label: 'You',      figmaIcon: null },
] as const;

// Slot order: Home(0) | Rats(1) | FAB | Activity(2) | You(3)
const SLOTS: Array<number | null> = [0, 1, null, 2, 3];

function CustomTabBar({ state, navigation, onFabPress, fabHidden }: BottomTabBarProps & {
  /** Given the + button's centre on screen, where its menu's rolling button starts from. */
  onFabPress: (at: Point) => void;
  /** While its menu's open: the + has rolled into the menu. */
  fabHidden: boolean;
}) {
  const fabRef = useRef<View>(null);
  return (
    <View style={s.tabBarWrap}>
      {/* A footer like every page's, so the tabs sit exactly where a page's buttons do. */}
      <FooterBar row edge raised background={C.card}>
        {SLOTS.map((routeIdx, slotIdx) => {
          if (routeIdx === null) {
            return (
              <View key="fab" style={s.fabSlot}>
                <View ref={fabRef} collapsable={false} style={fabHidden && s.hidden}>
                  <PressBtn style={fabCircleStyle} activeOpacity={0.85}
                    onPress={() => fabRef.current?.measureInWindow((x, y, w, h) => onFabPress({ x: x + w / 2, y: y + h / 2 }))}>
                    <PlusIcon color={C.white} size={FAB_ICON_SIZE} />
                  </PressBtn>
                </View>
              </View>
            );
          }
          const route = state.routes[routeIdx];
          const tab = TABS[routeIdx];
          const focused = state.index === routeIdx;
          return (
            <PressBtn
              key={route.key}
              style={s.tabBtn}
              activeOpacity={0.8}
              noShadow
              onPress={() => {
                const e = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !e.defaultPrevented) navigation.navigate(route.name);
              }}
            >
              <View style={s.tabBtnInner}>
                {tab.figmaIcon ? <TabIcon name={tab.figmaIcon} color={focused ? C.text : C.textDim} /> : <YouIcon focused={focused} />}
                <Text style={[s.tabLabel, focused && s.tabLabelActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{tab.label}</Text>
                {focused && <View style={s.tabIndicator} />}
              </View>
            </PressBtn>
          );
        })}
      </FooterBar>
    </View>
  );
}

// -- Layout export -------------------------------------------------------------

export default function TabsLayout() {
  // The + menu, while open: where the + was, and a fresh menu each time.
  const [menu, setMenu] = useState<{ from: Point; session: number } | null>(null);
  const tabBar = useCallback(
    (props: BottomTabBarProps) => (
      <CustomTabBar {...props} fabHidden={menu != null}
        onFabPress={(from) => setMenu((m) => ({ from, session: (m?.session ?? 0) + 1 }))} />
    ),
    [menu],
  );

  return (
    <>
      <Tabs tabBar={tabBar} screenOptions={{ headerShown: false }} initialRouteName="index">
        <Tabs.Screen name="index" />
        <Tabs.Screen name="rats" />
        <Tabs.Screen name="activity" />
        <Tabs.Screen name="you" />
      </Tabs>
      {menu && <PlusMenu key={menu.session} from={menu.from} onClose={() => setMenu(null)} />}
    </>
  );
}

const s = StyleSheet.create({
  tabBarWrap: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  tabBtn: { flex: 1, alignItems: 'stretch', paddingHorizontal: 4 },
  tabBtnInner: { alignItems: 'center', gap: 2, paddingVertical: 5 },
  tabIndicator: { width: 16, height: 2.5, borderRadius: 999, backgroundColor: C.text, marginTop: 2 },
  tabLabel: { ...Type.caption, color: C.textDim },
  tabLabelActive: { color: C.text },
  fabSlot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
  youRing: { borderRadius: 999, borderWidth: 1.5, borderColor: 'transparent', padding: 1 },
  youRingActive: { borderColor: C.text },
  // The Activity badge, at the bell's top right.
  count: {
    position: 'absolute', top: -6, right: -4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: C.text, alignItems: 'center', justifyContent: 'center',
  },
  countText: { ...Type.caption, color: C.white, lineHeight: 15 },
  dot: { position: 'absolute', top: 0, right: 3, width: 12, height: 12, borderRadius: 6, backgroundColor: C.text, borderWidth: 2, borderColor: C.card },
});
