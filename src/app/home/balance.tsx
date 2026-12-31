import { PersonLinksProvider } from '@/components/PersonLinks';
import { ShareCodeModal } from '@/components/ShareCodeModal';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GroupPageTop } from '@/components/GroupPageTop';
import { GroupSettleBar } from '@/components/GroupSettleBar';
import { useGroupScroll } from '@/utils/useGroupScroll';
import { useHomeMonth } from '@/utils/useHomeMonth';
import { requestGroupEdit } from '@/utils/pendingGroupEdit';
import { ConfirmModal, EmptyHint, EveryoneRows, MissingPayerNotice, PayModal, SectionLabel, SyncNotice } from '@/components/design';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { personLedger, personReceipt, type PersonReceipt } from '@/utils/calculator';
import { expenseISODate } from '@/utils/date';
import { membersOf } from '@/utils/households';
import { canUndoPayment, useHomeSettleUp } from '@/utils/useSettleUp';
import { sortWithMeFirst, useMyName, withOutsiders } from '@/utils/sortPeople';
import { mediumHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';
import { joinInviteMessage } from '@/utils/joinCode';
import { openGroupExpense } from '@/utils/openExpense';
import { useServerRefresh } from '@/utils/useServerRefresh';
import { usePullToRefresh } from '@/utils/usePullToRefresh';
import { groupLook, groupRat, homeKind } from '@/utils/groupKinds';

// Who owes who carries over from month to month, so the Balance tab is every month at once.
const ALL_MONTHS = 'All months';

export default function HomeBalanceScreen() {
  const { homeId: id, openRat } = useLocalSearchParams<{ homeId: string; openRat?: string }>();
  const router = useRouter();
  const myName = useMyName();
  const { deleteHome, closeHome, reopenHome, addHomePayment, removeHomePayment, updateHomePayment } = useSplitStore();

  const [shareModal, setShareModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  // The person whose sheet is open.
  const [personSheet, setPersonSheet] = useState<string | null>(openRat ?? null);
  // Set when an expense is opened from the person sheet, so coming back reopens it.
  const reopenSheet = useRef<string | null>(null);

  const { viewYear, viewMonth } = useHomeMonth(id!);
  const groupScroll = useGroupScroll(id!);

  const { home, homeExpenses, payments: myHomePayments, settlement } = useHomeSettleUp(id, viewYear, viewMonth);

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
    () => [...homeExpenses].sort((a, b) => expenseISODate(a).localeCompare(expenseISODate(b)) || a.date.localeCompare(b.date)),
    [homeExpenses],
  );

  if (!home) {
    return (
      <SafeAreaView style={s.safe} edges={['bottom']}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: C.textSub, fontFamily: 'Poppins_400Regular' }}>Home not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const homePeople = sortWithMeFirst(home.members, myName);
  // Who owes who and a rat's sheet can be about someone on a linked bill who isn't in the group.
  const debtPeople = withOutsiders(homePeople, records);
  const currency = home.currency ?? 'USD';
  const monthLabel = ALL_MONTHS;

  const receipts: Record<string, PersonReceipt> = {};
  // A household has one, under the rat it goes by.
  const members = (p: string) => membersOf(home.households, myName, p);
  for (const p of homePeople) if (members(p)[0] === p) receipts[p] = personReceipt(records, myHomePayments.filter((x) => x.confirmed !== false), settlement, p, members(p));

  const heading = (text: string) => <SectionLabel style={{ marginBottom: 0 }}>{text}</SectionLabel>;

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <PersonLinksProvider value={home.personLinks ?? {}}>
      <Stack.Screen options={{ headerShown: false }} />

      <ScrollView {...groupScroll.scrollProps} refreshControl={refreshControl} contentContainerStyle={[s.scrollContent, groupScroll.contentStyle]} showsVerticalScrollIndicator={false}>
        <GroupPageTop
          kind="Home"
          name={home.name}
          dateText={monthLabel}
          people={homePeople} photoUri={home.photoUri}
          myName={myName} settlement={settlement} currency={currency}
          active="balance" groupId={id!}
          onBack={() => router.back()} actions={{
            closeLabel: "Mark as settled",
            closed: home.status === 'closed',
            // The edit form lives on the Expenses tab underneath, which opens it on the way back.
            onEdit: () => { requestGroupEdit(home.id); router.back(); },
            onShare: () => setShareModal(true),
            onCloseGroup: () => closeHome(home.id),
            onReopen: () => reopenHome(home.id),
            onDelete: () => setDeleteConfirm(true),
          }}
          onPressMine={setPersonSheet}
        />

        <SyncNotice />

        <MissingPayerNotice
          expenses={records.filter((e) => !e.paidByName)}
          onOpen={(e) => { useSplitStore.getState().loadSplit(e, true); router.push('/summary'); }}
        />

        {/* Only when an expense really has no payer — a one-person home has no debts either. */}
        {records.length > 0 && settlement.length === 0 && records.some((t) => !t.paidByName && !t.paidById) && (
          <Text style={s.noSettlementNote}>Set a payer on each expense to see who owes who.</Text>
        )}

        {/* ── Balances — where each rat stands; tap one for their statement and receipt ── */}
        <View style={s.section}>
          {homePeople.length === 0 || records.length === 0 ? (
            <>
              {heading('BALANCES')}
              <View style={{ marginTop: 10 }}><EmptyHint text="Nothing here yet" /></View>
            </>
          ) : (
            <EveryoneRows
              heading={heading} kind={homeKind(home)} rat={groupRat(homeKind(home), home)} photoUri={home.photoUri}
              title={home.name} subtitle={monthLabel}
              people={homePeople} myName={myName} currency={currency}
              receipts={receipts} settlement={settlement}
              ledgerOf={(person) => personLedger(records, myHomePayments, person, members(person))}
              about={{ kind: 'home', id: home.id, name: home.name }}
              onOpenExpense={(expenseId) => { const record = records.find((e) => e.id === expenseId); if (record) openGroupExpense(router, record, { homeId: home.id }); }}
            />
          )}
        </View>


        <View style={{ height: 8 }} />
      </ScrollView>

      {/* Set as a bill's footer: mark settled (by line or all at once), nudge, share. */}
      <GroupSettleBar groupId={home.id} title={home.name} subtitle={monthLabel} people={debtPeople} myName={myName} currency={currency}
        settlement={settlement} payments={myHomePayments}
        onPay={(debt, amount, method) => addHomePayment(home.id, debt.from, debt.to, amount, myName, method)}
        onRemovePayment={(pid) => removeHomePayment(pid)}
        receipts={{ kind: 'Home', groupKind: homeKind(home), rat: groupRat(homeKind(home), home), photoUri: home.photoUri, people: homePeople, byPerson: receipts, ledgerOf: (person) => personLedger(records, myHomePayments, person, members(person)) }} />

      {personSheet && (
        <PayModal
          person={personSheet}
          index={Math.max(0, debtPeople.indexOf(personSheet))}
          people={debtPeople}
          payments={sheetPayments}
          currency={currency}
          ledger={personLedger(records, myHomePayments, personSheet, members(personSheet))}
          receipt={receipts[personSheet] ?? personReceipt(records, myHomePayments, settlement, personSheet, members(personSheet))}
          title={home.name}
          about={{ kind: 'home', id: home.id, name: home.name }}
          subtitle={monthLabel}
          onOpenExpense={(expenseId) => {
            const record = records.find((e) => e.id === expenseId);
            if (!record) return;
            reopenSheet.current = personSheet;
            setPersonSheet(null);
            openGroupExpense(router, record, { homeId: home.id });
          }}
          canEditPayment={(pid) => { const p = myHomePayments.find((x) => x.id === pid); return !!p && canUndoPayment(p, myName); }}
          onEditPayment={(pid, amount) => { mediumHaptic(); updateHomePayment(pid, amount); }}
          onRemovePayment={(pid) => { mediumHaptic(); removeHomePayment(pid); }}
          onClose={() => setPersonSheet(null)}
          onConfirm={(t, amount, method) => { mediumHaptic(); addHomePayment(home.id, t.from, t.to, amount, myName, method); }}
          onForgive={(t) => { mediumHaptic(); addHomePayment(home.id, t.from, t.to, t.amount, myName, 'forgiven'); }}
        />
      )}


      <ShareCodeModal
        visible={shareModal}
        onClose={() => setShareModal(false)}
        title={`Share ${groupLook(homeKind(home)).noun}`}
        code={home.joinCode}
        message={joinInviteMessage('home', home.joinCode ?? '', home.name)}
      />

      {/* Delete confirm */}
      <ConfirmModal
        visible={deleteConfirm}
        onClose={() => setDeleteConfirm(false)}
        // Past this page and the home's expenses under it, back to wherever the home was opened from.
        onConfirm={() => { mediumHaptic(); setDeleteConfirm(false); deleteHome(home.id); router.dismiss(2); }}
        title={`Delete ${home.name}?`}
        body={`This will remove the ${groupLook(homeKind(home)).noun} and all its expenses. This cannot be undone.`}
        confirmLabel="Delete"
        confirmVariant="destructive"
      />

      </PersonLinksProvider>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scrollContent: { paddingBottom: 24 },

  section: { paddingHorizontal: Spacing.screen, paddingTop: 16 },

  noSettlementNote: { ...Type.note, color: C.textDim, textAlign: 'center', marginTop: 12, marginHorizontal: Spacing.screen },
});
