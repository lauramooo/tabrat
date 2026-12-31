import { stillOwed } from '@/utils/billPayments';
import { PressBtn } from '@/components/PressBtn';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Modal, Platform, Pressable,
  StyleSheet, View,
} from 'react-native';
import { ActionPill } from '@/components/ActionPill';
import { homeMonthTotal, tripDates } from '@/components/GroupCard';
import { BillListRow, GroupListRow } from '@/components/TabRow';
import { useOpenBill } from '@/components/BillPeek';
import { Avatar } from '@/components/Avatar';
import { BillTypeIcon, CalendarIcon, EmptyStateIcon, ReopenIcon } from '@/components/FigmaIcons';
import { CheckMark } from '@/components/design/CircleButtons';
import { Button, CloseButton, DateRangeCalendarModal, DetailsToggle, ListRows, DateRangeField, EditableTitle, FieldLabel, IconBadge, SearchInput, SectionHeading, ModalBackdrop, ModalHeaderRow, RouteModal, SwipeToClose, PopupScrollView } from '@/components/design';
import { JoinCodeModal } from '@/components/JoinCodeModal';
import { Swipeable } from 'react-native-gesture-handler';
import { C } from '@/constants/colors';
import { Badge, InputMetrics, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import { fmt } from '@/utils/calculator';
import { fmtDate, fmtDateRange, fmtMonthYear, parseLocalDate } from '@/utils/date';
import { useMyName, sortWithMeFirst } from '@/utils/sortPeople';
import { useMyBalances } from '@/utils/useMyBalances';
import type { Home, SplitRecord, Trip } from '@/types';
import { groupRat, homeKind, HOME_WHEN, tripKind } from '@/utils/groupKinds';
import { Text } from '@/components/design/Text';


// -- Quick-edit modal ----------------------------------------------------------

function PersonPaidRow({ name, index, paid, amount, onToggle }: {
  name: string; index: number; paid: boolean; amount: number; onToggle: () => void;
}) {
  const swipeRef = useRef<Swipeable>(null);
  return (
    <Swipeable
      ref={swipeRef}
      overshootRight={false}
      renderRightActions={(p) => (
        paid ? (
          <ActionPill progress={p} iconNode={(c) => <ReopenIcon color={c} size={15} />} label="Reopen" color={C.pillInfo}
            onPress={() => { lightHaptic(); swipeRef.current?.close(); onToggle(); }} />
        ) : (
          <ActionPill progress={p} iconNode={(c) => <CheckMark selected={false} color={c} />} label="Settle" color={C.pillPaid}
            onPress={() => { lightHaptic(); swipeRef.current?.close(); onToggle(); }} />
        )
      )}
    >
      <View style={qst.personRow}>
        <Avatar name={name} index={index} size={Badge.avatarSize} />
        <Text style={[qst.personName, paid && st.closedTitle]} numberOfLines={1}>{name}</Text>
        {paid ? (
          <View style={st.paidAmountRow}>
            <CheckMark selected={false} color={C.success} />
            <Text style={st.paidAmountText}>{fmt(amount)}</Text>
          </View>
        ) : (
          <Text style={qst.personAmt}>{fmt(amount)}</Text>
        )}
      </View>
    </Swipeable>
  );
}

function QuickEditModal({ item, onClose }: { item: SplitRecord; onClose: () => void }) {
  const { updateRecord, setPersonPaid, history } = useSplitStore();

  // Always read live record so payment toggles reflect immediately
  const live = history.find((r) => r.id === item.id) ?? item;

  const [name, setName] = useState(live.restaurantName ?? '');
  const [date, setDate] = useState(live.receiptDate ? (fmtDate(live.receiptDate) || live.receiptDate) : '');
  const [savedFlash, setSavedFlash] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);


  const flash = () => {
    setSavedFlash(true);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSavedFlash(false), 1600);
  };
  useEffect(() => () => { if (savedTimer.current) clearTimeout(savedTimer.current); }, []);

  const commitName = (v: string) => { setName(v); updateRecord(item.id, { restaurantName: v }); flash(); };
  const commitDate = (v: string) => { setDate(v); updateRecord(item.id, { receiptDate: v }); flash(); };

  const myName = useMyName();
  const people = sortWithMeFirst(live.fullPeople ?? [], myName);
  const amounts = live.personAmounts ?? [];
  const statuses = live.paymentStatuses ?? [];
  const paidById = live.paidById;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <ModalBackdrop dim style={qst.backdrop} onPress={onClose}>
        <SwipeToClose style={qst.moving}>
        <Pressable style={qst.card} onPress={() => {}}>
          <ModalHeaderRow onClose={onClose} title={
            <EditableTitle value={name} onChangeText={commitName} placeholder="Tab title" fallback="Receipt" />
          } />

          {/* Date */}
          <View>
            <FieldLabel>DATE</FieldLabel>
            <DateRangeField single clearable={false} startDate={date} onChange={(d) => commitDate(d)} />
          </View>

          {/* Per-person payment — the payer themselves is shown too (as a plain "paid the bill"
              row, not a toggle) so the list always reflects everyone, not just who still owes. */}
          {people.length > 0 && (
            <View>
              <FieldLabel style={{ marginTop: 2 }}>WHO'S PAID</FieldLabel>
              <View style={{ gap: 12 }}>
                {people.map((person, i) => {
                  if (person.id === paidById) {
                    return (
                      <View key={person.id} style={qst.personRow}>
                        <Avatar name={person.name} index={i} size={Badge.avatarSize} />
                        <Text style={qst.personName} numberOfLines={1}>{person.name}</Text>
                        <View style={st.paidAmountRow}>
                          <CheckMark selected={false} color={C.success} />
                          <Text style={st.paidAmountText}>Paid the tab</Text>
                        </View>
                      </View>
                    );
                  }
                  const status = statuses.find((s) => s.personId === person.id);
                  const amount = amounts.find((a) => a.name === person.name)?.amount ?? 0;
                  // Still paid only while it covers what they owe now — an edit to the bill after they settled can leave some of it unpaid.
                  const paid = !!status?.paid && stillOwed(status, amount) < 0.005;
                  return (
                    <PersonPaidRow
                      key={person.id}
                      name={person.name}
                      index={i}
                      paid={paid}
                      amount={amount}
                      onToggle={() => { setPersonPaid(item.id, person.id, !paid, paid ? 0 : amount); flash(); }}
                    />
                  );
                })}
              </View>
            </View>
          )}

          {/* Saved flash */}
          <View style={qst.savedRow}>
            {savedFlash && (
              <>
                <CheckMark selected={false} color={C.success} />
                <Text style={qst.savedText}>Saved</Text>
              </>
            )}
          </View>

        </Pressable>
        </SwipeToClose>
      </ModalBackdrop>
    </Modal>
  );
}

