import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityFeed } from '@/components/ActivityFeed';
import { BalanceCard } from '@/components/BalanceCard';
import { Avatar } from '@/components/Avatar';
import { useOpenBill } from '@/components/BillPeek';
import { BellIcon, LinkIcon, SendIcon, WalletPaidIcon } from '@/components/FigmaIcons';
import { homeMonthTotal } from '@/components/GroupCard';
import { groupRat, homeKind, tripKind } from '@/utils/groupKinds';
import { displayHandle } from '@/components/PayPreferences';
import { BillListRow, GroupListRow } from '@/components/TabRow';
import { payShareMessage, PayWallet, SharePayPill } from '@/components/PayPass';
import { useAccountUsername } from '@/components/RatInfoCard';
import { LinkRatSheet, useDebtsWithRat, useRatColorIndex, useRatStanding } from '@/components/RatSheets';
import { NudgeSheet, SettleUpOn } from '@/components/BalanceDetailsModal';
import {
  Button, Chevron, ChevronSize, DetailsToggle, EmptyHint, ListRows, MoreActions, SectionHeading, SegmentedToggle, UsernameChip,
  useShowToast, type FanItem,
} from '@/components/design';
import { AskHowToPayButton } from '@/components/design/AskHowToPayButton';
import { ModalBackdrop } from '@/components/design/ModalBackdrop';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { COVER_HEADER_HEIGHT } from '@/constants/cover';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { askedPayAppId, askForPayApp } from '@/lib/reminders';
import { syncUserId } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import type { ActivityItem, Person } from '@/types';
import { parseLocalDate } from '@/utils/date';
import { openDebtStatement } from '@/utils/openExpense';
import { selectionHaptic } from '@/utils/haptics';
import { useNickname } from '@/utils/nicknames';
import { useAllPayMethods } from '@/utils/payMethods';
import { sameName, useMyName } from '@/utils/sortPeople';
import { errorMessage } from '@/utils/errors';
import { shareText } from '@/utils/share';
import { useInviteRats } from '@/utils/useInviteRats';
import { useMyBalances } from '@/utils/useMyBalances';
import { usePullToRefresh } from '@/utils/usePullToRefresh';

// Their photo on the cover.
const PHOTO = 80;
// How far their bubble sits below the header's middle line.
const PHOTO_DROP = Spacing.xxl;
const BACK_SIZE = ChevronSize.big;
// The ⋮ on the cover, round as a group's.
const ROUND_BUTTON = 32;

const dateMs = (s?: string) => { const d = s ? parseLocalDate(s) : new Date(NaN); return isNaN(d.getTime()) ? 0 : d.getTime(); };
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Sheet = 'remind' | 'settle';
type Section = 'tabs' | 'activity';
const SECTIONS: { key: Section; label: string }[] = [{ key: 'tabs', label: 'Tabs' }, { key: 'activity', label: 'Activity' }];

/**
 * A rat's page (app/rat/[id].tsx, opened by tapping them on the Rats tab). On top their yellow cover, running up behind
 * the status bar as a group's does: the back button and the ⋮ (Edit, Remove rat) in its corners, their photo, the name
 * you see them by (their real name under it if that's a nickname) and their @username in a `UsernameChip`, and Wallet on the right of them —
 * their payment apps stacked as Apple Wallet stacks its passes over where you stand with them (Nudge or Pay, Settle up).
 * A guest has Invite to Tab Rat beside it, and linking to their account under the cover. Then Tabs | Activity: the open
 * tabs you share as Home shows them (groups in its carousel, bills as its rows), or what's happened between you.
 */
