import { PressBtn } from '@/components/PressBtn';
import { Tabs } from 'expo-router';
import { useCallback, useRef, useState, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GroupsIcon, HomeTypeIcon, PlusIcon, ProfileIcon, RatIcon } from '@/components/FigmaIcons';
import { fabCircleStyle, PlusMenu, type Point } from '@/components/PlusMenu';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';

// What the tab bar is handed, taken from expo-router's own Tabs (v56 doesn't allow importing @react-navigation/*).
type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];
import { Text } from '@/components/design/Text';

// -- Tab bar icons — each tab maps straight to its shared FigmaIcons component,
// so changing an icon there updates the tab bar automatically. --------------

const TAB_ICONS = { home: HomeTypeIcon, groups: GroupsIcon, rats: RatIcon, account: ProfileIcon };

// Every icon's longest side, in its own artboard units (home 15x14, groups 16x14, rats 18x13,
// account 15x15). Scaling them all by the same factor keeps their line weight and visual size
// matched; sizing each to the same longest side would shrink the wide rat.
const TAB_ICON_ARTBOARD = { home: 15, groups: 16, rats: 18, account: 15 };
const TAB_ICON_SCALE = 1.5;
// A fixed box so every icon is centered the same way and the labels below stay on one line.
const TAB_ICON_BOX = { width: 30, height: 24 };

function TabIcon({ name, color }: { name: keyof typeof TAB_ICONS; color: string }) {
  const Icon = TAB_ICONS[name];
  return (
    <View style={[TAB_ICON_BOX, { alignItems: 'center', justifyContent: 'center' }]}>
      <Icon color={color} size={TAB_ICON_ARTBOARD[name] * TAB_ICON_SCALE} />
    </View>
  );
}

// -- Custom tab bar ------------------------------------------------------------

const TABS = [
  { name: 'index',  label: 'Home',    figmaIcon: 'home'    as const },
  { name: 'tabs',      label: 'Tabs',    figmaIcon: 'groups'  as const },
  { name: 'rats',   label: 'Rats',    figmaIcon: 'rats'    as const },
  { name: 'me',     label: 'Account', figmaIcon: 'account' as const },
] as const;

// Slot order: Home(0) | Tabs(1) | FAB | Rats(2) | Me(3)
const SLOTS: Array<number | null> = [0, 1, null, 2, 3];

function CustomTabBar({ state, navigation, onFabPress, fabHidden }: BottomTabBarProps & {
  /** Given the + button's centre on screen, where its menu's rolling button starts from. */
  onFabPress: (at: Point) => void;
  /** While its menu's open: the + has rolled into the menu. */
  fabHidden: boolean;
}) {
  const insets = useSafeAreaInsets();
  const fabRef = useRef<View>(null);
  return (
    <View style={s.tabBarWrap}>
      <View style={[s.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {SLOTS.map((routeIdx, slotIdx) => {
          if (routeIdx === null) {
            return (
              <View key="fab" style={s.fabSlot}>
                <View ref={fabRef} collapsable={false} style={fabHidden && s.hidden}>
                  <PressBtn style={fabCircleStyle} activeOpacity={0.85}
                    onPress={() => fabRef.current?.measureInWindow((x, y, w, h) => onFabPress({ x: x + w / 2, y: y + h / 2 }))}>
                    <PlusIcon color={C.white} size={18} />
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
                <TabIcon name={tab.figmaIcon} color={focused ? C.text : C.textDim} />
                <Text style={[s.tabLabel, focused && s.tabLabelActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{tab.label}</Text>
                {focused && <View style={s.tabIndicator} />}
              </View>
            </PressBtn>
          );
        })}
      </View>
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
        <Tabs.Screen name="tabs" />
        <Tabs.Screen name="rats" />
        <Tabs.Screen name="me" />
      </Tabs>
      {menu && <PlusMenu key={menu.session} from={menu.from} onClose={() => setMenu(null)} />}
    </>
  );
}

const s = StyleSheet.create({
  tabBarWrap: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  // Flush against the bottom edge (no floating margin/pill shape). Background stays the
  // same light card color as the rest of the UI, but a top border + upward shadow keep it
  // visually separated from the cream page background instead of blending into it.
  tabBar: {
    flexDirection: 'row',
    backgroundColor: C.card,
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingTop: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    boxShadow: '0px -4px 12px rgba(0,0,0,0.06)',
    elevation: 10,
  },
  tabBtn: { flex: 1, alignItems: 'stretch', paddingHorizontal: 4 },
  tabBtnInner: { alignItems: 'center', gap: 2, paddingVertical: 5 },
  tabIndicator: { width: 16, height: 2.5, borderRadius: 999, backgroundColor: C.text, marginTop: 2 },
  tabLabel: { ...Type.caption, color: C.textDim },
  tabLabelActive: { color: C.text },
  fabSlot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
});