function TabPaidRow({ label, paid, amount, onToggle }: {
  label: string; paid: boolean; amount: number; onToggle: () => void;
}) {
  const swipeRef = useRef<Swipeable>(null);
  return (
    <Swipeable
      ref={swipeRef}
      overshootRight={false}
      renderRightActions={(p) => (
        paid ? (
          <ActionPill progress={p} iconNode={(c) => <ReopenIcon color={c} size={15} />} label="Reopen" color={C.pillInfo}
            onPress={() => { lightHaptic(); swipeRef.current?.close(); onToggle(); }} />
        ) : (
          <ActionPill progress={p} iconNode={(c) => <CheckMark selected={false} color={c} />} label="Settle" color={C.pillPaid}
            onPress={() => { lightHaptic(); swipeRef.current?.close(); onToggle(); }} />
        )
      )}
    >
      <View style={qst.personRow}>
        <IconBadge size={Badge.avatarSize} bg={paid ? '#E8F5ED' : C.billBg}>
          <BillTypeIcon color={paid ? C.success : C.billFg} size={14} />
        </IconBadge>
        <Text style={[qst.personName, paid && st.closedTitle]} numberOfLines={1}>{label}</Text>
        {paid ? (
          <View style={st.paidAmountRow}>
            <CheckMark selected={false} color={C.success} />
            <Text style={st.paidAmountText}>{fmt(amount)}</Text>
          </View>
        ) : (
          <Text style={qst.personAmt}>{fmt(amount)}</Text>
        )}
      </View>
    </Swipeable>
  );
}

