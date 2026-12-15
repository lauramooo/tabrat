import { stillOwed } from '@/utils/billPayments';
import { PressBtn } from '@/components/PressBtn';
import { useSwipeGuard } from '@/utils/useSwipeGuard';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal, Platform, Pressable, ScrollView,
  StyleSheet, View,
} from 'react-native';
import { ActionPill } from '@/components/ActionPill';
import { AvatarStrip } from '@/components/AvatarStrip';
import { BillCard } from '@/components/BillCard';
import { Avatar } from '@/components/Avatar';
import { BillTypeIcon, CalendarIcon, EmptyStateIcon, HomeTypeIcon, PinIcon, ReopenIcon, TrashIcon, TripTypeIcon } from '@/components/FigmaIcons';
import { CheckMark } from '@/components/design/CircleButtons';
import { Button, CloseButton, ConfirmModal, DateRangeCalendarModal, DateRangeField, EditableTitle, FieldLabel, IconBadge, ItemBalanceCell, ItemCard, SearchInput, SectionLabel, ModalBackdrop } from '@/components/design';
import { JoinCodeModal } from '@/components/JoinCodeModal';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C } from '@/constants/colors';
import { Badge, InputMetrics, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { fmt } from '@/utils/calculator';
import { fmtDate, fmtDateRange, fmtMonthYear, parseLocalDate } from '@/utils/date';
import { useMyName, sortWithMeFirst } from '@/utils/sortPeople';
import { useMyBalances, type ItemBalance } from '@/utils/useMyBalances';
import type { SplitRecord, Trip } from '@/types';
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
      <ModalBackdrop style={qst.backdrop} onPress={onClose}>
        <Pressable style={qst.card} onPress={() => {}}>
          <View style={qst.topRow}>
            <EditableTitle value={name} onChangeText={commitName} placeholder="Bill title" fallback="Receipt" />
            <CloseButton onPress={onClose} />
          </View>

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
                          <Text style={st.paidAmountText}>Paid the bill</Text>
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
      <ModalBackdrop style={qst.backdrop} onPress={onClose}>
        <Pressable style={qst.card} onPress={() => {}}>
          <View style={qst.topRow}>
            <EditableTitle value={name} onChangeText={commitName} placeholder="Trip name" fallback="Trip" />
            <CloseButton onPress={onClose} />
          </View>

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
                      label={tab.restaurantName || 'Bill'}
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
  { id: 'bills',  label: 'Bills' },
];


// -- Bill row ------------------------------------------------------

function BillRow({ item, balance, onDeleteRequest, onMarkPaid, onReopen, onEdit, onQuickEdit, isClosed }: {
  item: SplitRecord;
  balance?: ItemBalance;
  onDeleteRequest: () => void;
  onMarkPaid: () => void;
  onReopen?: () => void;
  onEdit: () => void;
  onQuickEdit: () => void;
  isClosed?: boolean;
}) {
  const swipeRef = useRef<Swipeable>(null);
  const { swipeProps, guard } = useSwipeGuard(swipeRef);

  return (
    <Swipeable ref={swipeRef} {...swipeProps} overshootLeft={false} overshootRight={false}
      renderRightActions={(p) => (
        <View style={{ flexDirection: 'row' }}>
          {isClosed ? (
            <ActionPill progress={p} iconNode={(c) => <ReopenIcon color={c} size={15} />} label="Reopen" color={C.pillInfo}
              onPress={() => { lightHaptic(); swipeRef.current?.close(); onReopen?.(); }} />
          ) : (
            <ActionPill progress={p} iconNode={(c) => <CheckMark selected={false} color={c} />} label="Settle" color={C.pillPaid}
              onPress={() => { lightHaptic(); swipeRef.current?.close(); onMarkPaid(); }} />
          )}
          <ActionPill progress={p} iconNode={(c) => <TrashIcon color={c} size={15} />} label="Delete" color={C.error}
            onPress={() => { lightHaptic(); swipeRef.current?.close(); onDeleteRequest(); }} />
        </View>
      )}
    >
      <BillCard bill={item} balance={balance} closed={isClosed}
        onPress={guard(onEdit)}
        onLongPress={() => { lightHaptic(); onQuickEdit(); }} />
    </Swipeable>
  );
}

