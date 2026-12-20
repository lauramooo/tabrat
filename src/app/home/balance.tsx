import { PersonLinksProvider } from '@/components/PersonLinks';
import { ShareCodeModal } from '@/components/ShareCodeModal';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HeaderMonthPicker } from '@/components/GroupHeader';
import { GroupPageTop } from '@/components/GroupPageTop';
import { GroupActionsMenu } from '@/components/GroupActionsMenu';
import { useGroupScroll } from '@/utils/useGroupScroll';
import { useHomeMonth } from '@/utils/useHomeMonth';
import { requestGroupEdit } from '@/utils/pendingGroupEdit';
import { ConfirmModal, EmptyHint, EveryoneRows, MissingPayerNotice, PayModal, SectionLabel, SyncNotice, WhoOwesWho } from '@/components/design';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { saveHomePhoto } from '@/lib/accountPhotos';
import { useSplitStore } from '@/store/useSplitStore';
import { personLedger, personReceipt, type PersonReceipt } from '@/utils/calculator';
import { expenseISODate } from '@/utils/date';
import { canUndoPayment, useHomeSettleUp } from '@/utils/useSettleUp';
import { sortWithMeFirst, useMyName, withOutsiders } from '@/utils/sortPeople';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';
import { joinInviteMessage } from '@/utils/joinCode';
import { useServerRefresh } from '@/utils/useServerRefresh';

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export default function HomeBalanceScreen() {
  const { homeId: id, openRat } = useLocalSearchParams<{ homeId: string; openRat?: string }>();
  const router = useRouter();
  const myName = useMyName();
  const { deleteHome, closeHome, reopenHome, addHomePayment, confirmHomePayment, removeHomePayment, updateHomePayment } = useSplitStore();

  const [actionsModal, setActionsModal] = useState(false);
  const [shareModal, setShareModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  // The person whose sheet is open.
  const [personSheet, setPersonSheet] = useState<string | null>(openRat ?? null);
  // Set when an expense is opened from the person sheet, so coming back reopens it.
  const reopenSheet = useRef<string | null>(null);

  const { viewYear, viewMonth, prevMonth, nextMonth, isCurrentMonth } = useHomeMonth(id!);
  const groupScroll = useGroupScroll(id!);

  const { home, monthExpenses, payments: myHomePayments, settlement } = useHomeSettleUp(id, viewYear, viewMonth);

  // Who owes who is only as current as the last pull — so take one on the way in.
  useServerRefresh();

  // Back from an expense opened in the person sheet — reopen it.
  useFocusEffect(useCallback(() => {
    if (!reopenSheet.current) return;
    setPersonSheet(reopenSheet.current);
    reopenSheet.current = null;
  }, []));
  const sheetPayments = useMemo(() => settlement.filter((t) => t.from === personSheet || t.to === personSheet), [settlement, personSheet]);

  // Oldest first, by the day each expense counts toward — the order a statement reads in.
  const records = useMemo(
    () => [...monthExpenses].sort((a, b) => expenseISODate(a).localeCompare(expenseISODate(b)) || a.date.localeCompare(b.date)),
    [monthExpenses],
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
  const monthLabel = `${MONTH_NAMES[viewMonth]} ${viewYear}`;

  const receipts: Record<string, PersonReceipt> = {};
  for (const p of homePeople) receipts[p] = personReceipt(records, myHomePayments.filter((x) => x.confirmed !== false), settlement, p);

  const heading = (text: string) => <SectionLabel style={{ marginBottom: 0 }}>{text}</SectionLabel>;

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <PersonLinksProvider value={home.personLinks ?? {}}>
      <Stack.Screen options={{ headerShown: false }} />

      <ScrollView {...groupScroll.scrollProps} contentContainerStyle={[s.scrollContent, groupScroll.contentStyle]} showsVerticalScrollIndicator={false}>
        <GroupPageTop
          kind="Home"
          name={home.name}
          subtitle={(ink) => <HeaderMonthPicker color={ink} label={monthLabel} onPrev={prevMonth} onNext={nextMonth} nextDisabled={isCurrentMonth} />}
          people={homePeople} photoUri={home.photoUri}
          myName={myName} settlement={settlement} currency={currency}
          active="balance" groupId={id!}
          onBack={() => router.back()} onMore={() => setActionsModal(true)}
          onPressMine={setPersonSheet}
          onChangePhoto={(photo) => saveHomePhoto(home.id, photo)}
        />

        <SyncNotice />

        <MissingPayerNotice
          expenses={monthExpenses.filter((e) => !e.paidByName)}
          onOpen={(e) => { useSplitStore.getState().loadSplit(e, true); router.push('/summary'); }}
        />

        {/* ── Who owes who — one card per settlement, tap to settle all or part of it ── */}
        <View style={s.section}>
          {monthExpenses.length === 0 ? (
            <>
              {heading('WHO OWES WHO')}
              <View style={{ marginTop: 10 }}><EmptyHint text="Nothing here yet" /></View>
            </>
          ) : (
            <WhoOwesWho
              heading={heading}
              title={home.name} subtitle={monthLabel}
              people={debtPeople} myName={myName} currency={currency} scopePerson=""
              settlement={settlement} payments={myHomePayments}
              onPay={(debt, amount) => { mediumHaptic(); addHomePayment(home.id, debt.from, debt.to, amount, myName); }}
              onConfirm={(pid) => { mediumHaptic(); confirmHomePayment(pid); }}
              onRemove={(pid) => { selectionHaptic(); removeHomePayment(pid); }}
            />
          )}
        </View>

        {/* Only when an expense really has no payer — a one-person home has no debts either. */}
        {monthExpenses.length > 0 && settlement.length === 0 && monthExpenses.some((t) => !t.paidByName && !t.paidById) && (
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
              heading={heading} kind="Home" photoUri={home.photoUri}
              title={home.name} subtitle={monthLabel}
              people={homePeople} myName={myName} currency={currency}
              receipts={receipts} settlement={settlement}
              ledgerOf={(person) => personLedger(records, myHomePayments, person)}
              onPressPerson={setPersonSheet}
            />
          )}
        </View>

        <View style={{ height: 8 }} />
      </ScrollView>

      {personSheet && (
        <PayModal
          person={personSheet}
          index={Math.max(0, debtPeople.indexOf(personSheet))}
          people={debtPeople}
          payments={sheetPayments}
          currency={currency}
          ledger={personLedger(records, myHomePayments, personSheet)}
          receipt={receipts[personSheet] ?? personReceipt(records, myHomePayments, settlement, personSheet)}
          title={home.name}
          about={{ kind: 'home', id: home.id, name: home.name }}
          subtitle={monthLabel}
          onOpenExpense={(expenseId) => {
            const record = monthExpenses.find((e) => e.id === expenseId);
            if (!record) return;
            reopenSheet.current = personSheet;
            setPersonSheet(null);
            useSplitStore.getState().loadSplit(record, true);
            router.push('/summary');
          }}
          canEditPayment={(pid) => { const p = myHomePayments.find((x) => x.id === pid); return !!p && canUndoPayment(p, myName); }}
          onEditPayment={(pid, amount) => { mediumHaptic(); updateHomePayment(pid, amount); }}
          onRemovePayment={(pid) => { mediumHaptic(); removeHomePayment(pid); }}
          onClose={() => setPersonSheet(null)}
          onConfirm={(t, amount) => { mediumHaptic(); addHomePayment(home.id, t.from, t.to, amount, myName); }}
        />
      )}

      {/* Actions modal */}
      <GroupActionsMenu
        visible={actionsModal}
        onDismiss={() => setActionsModal(false)}
        closeLabel="Mark as settled"
        closed={home.status === 'closed'}
        // The edit form lives on the Expenses tab underneath, which opens it on the way back.
        onEdit={() => { requestGroupEdit(home.id); router.back(); }}
        onShare={() => setShareModal(true)}
        onCloseGroup={() => closeHome(home.id)}
        onReopen={() => reopenHome(home.id)}
        onDelete={() => setDeleteConfirm(true)}
      />

      <ShareCodeModal
        visible={shareModal}
        onClose={() => setShareModal(false)}
        title="Share home"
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
        body="This will remove the home and all its expenses. This cannot be undone."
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