function TripQuickModal({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const { trips, history, updateTrip, closeTab, reopenTab } = useSplitStore();
  const live = trips.find((t) => t.id === trip.id) ?? trip;
  const tabs = history.filter((r) => r.tripId === trip.id);

  const [name, setName] = useState(live.name);
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = () => {
    setSavedFlash(true);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSavedFlash(false), 1600);
  };
  useEffect(() => () => { if (savedTimer.current) clearTimeout(savedTimer.current); }, []);

  const commitName = (v: string) => {
    setName(v);
    updateTrip(trip.id, v, live.emoji, live.startDate, live.endDate, live.people, live.currency, live.currencies, live.budget, live.groupBudget);
    flash();
  };
  const commitDates = (start: string, end: string) => {
    updateTrip(trip.id, name, live.emoji, start, end, live.people, live.currency, live.currencies, live.budget, live.groupBudget);
    flash();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <ModalBackdrop dim style={qst.backdrop} onPress={onClose}>
        <SwipeToClose style={qst.moving}>
        <Pressable style={qst.card} onPress={() => {}}>
          <ModalHeaderRow onClose={onClose} title={
            <EditableTitle value={name} onChangeText={commitName} placeholder="Trip name" fallback="Trip" />
          } />

          <View>
            <FieldLabel>DATES</FieldLabel>
            <PressBtn style={qst.datePillWrap} onPress={() => setDateModalOpen(true)} activeOpacity={0.8}>
              <CalendarIcon size={15} color={C.text} />
              <Text style={[qst.datePillText, !live.startDate && { color: C.textDim }]} numberOfLines={1}>
                {live.startDate ? fmtDateRange(live.startDate, live.endDate) : 'Choose date(s)'}
              </Text>
            </PressBtn>
          </View>

          {tabs.length > 0 && (
            <View>
              <FieldLabel style={{ marginTop: 2 }}>TABS</FieldLabel>
              <View style={{ gap: 12 }}>
                {tabs.map((tab) => {
                  const paid = tab.status === 'closed';
                  return (
                    <TabPaidRow
                      key={tab.id}
                      label={tab.restaurantName || 'Tab'}
                      paid={paid}
                      amount={tab.total}
                      onToggle={() => { if (paid) reopenTab(tab.id); else closeTab(tab.id); flash(); }}
                    />
                  );
                })}
              </View>
            </View>
          )}

          <View style={qst.savedRow}>
            {savedFlash && (
              <>
                <CheckMark selected={false} color={C.success} />
                <Text style={qst.savedText}>Saved</Text>
              </>
            )}
          </View>

          <DateRangeCalendarModal
            visible={dateModalOpen}
            startDate={live.startDate}
            endDate={live.endDate}
            onConfirm={(s, e) => { commitDates(s, e); setDateModalOpen(false); }}
            onClose={() => setDateModalOpen(false)}
          />
        </Pressable>
        </SwipeToClose>
      </ModalBackdrop>
    </Modal>
  );
}

function isManualExpense(r: SplitRecord): boolean {
  if (r.source === 'manual') return true;
  if (r.source === 'scan') return false;
  return !!r.tripId && !r.imageUri && (r.items?.length ?? 0) <= 1;
}

type Filter = 'all' | 'bills' | 'groups';

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all',    label: 'All' },
  { id: 'groups', label: 'Groups' },
  { id: 'bills',  label: 'Tabs' },
];


const dateMs = (s: string) => { const d = parseLocalDate(s); return isNaN(d.getTime()) ? 0 : d.getTime(); };

// -- Main screen ---------------------------------------------------------------


