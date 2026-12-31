import { useFocusEffect, useRouter } from 'expo-router';
import { type ComponentProps, useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BorderlessButton } from 'react-native-gesture-handler';
import Animated, { LinearTransition, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CHEESE, CHEESE_RATIO } from '@/components/AppTitle';
import { BalanceCard, BalanceStack, type BalanceSide } from '@/components/BalanceCard';
import { BalanceDetailsModal, useNudgeState, type SettleUpStep } from '@/components/BalanceDetailsModal';
import { useOpenBill } from '@/components/BillPeek';
import { useOpenGroup } from '@/components/GroupPeek';
import { CoverCard, GroupCarousel } from '@/components/GroupCarousel';
import { BillListRow } from '@/components/TabRow';
import { BellIcon, ClockIcon, EmptyStateIcon } from '@/components/FigmaIcons';
import { useNickname } from '@/utils/nicknames';
import { groupRat, homeKind, tripKind } from '@/utils/groupKinds';
import { fromNames, toNames } from '@/utils/households';
import { CopiedToastHost, EmptyHint, ListRows, SeeAllHeading } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { canRemind, pullReminders } from '@/lib/reminders';
import { useSplitStore } from '@/store/useSplitStore';
import { selectionHaptic, successHaptic } from '@/utils/haptics';
import { usePinnedFirst } from '@/utils/usePinnedFirst';
import { useMyName } from '@/utils/sortPeople';
import { useMyDebts, type MyDebt } from '@/utils/useMyDebts';
import { useAutoNudgeUpkeep } from '@/lib/autoNudges';
import { useMyBalances } from '@/utils/useMyBalances';
import { usePullToRefresh } from '@/utils/usePullToRefresh';

// Bills are rows rather than a carousel; this many show before "see all".
const BILLS_SHOWN = 3;
// The cheese before the greeting, about as tall as its capitals.
const CHEESE_SIZE = 30;
// How a card slides into its new spot when pinning reorders a section.
const REORDER = LinearTransition.duration(300);

/** Who's on the other end of these debts, for a balance card: how many, counting everyone in a household, and the name when it's just one. */
function ratsOn(debts: MyDebt[], side: 'from' | 'to', nick: (name: string) => string) {
  const names = debts.flatMap((d) => (side === 'from' ? fromNames(d.debt) : toNames(d.debt)));
  const rats = new Set(names.map((n) => n.toLowerCase())).size;
  return { rats, who: rats === 1 ? nick(names[0]) : undefined };
}

// The tinted card up top: everything the user is owed (green) or owes (pink) across their open trips,
// homes and bills; both, they stack as Wallet stacks passes (`BalanceStack`). Tapping the one in front opens its debts
// (`BalanceDetailsModal`): straight on settling when there's one, else a row each, each a back chevron from its slide;
// its button nudges (View when several debts are owed to you) or settles up. Payments someone else recorded to you are on the Activity tab, not here.
type SideCard = ComponentProps<typeof BalanceStack>['cards'][number];
function BalanceCards({ owed, owe, currency }: { owed: SideCard; owe: SideCard; currency: string }) {
  const cards = [owed, owe].filter((c) => c.amount > 0.005);
  if (cards.length > 1) return <BalanceStack currency={currency} cards={cards} />;
  return cards[0] ? <BalanceCard {...cards[0]} currency={currency} /> : null;
}

// A section's label with "see all" on the right, which opens All tabs filtered to that section.
function SectionHeader({ label, onSeeMore, onAdd, addLabel }: { label: string; onSeeMore: () => void; onAdd: () => void; addLabel: string }) {
  return <SeeAllHeading label={label} onSeeAll={onSeeMore} onAdd={onAdd} addLabel={addLabel} style={s.sectionHeader} />;
}

// The cheese before the greeting. Nothing says it can be tapped: tapped, it wiggles with a buzz and the games open.
function SurpriseCheese({ onOpen }: { onOpen: () => void }) {
  const turn = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }, { scale: 1 + Math.abs(turn.value) / 60 }] }));
  const open = () => {
    successHaptic();
    turn.set(withSequence(
      withTiming(-18, { duration: 70 }), withTiming(16, { duration: 90 }), withTiming(-10, { duration: 80 }),
      withTiming(6, { duration: 70 }), withTiming(0, { duration: 60 }, (done) => { if (done) runOnJS(onOpen)(); }),
    ));
  };
  return (
    <BorderlessButton onPress={open} hitSlop={10} accessibilityLabel="Cheese">
      <Animated.Image source={CHEESE} resizeMode="contain" style={[s.cheese, style]} accessibilityIgnoresInvertColors />
    </BorderlessButton>
  );
}