export function RatProfile({ rat, onBack, moreItems }: { rat: Person; onBack: () => void; moreItems: FanItem[] }) {
  const index = useRatColorIndex(rat.id);
  const nick = useNickname();
  const username = useAccountUsername(rat.userId);
  const insets = useSafeAreaInsets();
  const { invite } = useInviteRats();
  const { owedToMe, iOwe } = useDebtsWithRat(rat);
  const [section, setSection] = useState<Section>('tabs');
  const [wallet, setWallet] = useState(false);
  const [linking, setLinking] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const router = useRouter();
  const shown = nick(rat.name);
  const showToast = useShowToast();
  const myName = useMyName();
  const askedToday = useSplitStore((st) => !!rat.userId && (st.activity ?? []).some((a) => a.id === askedPayAppId(rat.userId!)));
  // On Tab Rat: a notification in their app, once a day. Signed out, a text to send instead (their real name, never your nickname).
  const askPayApp = async () => {
    if (!rat.userId || !syncUserId || !myName) {
      void shareText(`Hey ${rat.name}! Add a payment app on Tab Rat (Settings → Money) so I can pay you back.`);
      return;
    }
    if (askedToday) { showToast({ message: `Already asked ${shown} today`, Icon: BellIcon }); return; }
    try {
      await askForPayApp({ userId: rat.userId, name: rat.name }, myName);
      showToast({ message: `Asked ${shown} how to pay`, Icon: BellIcon });
    } catch (e) {
      showToast({ message: errorMessage(e, 'Could not send the request'), Icon: BellIcon });
    }
  };
  const apps = useAllPayMethods(rat.userId);
  const { balance } = useRatStanding(rat);
  const net = balance.net;
  const side = net > 0.005 ? 'owed' as const : net < -0.005 ? 'owe' as const : null;
  const refreshControl = usePullToRefresh({ underStatusBar: true });

  return (
    <ScrollView refreshControl={refreshControl} contentContainerStyle={s.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {/* Their bubble in the middle of the header, level with the back button and the ⋮; under it, left-aligned,
          their @username, the name you see them by and their real name if that's a nickname; at the bottom right,
          Wallet (or, with no payment apps, a way to ask for one; for a guest, the invite). */}
      <View style={[s.cover, { paddingTop: insets.top + COVER_HEADER_HEIGHT / 2 + PHOTO / 2 + PHOTO_DROP + Spacing.md }]}>
        <View style={[s.back, { top: insets.top + (COVER_HEADER_HEIGHT - BACK_SIZE) / 2 }]}>
          <Chevron direction="left" size="big" color={C.primary} restFill={C.bg} accessibilityLabel="Back" onPress={onBack} />
        </View>
        <View style={[s.photo, { top: insets.top + (COVER_HEADER_HEIGHT - PHOTO) / 2 + PHOTO_DROP }]} pointerEvents="none">
          <Avatar name={rat.name} index={index} size={PHOTO} fontSize={30} />
        </View>
        <View style={[s.more, { top: insets.top + (COVER_HEADER_HEIGHT - ROUND_BUTTON) / 2 }]}>
          <MoreActions round items={moreItems} />
        </View>

        {/* The name you see them by, big, across the whole cover; a nickname has their whole real name after it, muted, in brackets. */}
        <View style={s.nameBlock}>
          <Text full style={s.name} numberOfLines={2}>
            {shown}{shown !== rat.name && <Text full style={s.realName}>{` (${rat.name})`}</Text>}
          </Text>
          <View style={s.who}>
            <View style={s.words}>
              {username
                ? <UsernameChip handle={username} style={s.handle} />
                : !rat.userId && <Text style={s.guest}>Guest · not on Tab Rat yet</Text>}
            </View>
            {!rat.userId ? (
              // A guest: invite them, or under it, link them to one of your rats on Tab Rat.
              <View style={[s.corner, s.cornerButtons]}>
                <Button variant="secondary" size="small" label="Invite" icon={<SendIcon color={C.text} size={14} />} style={s.corner}
                  onPress={() => { selectionHaptic(); invite(); }} />
                <Button variant="secondary" size="small" label="Link account" icon={<LinkIcon color={C.text} size={14} />} style={s.corner}
                  onPress={() => { selectionHaptic(); setLinking(true); }} />
              </View>
            ) : apps.length > 0 ? (
              <Button variant="secondary" size="small" label="Wallet" icon={<WalletPaidIcon color={C.text} byHeight size={14} />} style={s.corner}
                onPress={() => { selectionHaptic(); setWallet(true); }} />
            ) : (
              // Nothing to pay them with yet: ask them to add a payment app — a notification on their Activity page.
              <AskHowToPayButton style={s.corner} onPress={() => { void askPayApp(); }} />
            )}
          </View>
        </View>
      </View>

      {/* What's open between you, as a group page shows it under its tabs; tapping it nudges or settles. */}
      {side && (
        <View style={s.balance}>
          <BalanceCard compact side={side} amount={Math.abs(net)} currency={balance.currency} who={shown}
            onPress={() => setSheet(side === 'owed' ? 'remind' : 'settle')} />
        </View>
      )}


      <View style={s.toggle}>
        <SegmentedToggle options={SECTIONS} value={section} onChange={(k) => { selectionHaptic(); setSection(k); }} />
      </View>

      {section === 'tabs' ? <SharedTabs rat={rat} /> : <ActivityTogether rat={rat} />}

      {/* Just the wallet over the dimmed page, no card round it; a tap anywhere but a card or the pill closes it (they
          take their own taps; a swipe along the row scrolls it instead). */}
      <Modal visible={wallet} transparent animationType="fade" onRequestClose={() => setWallet(false)}>
        <ModalBackdrop dim style={s.overlay} onPress={() => setWallet(false)} lift={false}>
          <RatWallet apps={apps} name={rat.name} />
        </ModalBackdrop>
      </Modal>

      {linking && <LinkRatSheet friend={rat} onClose={() => setLinking(false)} />}
      {sheet === 'remind' && <NudgeSheet debts={owedToMe} onClose={() => setSheet(null)} onOpen={(d) => openDebtStatement(router, d, myName)} />}
      {/* Home's Settle up sheet, on what's between you two; View receipt opens the debt's statement. */}
      {sheet === 'settle' && <SettleUpOn owedToMe={owedToMe} iOwe={iOwe} onClose={() => setSheet(null)} onOpen={(d) => openDebtStatement(router, d, myName)} />}
    </ScrollView>
  );
}

/**
 * Everything you share with them, as All tabs lists it (Home's "see all"): OPEN — groups pinned on Home first, then
 * the rest newest first — as plain rows, and the settled ones folded under "Settled · 2 bills, 1 trip".
 */
function SharedTabs({ rat }: { rat: Person }) {
  const router = useRouter();
  const { open: openBill, peek: billPeek } = useOpenBill();
  const pinned = useSplitStore((st) => st.pinned) ?? {};
  const history = useSplitStore((st) => st.history);
  const [showSettled, setShowSettled] = useState(false);
  const { billsTogether, tripsTogether, homesTogether } = useRatStanding(rat);
  const { trips, homes, bills } = useMyBalances();
  const ids = new Set([...billsTogether, ...tripsTogether, ...homesTogether].map((x) => x.id));
  const tripTotal = (id: string) => history.filter((r) => r.tripId === id).reduce((sum, r) => sum + r.total, 0);
  const openTrip = (id: string) => router.push({ pathname: '/trip/[id]', params: { id } } as any);
  const openHome = (id: string) => router.push({ pathname: '/home/[id]', params: { id } } as any);

  type Entry = { id: string; ms: number; row: (closed: boolean) => React.ReactNode; kind: 'bill' | 'trip' | 'home' };
  const openGroups: Entry[] = [
    ...trips.filter(({ trip }) => ids.has(trip.id)).map(({ trip, ...balance }) => ({
      id: trip.id, ms: dateMs(trip.createdAt), kind: 'trip' as const,
      row: () => <GroupListRow key={trip.id} kind={tripKind(trip)} rat={groupRat(tripKind(trip), trip)} title={trip.name} photoUri={trip.photoUri} people={trip.people ?? []}
        balance={balance} total={tripTotal(trip.id)} onPress={() => openTrip(trip.id)} />,
    })),
    ...homes.filter(({ home }) => ids.has(home.id)).map(({ home, ...balance }) => ({
      id: home.id, ms: dateMs(home.createdAt), kind: 'home' as const,
      row: () => <GroupListRow key={home.id} kind={homeKind(home)} rat={groupRat(homeKind(home), home)} title={home.name} photoUri={home.photoUri} people={home.members}
        balance={balance} total={homeMonthTotal(history, home)} onPress={() => openHome(home.id)} />,
    })),
  ];
  const openBills: Entry[] = bills.filter(({ bill }) => ids.has(bill.id)).map(({ bill, ...balance }) => ({
    id: bill.id, ms: dateMs(bill.receiptDate || bill.date), kind: 'bill' as const,
    row: () => <BillListRow key={bill.id} bill={bill} balance={balance} onPress={() => openBill(bill, balance)} />,
  }));
  const openList = [
    ...openGroups.filter((g) => pinned[g.id]).sort((a, b) => pinned[a.id] - pinned[b.id]),
    ...[...openGroups.filter((g) => !pinned[g.id]), ...openBills].sort((a, b) => b.ms - a.ms),
  ];
  const openIds = new Set(openList.map((e) => e.id));
  const closedList: Entry[] = [
    ...tripsTogether.filter((x) => x.status === 'closed' && !openIds.has(x.id)).map((trip) => ({
      id: trip.id, ms: dateMs(trip.createdAt), kind: 'trip' as const,
      row: (closed: boolean) => <GroupListRow key={trip.id} kind={tripKind(trip)} rat={groupRat(tripKind(trip), trip)} title={trip.name} photoUri={trip.photoUri} people={trip.people ?? []}
        total={tripTotal(trip.id)} closed={closed} onPress={() => openTrip(trip.id)} />,
    })),
    ...homesTogether.filter((x) => x.status === 'closed' && !openIds.has(x.id)).map((home) => ({
      id: home.id, ms: dateMs(home.createdAt), kind: 'home' as const,
      row: (closed: boolean) => <GroupListRow key={home.id} kind={homeKind(home)} rat={groupRat(homeKind(home), home)} title={home.name} photoUri={home.photoUri} people={home.members}
        total={homeMonthTotal(history, home)} closed={closed} onPress={() => openHome(home.id)} />,
    })),
    ...billsTogether.filter((x) => x.status === 'closed' && !openIds.has(x.id)).map((bill) => ({
      id: bill.id, ms: dateMs(bill.receiptDate || bill.date), kind: 'bill' as const,
      row: (closed: boolean) => <BillListRow key={bill.id} bill={bill} closed={closed} onPress={() => openBill(bill)} />,
    })),
  ].sort((a, b) => b.ms - a.ms);
  // "2 bills, 1 trip", as All tabs counts its folded Settled row.
  const settledCount = (['bill', 'trip', 'home'] as const)
    .map((k) => [closedList.filter((e) => e.kind === k).length, k] as const)
    .filter(([n]) => n > 0).map(([n, k]) => `${n} ${k}${n === 1 ? '' : 's'}`).join(', ');

  if (openList.length === 0 && closedList.length === 0) {
    return <View style={s.pad}><EmptyHint text="No crumbs to split together right now." /></View>;
  }
  return (
    <View style={s.sections}>
      <View style={s.tabsSection}>
        <SectionHeading style={{ marginBottom: Spacing.sm }}>OPEN</SectionHeading>
        <View style={s.rowList}>
          {openList.length > 0
            ? <ListRows>{openList.map((e) => e.row(false))}</ListRows>
            : <Text style={s.noOpen}>Nothing open</Text>}
        </View>
      </View>
      {closedList.length > 0 && (
        <View style={s.tabsSection}>
          <DetailsToggle heading open={showSettled} label={`Settled · ${settledCount}`} style={s.settledToggle} onPress={() => setShowSettled((v) => !v)} />
          {showSettled && <View style={[s.rowList, s.settledList]}><ListRows>{closedList.map((e) => e.row(true))}</ListRows></View>}
        </View>
      )}
      {billPeek}
    </View>
  );
}

type PayApp = ReturnType<typeof useAllPayMethods>[number];

/**
 * Wallet: just the apps they get paid with, side by side as your own are in Settings (`PayWallet`) — their preferred
 * one in the middle. Under the card in the middle, a pill to share its handle (with their real name, never a nickname).
 */
function RatWallet({ apps, name }: { apps: PayApp[]; name: string }) {
  const handleOf = (app: PayApp['app']) => apps.find((m) => m.app === app)?.handle ?? '';
  return (
    <PayWallet cards={apps.map((m) => ({ app: m.app, name: m.name, handle: displayHandle(m.handle), preferred: m.preferred }))}
      actions={(app) => <SharePayPill message={payShareMessage(app, handleOf(app), name)} />} />
  );
}

/** The Activity tab's rows that are about this rat (theirs, or ones that name them). */
function ActivityTogether({ rat }: { rat: Person }) {
  const activity = useSplitStore((st) => st.activity);
  const named = new RegExp(`\\b${escape(rat.name.trim())}\\b`, 'i');
  const about = (a: ActivityItem) => (!!a.who && sameName(a.who, rat.name)) || named.test(a.title ?? '') || named.test(a.text);
  const items = (activity ?? []).filter((a) => !a.hidden && about(a));
  return (
    <View style={s.pad}>
      {items.length === 0
        ? <EmptyHint text="Not a squeak between you yet." />
        : <ActivityFeed flat items={items} />}
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: Spacing.xxl },
  cover: { backgroundColor: C.yellow, paddingHorizontal: Spacing.screen, paddingBottom: Spacing.lg, gap: Spacing.lg },
  back: { position: 'absolute', left: Spacing.screen },
  more: { position: 'absolute', right: Spacing.md },
  // Centred across the cover, a little under the back button and the ⋮.
  photo: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  // The name across the whole cover, the row under it as close as the @username was to it.
  nameBlock: { gap: 2 },
  // Under the name: the @username (or Guest) on the left; the button in the cover's bottom right corner.
  who: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.md },
  // A small button centres itself unless told otherwise: down to the row's bottom, level with the chip.
  corner: { alignSelf: 'flex-end' },
  // Stacked, Invite over Link account, each pushed to the right by its own `corner` (a small button centres itself).
  cornerButtons: { gap: Spacing.sm },
  words: { flex: 1, alignItems: 'flex-start', gap: 2 },
  // The same as your name on Profile's code card (my-code.tsx).
  name: { ...Type.h1, color: C.text, flexShrink: 1 },
  // After a nickname, on the name's own line in its big font: muted.
  // After a nickname: the name's own heavy font, smaller, and quiet.
  realName: { fontFamily: Type.h3.fontFamily, fontSize: 14, color: C.textTint },
  guest: { ...Type.caption, color: C.text, marginTop: Spacing.xs },
  handle: { marginTop: Spacing.xs },
  // As a group page's balance card under its tabs.
  balance: { marginHorizontal: Spacing.screen, marginTop: Spacing.lg },
  // As a group's Expenses | Balance.
  toggle: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.md },
  // The Tabs list, as All tabs lays it out: a page margin in, the rows out to the screen's edges with their own.
  sections: { paddingTop: Spacing.lg },
  tabsSection: { paddingHorizontal: Spacing.screen, paddingBottom: Spacing.lg },
  rowList: { marginHorizontal: -Spacing.screen },
  settledToggle: { marginTop: Spacing.sm },
  settledList: { marginTop: Spacing.sm },
  noOpen: { textAlign: 'center', paddingVertical: 20, ...Type.bodySmall, color: C.textDim },
  pad: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.lg },
  // The wallet on its own over the dim, centred, at the page's margins.
  overlay: { flex: 1, justifyContent: 'center', paddingHorizontal: Spacing.screen },
});