// -- Group (trip or home) row --------------------------------------------------


// A trip or home as one row, in the bill row's shape: its photo (or the type's color and icon) on
// the left, dates over the name over the group's rats, and your amount over what it is (you owe, you're
// owed, or the paid total) on the right.
// Swipe to pin or mark paid.
function GroupRow({
  kind, title, dates, people, photoUri, balance, total, pinned, isClosed,
  onPress, onLongPress, onTogglePin, onDeleteRequest, onMarkPaid, onReopen,
}: {
  kind: 'trip' | 'home';
  title: string; dates: string; people: string[]; photoUri?: string | null;
  /** Open groups show where the user stands; paid ones (and even ones) show the total instead. */
  balance?: ItemBalance; total: number;
  pinned: boolean; isClosed?: boolean;
  onPress: () => void; onLongPress?: () => void; onTogglePin: () => void;
  onDeleteRequest: () => void; onMarkPaid: () => void; onReopen?: () => void;
}) {
  const swipeRef = useRef<Swipeable>(null);
  const { swipeProps, guard } = useSwipeGuard(swipeRef);
  const [bg, fg] = kind === 'trip' ? [C.tripBg, C.tripFg] : [C.homeBg, C.homeFg];
  const Icon = kind === 'trip' ? TripTypeIcon : HomeTypeIcon;

  return (
    <Swipeable ref={swipeRef} {...swipeProps} overshootLeft={false} overshootRight={false}
      renderRightActions={(p) => (
        <View style={{ flexDirection: 'row' }}>
          {!isClosed && (
            <ActionPill progress={p} iconNode={(c) => <PinIcon color={c} size={15} filled={pinned} />} label={pinned ? 'Unpin' : 'Pin'} color={C.pillInfo}
              onPress={() => { lightHaptic(); swipeRef.current?.close(); onTogglePin(); }} />
          )}
          {isClosed ? (
            <ActionPill progress={p} iconNode={(c) => <ReopenIcon color={c} size={15} />} label="Reopen" color={C.pillInfo}
              onPress={() => { lightHaptic(); swipeRef.current?.close(); onReopen?.(); }} />
          ) : (
            <ActionPill progress={p} iconNode={(c) => <CheckMark selected={false} color={c} />} label="Settle" color={C.pillPaid}
              onPress={() => { lightHaptic(); swipeRef.current?.close(); onMarkPaid(); }} />
          )}
          <ActionPill progress={p} iconNode={(c) => <TrashIcon color={c} size={15} />} label="Delete" color={C.error}
            onPress={() => { lightHaptic(); swipeRef.current?.close(); onDeleteRequest(); }} />
        </View>
      )}
    >
      <ItemCard
        closed={isClosed}
        badge={<IconBadge bg={bg} photoUri={photoUri}><Icon color={fg} size={16} /></IconBadge>}
        meta={dates}
        title={title}
        sub={<AvatarStrip names={people} size={22} align="left" ringColor={C.card} />}
        right={<ItemBalanceCell balance={balance} total={total} closed={isClosed} currency={balance?.currency} />}
        pressBorderColor={bg}
        onPress={guard(() => { selectionHaptic(); onPress(); })}
        onLongPress={onLongPress && (() => { lightHaptic(); onLongPress(); })}
      />
    </Swipeable>
  );
}

const tripDates = (t: Trip) => (t.startDate ? fmtDateRange(t.startDate, t.endDate) : '');
const dateMs = (s: string) => { const d = parseLocalDate(s); return isNaN(d.getTime()) ? 0 : d.getTime(); };

// -- Main screen ---------------------------------------------------------------

type ConfirmPayload = { id: string; kind: 'tab' | 'trip' | 'home' } | null;