// All tabs: every bill and group (trip or home) in one list, settled ones too — a full-height pop-up (RouteModal)
// opened by Home's "see all" (with its filter already applied) and a rat page's (`q`, their name, as the search:
// everything you share with them, settled too).
export default function AllTabsScreen() {
  const router = useRouter();
  const { filter: filterParam, q: searchParam } = useLocalSearchParams<{ filter?: string; q?: string }>();
  const {
    history,
    trips, homes,
  } = useSplitStore();
  const pinned = useSplitStore((s) => s.pinned) ?? {};
  const { trips: tripBalances, homes: homeBalances, bills: billBalances } = useMyBalances();
  const [quickEdit, setQuickEdit] = useState<SplitRecord | null>(null);
  const [quickEditTrip, setQuickEditTrip] = useState<Trip | null>(null);
  const [searchQuery, setSearchQuery] = useState(searchParam ?? '');
  const linkedFilter = (f?: string): Filter | null => (f === 'bills' || f === 'groups' ? f : null);
  const [activeFilter, setActiveFilter] = useState<Filter>(searchParam ? 'all' : linkedFilter(filterParam) ?? 'all');
  const [joinVisible, setJoinVisible] = useState(false);
  const [showSettled, setShowSettled] = useState(false);

  const { open: openBill, peek: billPeek } = useOpenBill();

  const q = searchQuery.toLowerCase().trim();
  const isSearching = q.length > 0;
  const matches = (...fields: string[]) => !q || fields.some((f) => f.toLowerCase().includes(q));
  const wantBills = activeFilter !== 'groups';
  const wantGroups = activeFilter !== 'bills';

  const billEntry = (bill: SplitRecord) => ({ kind: 'bill' as const, id: bill.id, ms: dateMs(bill.receiptDate || bill.date), bill });
  const standalone = history.filter((r) => !r.tripId && !r.homeId && matches(r.restaurantName || '', ...r.people));
  const openBills = wantBills ? standalone.filter((r) => r.status !== 'closed').map(billEntry) : [];
  const closedBills = wantBills ? standalone.filter((r) => r.status === 'closed').map(billEntry) : [];

  const monthTotal = (home: Home) => homeMonthTotal(history, home);

  // Groups: trips and homes together.
  const openGroups = !wantGroups ? [] : [
    ...tripBalances.filter(({ trip }) => matches(trip.name, ...(trip.people ?? []))).map(({ trip, ...balance }) => ({
      kind: 'group' as const, type: 'trip' as const, groupKind: tripKind(trip), rat: groupRat(tripKind(trip), trip), id: trip.id, ms: dateMs(trip.createdAt), trip, balance,
      title: trip.name, photoUri: trip.photoUri, dates: tripDates(trip), people: trip.people ?? [],
      total: history.filter((r) => r.tripId === trip.id).reduce((sum, r) => sum + r.total, 0),
    })),
    ...homeBalances.filter(({ home }) => matches(home.name, ...home.members)).map(({ home, ...balance }) => ({
      kind: 'group' as const, type: 'home' as const, groupKind: homeKind(home), rat: groupRat(homeKind(home), home), id: home.id, ms: dateMs(home.createdAt), trip: undefined, balance,
      title: home.name, photoUri: home.photoUri, dates: HOME_WHEN, people: home.members, total: monthTotal(home),
    })),
  ].sort((a, b) => b.ms - a.ms);

  const closedGroups = !wantGroups ? [] : [
    ...trips.filter((t) => t.status === 'closed' && matches(t.name, ...(t.people ?? []))).map((trip) => ({
      kind: 'group' as const, type: 'trip' as const, groupKind: tripKind(trip), rat: groupRat(tripKind(trip), trip), id: trip.id, ms: dateMs(trip.createdAt), trip,
      title: trip.name, photoUri: trip.photoUri, dates: tripDates(trip), people: trip.people ?? [],
      total: history.filter((r) => r.tripId === trip.id).reduce((sum, r) => sum + r.total, 0),
    })),
    ...homes.filter((h) => h.status === 'closed' && matches(h.name, ...h.members)).map((home) => ({
      kind: 'group' as const, type: 'home' as const, groupKind: homeKind(home), rat: groupRat(homeKind(home), home), id: home.id, ms: dateMs(home.createdAt), trip: undefined,
      title: home.name, photoUri: home.photoUri, dates: HOME_WHEN, people: home.members, total: monthTotal(home),
    })),
  ];

  // Open: groups pinned on Home first (in the order they were pinned), then everything else newest first.
  const pinnedGroups = openGroups.filter((g) => pinned[g.id]).sort((a, b) => pinned[a.id] - pinned[b.id]);
  const openList = [
    ...pinnedGroups,
    ...[...openGroups.filter((g) => !pinned[g.id]), ...openBills].sort((a, b) => b.ms - a.ms),
  ];
  const closedList = [...closedGroups, ...closedBills].sort((a, b) => b.ms - a.ms);

  // The Bills view is a date-ordered stream, so it gets month headers.
  const billMonths = (() => {
    const map = new Map<string, typeof openBills>();
    for (const e of openBills) {
      const d = new Date(e.ms);
      const key = e.ms ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : 'unknown';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(e);
    }
    return [...map.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([key, items]) => ({ key, label: key === 'unknown' ? '' : fmtMonthYear(`${key}-01`), items: items.sort((a, b) => b.ms - a.ms) }));
  })();

  const hasAnything = history.some((r) => !r.tripId && !r.homeId) || trips.length > 0 || homes.length > 0;

  type Entry = (typeof openList)[number] | (typeof closedList)[number];

  // Plain rows, as the Rats tab lays out its rats: a tab's receipt badge or a group's photo, its name over its date
  // (or Trip / Home) and how many rats, and where you stand.
  const renderEntry = (e: Entry, isClosed: boolean) => {
    if (e.kind === 'bill') {
      const balance = billBalances.find((b) => b.bill.id === e.id);
      return (
        <BillListRow key={e.id} bill={e.bill} balance={balance} closed={isClosed}
          onPress={() => openBill(e.bill, balance)}
          onLongPress={() => setQuickEdit(e.bill)} />
      );
    }
    return (
      <GroupListRow key={e.id} kind={e.groupKind} rat={e.rat} title={e.title} photoUri={e.photoUri} people={e.people}
        balance={'balance' in e ? e.balance : undefined} total={e.total} closed={isClosed}
        onPress={() => router.push((e.type === 'trip' ? { pathname: '/trip/[id]', params: { id: e.id } } : { pathname: '/home/[id]', params: { id: e.id } }) as any)}
        onLongPress={e.trip ? () => setQuickEditTrip(e.trip!) : undefined} />
    );
  };
  // What the folded Settled row holds: "2 bills, 1 trip".
  const settledCount = (() => {
    const n = (k: string) => closedList.filter((e) => (e.kind === 'bill' ? 'bill' : e.type) === k).length;
    const word = (c: number, one: string) => `${c} ${one}${c === 1 ? '' : 's'}`;
    return [[n('bill'), 'bill'], [n('trip'), 'trip'], [n('home'), 'home']]
      .filter(([c]) => (c as number) > 0).map(([c, one]) => word(c as number, one as string)).join(', ');
  })();

  return (
    <RouteModal title="All tabs" fill>
      <View style={st.searchRow}>
        <SearchInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search"
          trailing={searchQuery.length > 0 && (
            <CloseButton size="medium" color={C.textDim} accessibilityLabel="Clear search" onPress={() => setSearchQuery('')} style={{ paddingHorizontal: 6 }} />
          )}
        />
      </View>

      {/* Filter pills — nothing to filter on an empty list */}
      {hasAnything && (
        <View style={st.filterRow}>
          {FILTERS.map((f) => (
            <Button
              key={f.id}
              variant="filter"
              size="small"
              active={activeFilter === f.id}
              label={f.label}
              onPress={() => { selectionHaptic(); setActiveFilter(f.id); }}
            />
          ))}
        </View>
      )}

      {/* Empty state is a plain flex:1-centered sibling, not nested inside the ScrollView below
          — matching Trips' structure exactly. Trying to reserve/compensate for the ScrollView's
          other siblings (filter row, trailing spacer) with matching invisible spacers turned into
          an unstable game of whack-a-mole, since flex centering redistributes any height change
          non-obviously (removing space from one side shifts the center the OPPOSITE way you'd
          expect). Isolating it outside the ScrollView entirely sidesteps that class of bug. */}
      {!hasAnything ? (
        <View style={st.empty}>
          <EmptyStateIcon size={52} />
          <Text style={st.emptyTitle}>Nothing here yet</Text>
          <Text style={st.emptyText}>Tap + to split a tab or start a group</Text>
          <Button variant="secondary" size="small" label="Join with tab code" onPress={() => { selectionHaptic(); setJoinVisible(true); }} />
        </View>
      ) : (
      <PopupScrollView
        style={st.scroll}
        contentContainerStyle={st.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={st.section}>
          <SectionHeading style={{ marginBottom: Spacing.sm }}>OPEN</SectionHeading>
          <View style={st.rowList}>
            {activeFilter === 'bills' ? billMonths.map(({ key, label, items }) => (
              <View key={key}>
                {!!label && <Text style={st.dateGroupLabel}>{label}</Text>}
                <ListRows>{items.map((e) => renderEntry(e, false))}</ListRows>
              </View>
            )) : <ListRows>{openList.map((e) => renderEntry(e, false))}</ListRows>}
            {openList.length === 0 && (
              <Text style={st.noResults}>
                {isSearching ? `No results for "${searchQuery}"` : activeFilter === 'bills' ? 'No open tabs' : activeFilter === 'groups' ? 'No open groups' : 'Nothing open'}
              </Text>
            )}
          </View>
        </View>

        {/* Settled: folded behind a "Settled ⌄" toggle, opened to list them under it. */}
        {closedList.length > 0 && (
          <View style={st.section}>
            <DetailsToggle heading open={showSettled} label={`Settled · ${settledCount}`} style={st.settledToggle} onPress={() => setShowSettled((v) => !v)} />
            {showSettled && <View style={st.settledList}><ListRows>{closedList.map((e) => renderEntry(e, true))}</ListRows></View>}
          </View>
        )}

        {/* Bottom breathing room below the last list item */}
        <View style={{ height: 24 }} />
      </PopupScrollView>
      )}

      {billPeek}

      {quickEdit && <QuickEditModal item={quickEdit} onClose={() => setQuickEdit(null)} />}
      {quickEditTrip && <TripQuickModal trip={quickEditTrip} onClose={() => setQuickEditTrip(null)} />}

      <JoinCodeModal visible={joinVisible} onClose={() => setJoinVisible(false)} />
    </RouteModal>
  );
}


const qst = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { flexShrink: 1, backgroundColor: C.bg, borderRadius: 20, padding: 20, width: '100%', maxWidth: 420, gap: 12 },
  moving: { flexShrink: 1, width: '100%', maxWidth: 420 },
  datePillWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: C.primaryDim, borderRadius: InputMetrics.radius, height: InputMetrics.height, paddingHorizontal: 12,
  },
  datePillText: { ...Type.labelMedium, color: C.text },
  personRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 9, paddingHorizontal: 12, borderRadius: 12,
    backgroundColor: C.card, borderWidth: 1, borderColor: C.border,
  },
  personName: { flex: 1, ...Type.labelMedium, color: C.text },
  personAmt: { ...Type.cardTitle, color: C.text },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 18 },
  savedText: { ...Type.labelMedium, color: C.successText },
});

