import { PersonLinksProvider } from '@/components/PersonLinks';
import { ShareCodeModal } from '@/components/ShareCodeModal';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GroupPageTop } from '@/components/GroupPageTop';
import { GroupSettleBar } from '@/components/GroupSettleBar';
import { useGroupScroll } from '@/utils/useGroupScroll';
import { requestGroupEdit } from '@/utils/pendingGroupEdit';
import { ConfirmModal, EmptyHint, EveryoneRows, MissingPayerNotice, PayModal, SyncNotice } from '@/components/design';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { personLedger, personReceipt, type PersonReceipt } from '@/utils/calculator';
import { expenseISODate, fmtDateRange } from '@/utils/date';
import { membersOf } from '@/utils/households';
import { canUndoPayment, useTripSettleUp } from '@/utils/useSettleUp';
import { sortWithMeFirst, useMyName, withOutsiders } from '@/utils/sortPeople';
import { mediumHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';
import { joinInviteMessage } from '@/utils/joinCode';
import { openTripExpense } from '@/utils/openExpense';
import { useServerRefresh } from '@/utils/useServerRefresh';
import { usePullToRefresh } from '@/utils/usePullToRefresh';
import { groupLook, groupRat, tripKind } from '@/utils/groupKinds';

export default function TripBalanceScreen() {
  const { tripId: id, openRat } = useLocalSearchParams<{ tripId: string; openRat?: string }>();
  const router = useRouter();
  const myName = useMyName();
  const { deleteTrip, addTripPayment, removeTripPayment, updateTripPayment, closeTrip } = useSplitStore();
  const groupScroll = useGroupScroll(id!);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [shareModal, setShareModal] = useState(false);
  // The person whose sheet is open.
  const [personSheet, setPersonSheet] = useState<string | null>(openRat ?? null);
  // Set when an expense is opened from the person sheet, so coming back reopens it.
  const reopenSheet = useRef<string | null>(null);

  const { trip, currency: tripCurrency, toOwn, tabs, convertedTabs, payments: myTripPayments, settlement } = useTripSettleUp(id);

  // Who owes who is only as current as the last pull — so take one on the way in.
  useServerRefresh();
  const refreshControl = usePullToRefresh({ underStatusBar: true });

  // Back from an expense opened in the person sheet — reopen it.
  useFocusEffect(useCallback(() => {
    if (!reopenSheet.current) return;
    setPersonSheet(reopenSheet.current);
    reopenSheet.current = null;
  }, []));
  const sheetPayments = useMemo(() => settlement.filter((t) => t.from === personSheet || t.to === personSheet), [settlement, personSheet]);

  // Oldest first, by the day each expense counts toward — the order a statement reads in.
  const records = useMemo(
    () => [...convertedTabs].sort((a, b) => expenseISODate(a).localeCompare(expenseISODate(b)) || a.date.localeCompare(b.date)),
    [convertedTabs],
  );

  if (!trip) {
    return (
      <SafeAreaView style={s.safe} edges={['bottom']}>
        <View style={s.emptyScreen}><Text style={s.emptyTitle}>Trip not found</Text></View>
      </SafeAreaView>
    );
  }

  const tripPeople = sortWithMeFirst(trip.people ?? [], myName);
  // Who owes who and a rat's sheet can be about someone on a linked bill who isn't in the group.
  const debtPeople = withOutsiders(tripPeople, records);
  const dates = trip.startDate ? fmtDateRange(trip.startDate, trip.endDate) : undefined;

  const receipts: Record<string, PersonReceipt> = {};
  // A household has one, under the rat it goes by.
  const members = (p: string) => membersOf(trip.households, myName, p);
  for (const p of tripPeople) if (members(p)[0] === p) receipts[p] = personReceipt(records, myTripPayments.filter((x) => x.confirmed !== false), settlement, p, members(p));

  const heading = (text: string) => <Text style={[s.sectionLabel, { marginBottom: 0 }]}>{text}</Text>;

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <PersonLinksProvider value={trip.personLinks ?? {}}>
      <Stack.Screen options={{ headerShown: false }} />

      <ScrollView {...groupScroll.scrollProps} refreshControl={refreshControl} style={s.scroll} contentContainerStyle={[s.content, groupScroll.contentStyle]} showsVerticalScrollIndicator={false}>
        <GroupPageTop
          kind="Trip"
          name={trip.name}
          dateText={dates}
          people={tripPeople} photoUri={trip.photoUri}
          myName={myName} settlement={settlement} currency={tripCurrency}
          active="balance" groupId={id!}
          onBack={() => router.back()} actions={{
            closeLabel: "Mark as settled",
            // The edit form lives on the Expenses tab underneath, which opens it on the way back.
            onEdit: () => { requestGroupEdit(trip.id); router.back(); },
            onShare: () => setShareModal(true),
            onCloseGroup: () => { closeTrip(trip.id); router.dismiss(2); },
            onDelete: () => setDeleteConfirm(true),
          }}
          onPressMine={setPersonSheet}
        />

        <SyncNotice />

        <MissingPayerNotice
          expenses={tabs.filter((t) => !t.paidByName)}
          onOpen={(e) => openTripExpense(router, e, id!)}
        />

        {/* Only when an expense really has no payer — a one-person trip has no debts either. */}
        {tabs.length > 0 && settlement.length === 0 && tabs.some((t) => !t.paidByName && !t.paidById) && (
          <Text style={s.noSettlementNote}>Set a payer on each expense to see who owes who.</Text>
        )}

        {/* ── Balances — where each rat stands; tap one for their statement and receipt ── */}
        <View style={s.section}>
          {tripPeople.length === 0 || records.length === 0 ? (
            <>
              {heading('BALANCES')}
              <View style={{ marginTop: 10 }}><EmptyHint text="Nothing here yet" /></View>
            </>
          ) : (
            <EveryoneRows
              heading={heading} kind={tripKind(trip)} rat={groupRat(tripKind(trip), trip)} photoUri={trip.photoUri}
              title={trip.name}
              subtitle={dates}
              people={tripPeople} myName={myName} currency={tripCurrency}
              receipts={receipts} settlement={settlement}
              ledgerOf={(person) => personLedger(records, myTripPayments, person, members(person))}
              about={{ kind: 'trip', id: trip.id, name: trip.name }}
              onOpenExpense={(expenseId) => { const record = tabs.find((t) => t.id === expenseId); if (record) openTripExpense(router, record, id!); }}
            />
          )}
        </View>


        <View style={{ height: 8 }} />
      </ScrollView>

      {/* Set as a bill's footer: mark settled (by line or all at once), nudge, share. */}
      <GroupSettleBar groupId={trip.id} title={trip.name} subtitle={dates} people={debtPeople} myName={myName} currency={tripCurrency}
        settlement={settlement} payments={myTripPayments}
        onPay={(debt, amount, method) => addTripPayment(id!, debt.from, debt.to, toOwn(amount), myName, method)}
        onRemovePayment={(pid) => removeTripPayment(pid)}
        receipts={{ kind: 'Trip', groupKind: tripKind(trip), rat: groupRat(tripKind(trip), trip), photoUri: trip.photoUri, people: tripPeople, byPerson: receipts, ledgerOf: (person) => personLedger(records, myTripPayments, person, members(person)) }} />

      {personSheet && (
        <PayModal
          person={personSheet}
          index={Math.max(0, debtPeople.indexOf(personSheet))}
          people={debtPeople}
          payments={sheetPayments}
          currency={tripCurrency}
          ledger={personLedger(records, myTripPayments, personSheet, members(personSheet))}
          receipt={receipts[personSheet] ?? personReceipt(records, myTripPayments, settlement, personSheet, members(personSheet))}
          title={trip.name}
          subtitle={dates}
          about={{ kind: 'trip', id: trip.id, name: trip.name }}
          onOpenExpense={(expenseId) => {
            const record = tabs.find((t) => t.id === expenseId);
            if (!record) return;
            reopenSheet.current = personSheet;
            setPersonSheet(null);
            openTripExpense(router, record, id!);
          }}
          canEditPayment={(pid) => { const p = myTripPayments.find((x) => x.id === pid); return !!p && canUndoPayment(p, myName); }}
          onEditPayment={(pid, amount) => { mediumHaptic(); updateTripPayment(pid, toOwn(amount)); }}
          onRemovePayment={(pid) => { mediumHaptic(); removeTripPayment(pid); }}
          onClose={() => setPersonSheet(null)}
          onConfirm={(t, amount, method) => { mediumHaptic(); addTripPayment(id!, t.from, t.to, toOwn(amount), myName, method); }}
          onForgive={(t) => { mediumHaptic(); addTripPayment(id!, t.from, t.to, toOwn(t.amount), myName, 'forgiven'); }}
        />
      )}


      <ShareCodeModal
        visible={shareModal}
        onClose={() => setShareModal(false)}
        title={`Share ${groupLook(tripKind(trip)).noun}`}
        code={trip.joinCode}
        message={joinInviteMessage('trip', trip.joinCode ?? '', trip.name)}
      />

      <ConfirmModal
        visible={deleteConfirm}
        onClose={() => setDeleteConfirm(false)}
        onConfirm={() => {
          mediumHaptic();
          setDeleteConfirm(false);
          deleteTrip(id!);
          // Past this page and the trip's expenses under it, back to wherever the trip was opened from.
          router.dismiss(2);
        }}
        title={`Delete ${groupLook(tripKind(trip)).noun}?`}
        body={`This will permanently remove "${trip.name}" and all its expenses.`}
        confirmLabel="Delete"
        confirmVariant="destructive"
      />

      </PersonLinksProvider>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { paddingBottom: 24 },

  section: { paddingHorizontal: Spacing.screen, paddingTop: 16 },
  sectionLabel: { ...Type.fieldLabel, color: C.textSub, marginBottom: 10 },

  noSettlementNote: { ...Type.note, color: C.textDim, textAlign: 'center', marginTop: 12, marginHorizontal: Spacing.screen },

  emptyScreen: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyTitle: { ...Type.emptyTitle, color: C.text },
});