// The Home tab — the app opens here: where the user stands overall, then their open trips, bills and homes.
export default function HomeTab() {
  const router = useRouter();
  const refreshControl = usePullToRefresh();
  const { togglePin, reset } = useSplitStore();
  const { open: openBill, peek: billPeek } = useOpenBill();
  // A group opens on your receipt first, as a bill does.
  const { openGroup, peek: groupPeek } = useOpenGroup();
  // Opens All tabs, already filtered to that section.
  const seeAll = (filter: 'bills' | 'groups') => { selectionHaptic(); router.push({ pathname: '/all-tabs', params: { filter } } as any); };
  const pinned = useSplitStore((st) => st.pinned) ?? {};
  const pinnedFirst = usePinnedFirst();
  const balances = useMyBalances();
  const { trips, bills, homes, total } = balances;
  const { owedToMe, iOwe } = useMyDebts(balances);
  // Ends Tab Rat's nudges about debts that are gone, and keeps the rest at what's owed now.
  useAutoNudgeUpkeep(owedToMe, iOwe);
  // The balance card's Settle up sheet: which side of the debts it shows, and the step it's on.
  const [details, setDetails] = useState<{ side: BalanceSide; step?: SettleUpStep } | null>(null);
  // A debt's receipt, from the sheet; closing the receipt brings the sheet back as it was.
  const openDebt = (d: MyDebt, step: SettleUpStep) => {
    const side = details?.side;
    const back = side ? () => setDetails({ side, step }) : undefined;
    if (d.kind !== 'bill') { openGroup(d.kind, d.itemId, back); return; }
    const found = bills.find((b) => b.bill.id === d.itemId);
    if (found) { const { bill, ...balance } = found; openBill(bill, balance, back); }
  };
  // The card's own buttons: Nudge (the sheet on who owes you, as the card itself: nudging is on a debt's green card), or Settle up straight
  // to the settle step for everything you owe. Until the next nudge can go, the button says when. Owed on several
  // debts, one Nudge can't speak for them all: the button is View, and each debt's own card says where it stands.
  const nudging = useNudgeState(owedToMe);
  // One debt opens straight on its slide to settle; several, a row each to pick from (back to them from the slide).
  const openOn = (debts: MyDebt[]): SettleUpStep => (debts.length === 1 ? { to: 'settle', keys: [debts[0].key] } : { to: 'list' });
  const nick = useNickname();
  const owedCard: SideCard = {
    side: 'owed', amount: total.owed, ...ratsOn(owedToMe, 'from', nick), onPress: () => setDetails({ side: 'owed', step: openOn(owedToMe) }),
    // Guests can always be nudged, by text.
    action: owedToMe.length > 1 ? { label: 'View', onPress: () => setDetails({ side: 'owed', step: openOn(owedToMe) }) }
      : nudging.ready.length || owedToMe.some((d) => !canRemind(d)) ? { label: 'Nudge', icon: <BellIcon color={C.text} />, onPress: () => setDetails({ side: 'owed', step: openOn(owedToMe) }) }
      : nudging.wait ? { label: nudging.wait, icon: <ClockIcon />, disabled: true, onPress: () => {} } : undefined,
  };
  const oweCard: SideCard = {
    side: 'owe', amount: total.owe, ...ratsOn(iOwe, 'to', nick), onPress: () => setDetails({ side: 'owe', step: openOn(iOwe) }),
    action: { label: 'Settle up', onPress: () => setDetails({ side: 'owe', step: openOn(iOwe) }) },
  };
  // Reminders other people sent show up on the bell without waiting for a restart.
  useFocusEffect(useCallback(() => { pullReminders(); }, []));
  const myName = useMyName();
  const hasBalance = total.owe > 0.005 || total.owed > 0.005;
  // The empty page only when nothing was ever saved: once anything was (even settled), the sections stay so
  // "see all" can reach it.
  const savedAnything = useSplitStore((st) => st.history.length + st.trips.length + st.homes.length > 0);
  const isEmpty = !savedAnything && trips.length === 0 && bills.length === 0 && homes.length === 0;
  // Homes and trips share the Groups carousel — homes first, as before, until pinning reorders them.
  const groups = pinnedFirst([
    ...homes.map(({ home, ...balance }) => ({
      id: home.id, kind: homeKind(home), rat: groupRat(homeKind(home), home), title: home.name, photoUri: home.photoUri, names: home.members, balance,
      onPress: () => openGroup('home', home.id),
    })),
    ...trips.map(({ trip, ...balance }) => ({
      id: trip.id, kind: tripKind(trip), rat: groupRat(tripKind(trip), trip), title: trip.name, photoUri: trip.photoUri, names: trip.people ?? [], balance,
      onPress: () => openGroup('trip', trip.id),
    })),
  ], (g) => g.id);

  // + Add beside each heading starts a new one.
  const groupsHeading = <SectionHeader label="GROUPS" onSeeMore={() => seeAll('groups')} addLabel="Create a group" onAdd={() => router.push('/group/new' as any)} />;

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      {/* Clear of the tab bar. */}
      <CopiedToastHost bottom={TOAST_ABOVE_TABS}>
      <View style={s.header}>
        <View style={s.headerRow}>
          <View style={s.greeting}>
            {/* The app icon's cheese — a surprise: tapped, it wiggles and opens the games. */}
            <SurpriseCheese onOpen={() => router.push('/games' as any)} />
            <Text style={s.headerTitle} numberOfLines={1}>{myName ? `Hi ${myName}` : 'Hi'}</Text>
          </View>
        </View>
      </View>

      {isEmpty ? (
        // Scrolls only so it can be pulled down: someone may have just added you to a group.
        <ScrollView refreshControl={refreshControl} contentContainerStyle={s.empty} showsVerticalScrollIndicator={false}>
          <EmptyStateIcon size={52} />
          <Text style={s.emptyTitle}>Nothing open</Text>
          <Text style={s.emptyDesc}>Split a tab, start a trip, or set up a home to see it here.</Text>
        </ScrollView>
      ) : (
        <ScrollView refreshControl={refreshControl} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          {hasBalance && <View style={s.balanceWrap}><BalanceCards currency={total.currency} owed={owedCard} owe={oweCard}/></View>}

          {groups.length === 0 ? (
            <View style={s.section}>
              {groupsHeading}
              <View style={s.list}><EmptyHint text="No open groups right now." /></View>
            </View>
          ) : (
            <GroupCarousel heading={groupsHeading} style={s.section}
              count={groups.length} frontKey={groups[0]?.id}>
              {({ width, item }) => [
                ...groups.map(({ id, onPress, ...group }, i) => item(i, (
                  <Animated.View key={id} layout={REORDER}>
                    <CoverCard
                      {...group}
                      width={width}
                      pinned={!!pinned[id]}
                      onTogglePin={() => togglePin(id)}
                      onPress={onPress}
                    />
                  </Animated.View>
                ))),
              ]}
            </GroupCarousel>
          )}

          {/* Always shown, so "see all" reaches settled tabs even when none are open. */}
          <View style={s.section}>
            <SectionHeader label="TABS" onSeeMore={() => seeAll('bills')} addLabel="Split a tab" onAdd={() => { reset(); router.push('/review'); }} />
            {/* Plain rows, as the Rats tab lays out its rats. */}
            <ListRows>
              {bills.slice(0, BILLS_SHOWN).map(({ bill, ...balance }) => (
                <BillListRow key={bill.id} bill={bill} balance={balance} onPress={() => openBill(bill, balance)} />
              ))}
            </ListRows>
            {bills.length === 0 && <View style={s.list}><EmptyHint text="No open tabs right now." /></View>}
          </View>

        </ScrollView>
      )}

      {billPeek}
      {groupPeek}
      {details && <BalanceDetailsModal owedToMe={details.side === 'owed' ? owedToMe : []} iOwe={details.side === 'owe' ? iOwe : []}
        initialStep={details.step} onClose={() => setDetails(null)} onOpen={openDebt} />}
      </CopiedToastHost>
    </SafeAreaView>
  );
}

// The toast's lift on a tab's page, above the tab bar (the page keeps 90 clear for it).
const TOAST_ABOVE_TABS = 110;

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg, paddingBottom: 90 },
  header: { paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  greeting: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexShrink: 1, marginRight: Spacing.md },
  cheese: { height: CHEESE_SIZE, width: CHEESE_SIZE * CHEESE_RATIO },
  headerTitle: { ...Type.display, color: C.text, flexShrink: 1 },

  content: { paddingTop: 12, paddingBottom: 16 },

  balanceWrap: { paddingHorizontal: Spacing.screen, marginBottom: Spacing.xxxl },

  section: { marginBottom: Spacing.xxxl + Spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, marginHorizontal: Spacing.screen },
  list: { gap: 8, paddingHorizontal: Spacing.screen },



  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: 12 },
  emptyTitle: { ...Type.emptyTitle, color: C.text },
  emptyDesc: { ...Type.bodySmall, color: C.textSub, textAlign: 'center', lineHeight: 24, minHeight: 66 },
});