// The Tabs tab: every bill and group (trip or home) in one list. Home's "see all" links arrive here
// with a filter already applied.
export default function TabsScreen() {
  const router = useRouter();
  const { filter: filterParam, t: arrival } = useLocalSearchParams<{ filter?: string; t?: string }>();
  const {
    history, deleteHistory, deleteTrip, deleteHome,
    closeTab, reopenTab, closeTrip, reopenTrip, closeHome, reopenHome,
    loadSplit, trips, homes, togglePin,
  } = useSplitStore();
  const pinned = useSplitStore((s) => s.pinned) ?? {};
  const { trips: tripBalances, homes: homeBalances, bills: billBalances } = useMyBalances();
  const [confirmDelete, setConfirmDelete] = useState<ConfirmPayload>(null);
  const [confirmPaid, setConfirmPaid] = useState<ConfirmPayload>(null);
  const [confirmReopen, setConfirmReopen] = useState<ConfirmPayload>(null);
  const [quickEdit, setQuickEdit] = useState<SplitRecord | null>(null);
  const [quickEditTrip, setQuickEditTrip] = useState<Trip | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const linkedFilter = (f?: string): Filter | null => (f === 'bills' || f === 'groups' ? f : null);
  const [activeFilter, setActiveFilter] = useState<Filter>(linkedFilter(filterParam) ?? 'all');
  const [seenArrival, setSeenArrival] = useState(arrival);
  const [joinVisible, setJoinVisible] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  // This tab stays mounted, so a "see all" link has to set the filter itself. `t` changes on every
  // link, so following the same one twice (after changing the chip by hand) still applies it.
  if (arrival !== seenArrival) {
    setSeenArrival(arrival);
    const linked = linkedFilter(filterParam);
    if (linked) setActiveFilter(linked);
  }

  useFocusEffect(useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, []));

  const handleEditTab = (item: SplitRecord) => {
    if (!item.items || !item.fullPeople) return;
    mediumHaptic(); loadSplit(item, true); router.push('/summary');
  };

  const q = searchQuery.toLowerCase().trim();
  const isSearching = q.length > 0;
  const matches = (...fields: string[]) => !q || fields.some((f) => f.toLowerCase().includes(q));
  const wantBills = activeFilter !== 'groups';
  const wantGroups = activeFilter !== 'bills';

  const billEntry = (bill: SplitRecord) => ({ kind: 'bill' as const, id: bill.id, ms: dateMs(bill.receiptDate || bill.date), bill });
  const standalone = history.filter((r) => !r.tripId && !r.homeId && matches(r.restaurantName || '', ...r.people));
  const openBills = wantBills ? standalone.filter((r) => r.status !== 'closed').map(billEntry) : [];
  const closedBills = wantBills ? standalone.filter((r) => r.status === 'closed').map(billEntry) : [];

  const monthTotal = (homeId: string) => {
    const now = new Date();
    const key = `${now.getFullYear()}-${now.getMonth()}`;
    return history
      .filter((r) => r.homeId === homeId && `${new Date(r.date).getFullYear()}-${new Date(r.date).getMonth()}` === key)
      .reduce((sum, r) => sum + r.total, 0);
  };

  // Groups: trips and homes together.
  const openGroups = !wantGroups ? [] : [
    ...tripBalances.filter(({ trip }) => matches(trip.name, ...(trip.people ?? []))).map(({ trip, ...balance }) => ({
      kind: 'group' as const, type: 'trip' as const, id: trip.id, ms: dateMs(trip.createdAt), trip, balance,
      title: trip.name, photoUri: trip.photoUri, dates: tripDates(trip), people: trip.people ?? [],
      total: history.filter((r) => r.tripId === trip.id).reduce((sum, r) => sum + r.total, 0),
    })),
    ...homeBalances.filter(({ home }) => matches(home.name, ...home.members)).map(({ home, ...balance }) => ({
      kind: 'group' as const, type: 'home' as const, id: home.id, ms: dateMs(home.createdAt), trip: undefined, balance,
      title: home.name, photoUri: undefined, dates: 'Monthly', people: home.members, total: monthTotal(home.id),
    })),
  ].sort((a, b) => b.ms - a.ms);

  const closedGroups = !wantGroups ? [] : [
    ...trips.filter((t) => t.status === 'closed' && matches(t.name, ...(t.people ?? []))).map((trip) => ({
      kind: 'group' as const, type: 'trip' as const, id: trip.id, ms: dateMs(trip.createdAt), trip,
      title: trip.name, photoUri: trip.photoUri, dates: tripDates(trip), people: trip.people ?? [],
      total: history.filter((r) => r.tripId === trip.id).reduce((sum, r) => sum + r.total, 0),
    })),
    ...homes.filter((h) => h.status === 'closed' && matches(h.name, ...h.members)).map((home) => ({
      kind: 'group' as const, type: 'home' as const, id: home.id, ms: dateMs(home.createdAt), trip: undefined,
      title: home.name, photoUri: undefined, dates: 'Monthly', people: home.members, total: monthTotal(home.id),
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

  const doPaid = () => {
    if (!confirmPaid) return;
    if (confirmPaid.kind === 'tab') closeTab(confirmPaid.id);
    else if (confirmPaid.kind === 'trip') closeTrip(confirmPaid.id);
    else closeHome(confirmPaid.id);
    setConfirmPaid(null);
  };

  const doReopen = () => {
    if (!confirmReopen) return;
    if (confirmReopen.kind === 'tab') reopenTab(confirmReopen.id);
    else if (confirmReopen.kind === 'trip') reopenTrip(confirmReopen.id);
    else reopenHome(confirmReopen.id);
    setConfirmReopen(null);
  };

  type Entry = (typeof openList)[number] | (typeof closedList)[number];

  const renderEntry = (e: Entry, isClosed: boolean) => {
    if (e.kind === 'bill') {
      return (
        <BillRow key={e.id} item={e.bill} balance={billBalances.find((b) => b.bill.id === e.id)} isClosed={isClosed}
          onDeleteRequest={() => setConfirmDelete({ id: e.id, kind: 'tab' })}
          onMarkPaid={() => setConfirmPaid({ id: e.id, kind: 'tab' })}
          onReopen={() => setConfirmReopen({ id: e.id, kind: 'tab' })}
          onEdit={() => handleEditTab(e.bill)}
          onQuickEdit={() => setQuickEdit(e.bill)} />
      );
    }
    return (
      <GroupRow key={e.id} kind={e.type} title={e.title} dates={e.dates} people={e.people} photoUri={e.photoUri}
        balance={'balance' in e ? e.balance : undefined} total={e.total}
        pinned={!!pinned[e.id]} isClosed={isClosed}
        onPress={() => router.push((e.type === 'trip' ? { pathname: '/trip/[id]', params: { id: e.id } } : { pathname: '/home/[id]', params: { id: e.id } }) as any)}
        onLongPress={e.trip ? () => setQuickEditTrip(e.trip!) : undefined}
        onTogglePin={() => togglePin(e.id)}
        onDeleteRequest={() => setConfirmDelete({ id: e.id, kind: e.type })}
        onMarkPaid={() => setConfirmPaid({ id: e.id, kind: e.type })}
        onReopen={() => setConfirmReopen({ id: e.id, kind: e.type })} />
    );
  };

  return (
    <SafeAreaView style={st.safe} edges={['top']}>
      {/* Fixed header */}
      <View style={st.header}>
        <View style={st.headerRow}>
          <Text style={st.headerTitle}>Tabs</Text>
        </View>
      </View>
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
          <Text style={st.emptyText}>Tap + to split a bill or start a group</Text>
          <Button variant="secondary" size="small" label="Join with tab code" onPress={() => { selectionHaptic(); setJoinVisible(true); }} />
        </View>
      ) : (
      <ScrollView
        ref={scrollRef}
        style={st.scroll}
        contentContainerStyle={st.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={st.section}>
          <SectionLabel style={{ marginBottom: Spacing.sm }}>OPEN</SectionLabel>
          <View style={st.rowList}>
            {activeFilter === 'bills' ? billMonths.map(({ key, label, items }) => (
              <View key={key} style={{ gap: 8 }}>
                {!!label && <Text style={st.dateGroupLabel}>{label}</Text>}
                {items.map((e) => renderEntry(e, false))}
              </View>
            )) : openList.map((e) => renderEntry(e, false))}
            {openList.length === 0 && (
              <Text style={st.noResults}>
                {isSearching ? `No results for "${searchQuery}"` : activeFilter === 'bills' ? 'No open bills' : activeFilter === 'groups' ? 'No open groups' : 'Nothing open'}
              </Text>
            )}
          </View>
        </View>

        {/* Settled section */}
        {closedList.length > 0 && (
          <View style={st.section}>
            <SectionLabel style={{ marginBottom: Spacing.sm }}>SETTLED</SectionLabel>
            <View style={st.rowList}>
              {closedList.map((e) => renderEntry(e, true))}
            </View>
          </View>
        )}

        {/* Bottom breathing room below the last list item */}
        <View style={{ height: 24 }} />
      </ScrollView>
      )}

      {/* Delete confirmation */}
      <ConfirmModal
        visible={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title={`Remove ${confirmDelete?.kind === 'home' ? 'home' : confirmDelete?.kind === 'trip' ? 'trip' : 'bill'}?`}
        body={
          confirmDelete?.kind === 'home'
            ? 'This will remove the home and all its expenses.'
            : confirmDelete?.kind === 'trip'
            ? 'This will remove the trip and all its tabs.'
            : 'This will remove the bill from your history.'
        }
        confirmLabel="Delete"
        confirmVariant="destructive"
        onConfirm={() => {
          if (!confirmDelete) return;
          if (confirmDelete.kind === 'tab') deleteHistory(confirmDelete.id);
          else if (confirmDelete.kind === 'trip') deleteTrip(confirmDelete.id);
          else deleteHome(confirmDelete.id);
          setConfirmDelete(null);
        }}
      />

      {/* Mark as Paid confirmation */}
      <ConfirmModal
        visible={!!confirmPaid}
        onClose={() => setConfirmPaid(null)}
        title="Mark as settled?"
        body={
          confirmPaid?.kind === 'home'
            ? 'This will mark the home as settled and move it to Settled.'
            : confirmPaid?.kind === 'trip'
            ? 'This will mark the trip as settled and move it to Settled.'
            : 'This will mark the bill as settled and move it to Settled. You can still view it there.'
        }
        confirmLabel="Mark settled"
        confirmIcon={<CheckMark selected={false} color={C.text} />}
        onConfirm={doPaid}
      />

      {/* Reopen confirmation */}
      <ConfirmModal
        visible={!!confirmReopen}
        onClose={() => setConfirmReopen(null)}
        title="Reopen?"
        body="This will move it back to Open so you can continue tracking."
        confirmLabel="Reopen"
        confirmIcon={<ReopenIcon size={16} color={C.text} />}
        onConfirm={doReopen}
      />

      {quickEdit && <QuickEditModal item={quickEdit} onClose={() => setQuickEdit(null)} />}
      {quickEditTrip && <TripQuickModal trip={quickEditTrip} onClose={() => setQuickEditTrip(null)} />}

      <JoinCodeModal visible={joinVisible} onClose={() => setJoinVisible(false)} />
    </SafeAreaView>
  );
}


const qst = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { flexShrink: 1, backgroundColor: C.bg, borderRadius: 20, padding: 20, width: '100%', maxWidth: 420, gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2, gap: 8 },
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
  savedText: { ...Type.labelMedium, color: C.success },
});

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg, paddingBottom: 90 },

  header: { backgroundColor: 'transparent', paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 10 },
  searchRow: { paddingHorizontal: Spacing.screen, paddingVertical: 10, backgroundColor: 'transparent' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { ...Type.display, color: '#000000' },

  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: Spacing.screen, paddingVertical: 10, backgroundColor: 'transparent' },

  scroll: { flex: 1 },
  scrollContent: { paddingTop: 16, paddingBottom: 32, flexGrow: 1 },

  section: { paddingHorizontal: Spacing.screen, paddingBottom: 16 },

  dateGroupLabel: { ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase', marginBottom: 6, marginTop: 4 },
  rowList: { gap: 8 },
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