const st = StyleSheet.create({
  searchRow: { paddingHorizontal: Spacing.screen, paddingVertical: 10, backgroundColor: 'transparent' },

  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: Spacing.screen, paddingVertical: 10, backgroundColor: 'transparent' },

  scroll: { flex: 1 },
  scrollContent: { paddingTop: 16, paddingBottom: 32, flexGrow: 1 },

  section: { paddingHorizontal: Spacing.screen, paddingBottom: 16 },

  dateGroupLabel: { ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase', marginBottom: 6, marginTop: 4, paddingHorizontal: Spacing.screen },
  // The rows reach the screen's edges themselves (their own page margin), out past the section's.
  rowList: { marginHorizontal: -Spacing.screen },
  settledToggle: { marginTop: Spacing.sm },
  settledList: { marginHorizontal: -Spacing.screen, marginTop: Spacing.sm },
  closedTitle: { color: C.textDim },

  paidAmountRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  paidAmountText: { ...Type.cardTitle, color: C.textSub, textDecorationLine: 'line-through' },


  noResults: { textAlign: 'center', paddingVertical: 20, ...Type.bodySmall, color: C.textDim },

  // Matches Trips'/Homes' empty state exactly — relies on scrollContent's flexGrow: 1 above so
  // it can center within the full screen height, not just the ScrollView's content height.
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: 12 },
  emptyTitle: { ...Type.emptyTitle, color: C.text },
  // minHeight reserves space for the longest of the three tabs' empty-state copy (Homes', 3
  // lines) so a shorter description here doesn't shrink the centered block and shift the icon
  // up relative to Trips'/Homes' — same fixed height on all three keeps the icon's Y identical.
  emptyText: { ...Type.bodySmall, color: C.textSub, textAlign: 'center', lineHeight: 24, minHeight: 66 },
});
