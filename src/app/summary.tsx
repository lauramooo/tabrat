import { useRouter } from 'expo-router';
import { PersonLinksProvider } from '@/components/PersonLinks';
import { PressBtn } from '@/components/PressBtn';
import { useEffect, useRef, useState } from 'react';
import { Dimensions, ScrollView, StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Portal, Snackbar } from 'react-native-paper';
import { ActionPill } from '@/components/ActionPill';
import { Avatar } from '@/components/Avatar';
import { Button, Card, CenteredModal, Chevron, Dropdown, DropdownRow, GiftPicker, DropdownCheck } from '@/components/design';
import { CheckCircleIcon, ReopenIcon, SendIcon } from '@/components/FigmaIcons';
import { BillShareModal, PersonBillReceipt, useBillSplits, type BillSplit } from '@/components/BillShareModal';
import { ReceiptFrame } from '@/components/design/ShareImageModal';
import { BillHeader, BillSwipe, FlowSteps } from '@/components/FlowSteps';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { chargesTotal, fmt } from '@/utils/calculator';
import { fmtDate } from '@/utils/date';
import { useMyName, sortWithMeFirst } from '@/utils/sortPeople';
import { lightHaptic, mediumHaptic, successHaptic } from '@/utils/haptics';
import type { Person } from '@/types';

import { Text } from '@/components/design/Text';

const PERSON_COLORS = AVATAR_PALETTE;

// -- Person card ---------------------------------------------------------------

function PersonCard({ split, index, color, payer, paid, isPayer, onOpenDetail, onMarkPaid, onShare }: {
  split: BillSplit;
  index: number;
  color: { bg: string; text: string };
  payer: Person | null;
  paid: boolean;
  isPayer: boolean;
  onOpenDetail: () => void;
  onMarkPaid: () => void;
  onShare: () => void;
}) {
  const swipeRef = useRef<Swipeable>(null);
  const owes = payer && payer.id !== split.person.id && split.total > 0.005;
  const base = owes
    ? `Owes ${payer!.name}`
    : isPayer
      ? 'Paid the bill'
      : split.itemShares.length > 0 && !split.giftNote
        ? `${split.itemShares.length} item${split.itemShares.length === 1 ? '' : 's'}`
        : null;
  const subtitle = [base, split.giftNote].filter(Boolean).join(' · ') || null;

  return (
    <Swipeable
      ref={swipeRef}
      overshootRight={false}
      renderRightActions={(progress) => (
        <View style={{ flexDirection: 'row' }}>
          {!isPayer && (
            paid ? (
              <ActionPill progress={progress} iconNode={(c) => <ReopenIcon color={c} size={15} />} label="Reopen" color={C.homeBg}
                onPress={() => { lightHaptic(); swipeRef.current?.close(); onMarkPaid(); }} />
            ) : (
              <ActionPill progress={progress} iconNode={(c) => <CheckCircleIcon color={c} size={15} />} label="Settle" color={C.billBg}
                onPress={() => { lightHaptic(); swipeRef.current?.close(); onMarkPaid(); }} />
            )
          )}
          <ActionPill progress={progress} iconNode={(c) => <SendIcon color={c} size={15} />} label="Share" color={C.homeBg}
            onPress={() => { swipeRef.current?.close(); onShare(); }} />
        </View>
      )}
    >
      <Card
        onPress={onOpenDetail}
        pressBorderColor={color.bg}
        style={[paid && st.rowClosed, { flex: 1 }]}
      >
        <Avatar name={split.person.name} index={index} twoLetter />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={st.titleRow}>
            <Text style={[st.rowTitle, paid && st.closedTitle, { flex: 1 }]} numberOfLines={1}>
              {split.person.name}
            </Text>
            {paid ? (
              <View style={st.paidAmountRow}>
                <CheckCircleIcon color={C.success} size={13} />
                <Text style={st.paidAmountText}>{fmt(split.total)}</Text>
              </View>
            ) : (
              <Text style={st.rowTotal}>{fmt(split.total)}</Text>
            )}
          </View>
          {!!subtitle && <Text style={st.rowDesc} numberOfLines={1}>{subtitle}</Text>}
        </View>
      </Card>
    </Swipeable>
  );
}

// -- Person detail modal (their receipt + share/settle) ------------------------

/**
 * One rat's receipt on a bill — the same torn-receipt card their statement gets in a trip or home
 * (`PayModal`'s Statement tab), drawn by the very component that the shared image uses, so what's
 * on screen and what gets sent are the same receipt.
 */
function PersonDetailModal({ split, index, payer, paid, isPayer, restaurantName, date, billTotal, onClose, onMarkPaid, onShare }: {
  split: BillSplit | null;
  index: number;
  payer: Person | null;
  paid: boolean;
  isPayer: boolean;
  restaurantName?: string;
  date?: string;
  billTotal: number;
  onClose: () => void;
  onMarkPaid: () => void;
  onShare: () => void;
}) {
  if (!split) return null;

  return (
    <CenteredModal
      visible={!!split}
      onClose={onClose}
      title={<Text style={st.modalPersonName} numberOfLines={1}>{split.person.name}</Text>}
    >
      <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8 }}>
        <View style={{ backgroundColor: C.bg }}>
          <ReceiptFrame fluid>
            <PersonBillReceipt
              split={split}
              index={index}
              restaurantName={restaurantName}
              date={date}
              payerName={payer?.name}
              billTotal={billTotal}
            />
          </ReceiptFrame>
        </View>
      </ScrollView>

      <View style={st.expandActions}>
        {/* Plain secondary, like the Share receipt button under a rat's statement in a group —
            it was tinted C.homeBg, which is the Homes blue and means nothing on a bill. */}
        <Button variant="secondary" size="small" label="Share receipt" icon={<SendIcon color={C.text} size={13} />} onPress={onShare} />
        {!isPayer && (
          paid ? (
            <Button variant="secondary" size="small" label="Reopen" icon={<ReopenIcon color={C.text} size={13} />} onPress={onMarkPaid} />
          ) : (
            <Button variant="primary" size="small" label="Mark settled" icon={<CheckCircleIcon color={C.text} size={13} />} onPress={() => { onMarkPaid(); onClose(); }} style={{ backgroundColor: C.billBg }} />
          )
        )}
      </View>
    </CenteredModal>
  );
}

// -- Screen --------------------------------------------------------------------

export default function SummaryScreen() {
  const router = useRouter();
  const { items, people, tax, tip, extraCharges, restaurantName, receiptDate, paidBy, coveredPeople, coveredBy, setGift, reset, saveSplit, activeTripId, activeHomeId, expenseCategories, homeExpenseCategories, updateRecord, setActiveTripId, savedSplitId, deleteHistory, setPaidBy, history, setPersonPaid, trips, homes } = useSplitStore();
  const payer = paidBy ? people.find((p) => p.id === paidBy) ?? null : null;
  const paymentStatuses = (savedSplitId ? history.find((r) => r.id === savedSplitId)?.paymentStatuses : undefined) ?? [];
  const isPersonPaid = (personId: string) => paymentStatuses.find((ps) => ps.personId === personId)?.paid === true;
  const savedRef = useRef(false);
  const [snackVisible, setSnackVisible] = useState(false);
  const [shareImageVisible, setShareImageVisible] = useState(false);
  const [sharePerson, setSharePerson] = useState<{ split: BillSplit; colorIdx: number } | null>(null);
  const [detailPerson, setDetailPerson] = useState<{ split: BillSplit; colorIdx: number } | null>(null);
  const payerBtnRef = useRef<View>(null);
  const [payerDropOpen, setPayerDropOpen] = useState(false);
  const [payerDropPos, setPayerDropPos] = useState<{ top: number; right: number } | null>(null);
  // A bill in a trip/home gets a category like any other expense there (it opens here, not in the
  // quick-expense form that has the category picker).
  const catBtnRef = useRef<View>(null);
  const [catDropPos, setCatDropPos] = useState<{ top: number; left: number } | null>(null);
  const savedRecord = savedSplitId ? history.find((r) => r.id === savedSplitId) : undefined;
  const category = savedRecord?.expenseCategory;
  const categories = activeHomeId ? homeExpenseCategories : expenseCategories;
  const showCategory = !!savedSplitId && !!(activeTripId || activeHomeId);
  const pickCategory = (cat: string | undefined) => {
    lightHaptic();
    if (savedSplitId) updateRecord(savedSplitId, { expenseCategory: cat });
    setCatDropPos(null);
  };

  const extraTotal = chargesTotal(extraCharges);
  const subtotal = items.reduce((s, i) => s + i.price, 0);
  const total = subtotal + tax + tip + extraTotal;
  // Until something has been put against someone's name there is no split to show: everyone would
  // read $0 with an empty receipt, and asking who was treated means nothing yet.
  const anyAssigned = items.some((i) => i.assignedTo.length > 0);

  const myName = useMyName();
  const sortedPeople = sortWithMeFirst(people, myName);
  const { rawSplits, splits } = useBillSplits();

  useEffect(() => {
    if (!savedRef.current && items.length > 0) {
      savedRef.current = true;
      saveSplit();
      successHaptic();
      setSnackVisible(true);
    }
  }, []);

  const handleDone = () => {
    mediumHaptic();
    const tid = activeTripId;
    setActiveTripId(null);
    reset();
    if (tid) {
      router.dismissAll();
      router.push({ pathname: '/trip/[id]', params: { id: tid } });
    } else {
      router.dismissAll();
    }
  };

  // A trip/home bill shows its trip's/home's links; a standalone tab's people carry their own.
  const groupLinks = (activeTripId ? trips.find((t) => t.id === activeTripId)?.personLinks
    : activeHomeId ? homes.find((h) => h.id === activeHomeId)?.personLinks : undefined) ?? {};
  const personLinks = { ...groupLinks, ...Object.fromEntries(people.flatMap((p) => (p.userId ? [[p.name, p.userId]] : []))) };

  return (
    <SafeAreaView style={st.safe} edges={['bottom']}>
      <PersonLinksProvider value={personLinks}>
      <BillHeader />
      <FlowSteps active={3} />
      <BillSwipe active={3}>
      <View style={st.totalBanner}>
        <View>
          <Text style={st.totalLabel}>BILL TOTAL</Text>
          <Text style={st.totalAmt}>{fmt(total)}</Text>
        </View>
        <PressBtn
          ref={payerBtnRef}
          style={st.payerDrop}
          onPress={() => {
            lightHaptic();
            if (payerBtnRef.current) {
              payerBtnRef.current.measureInWindow((x, y, w, h) => {
                const sw = Dimensions.get('window').width;
                setPayerDropPos({ top: y + h + 4, right: sw - x - w });
                setPayerDropOpen(true);
              });
            } else {
              setPayerDropOpen((o) => !o);
            }
          }}
          activeOpacity={0.8}
        >
          {({ pressed }: { pressed: boolean }) => (
            <>
              {!!payer && <Avatar name={payer.name} index={Math.max(sortedPeople.findIndex((x) => x.id === payer.id), 0)} size={20} />}
              <Text style={st.payerDropText}>{payer ? `Paid by ${payer.name}` : 'No payer'}</Text>
              <Chevron open={payerDropOpen} pressed={pressed} />
            </>
          )}
        </PressBtn>
      </View>

      {showCategory && (
        <View style={st.categoryRow}>
          <PressBtn
            ref={catBtnRef}
            style={st.payerDrop}
            onPress={() => {
              lightHaptic();
              catBtnRef.current?.measureInWindow((x: number, y: number, _w: number, h: number) => setCatDropPos({ top: y + h + 4, left: x }));
            }}
            activeOpacity={0.8}
          >
            {({ pressed }: { pressed: boolean }) => (
              <>
                <Text style={[st.payerDropText, !category && { color: C.textSub }]}>{category ?? 'Add category'}</Text>
                <Chevron open={!!catDropPos} pressed={pressed} />
              </>
            )}
          </PressBtn>
        </View>
      )}

      <Dropdown visible={!!catDropPos} position={catDropPos} onClose={() => setCatDropPos(null)} style={{ minWidth: 180 }}>
        <DropdownRow
          onPress={() => pickCategory(undefined)}
          divider={false}
          trailing={!category ? <DropdownCheck /> : undefined}
        >
          <Text style={[st.payerDropItemText, !category && { color: C.primary }]}>No category</Text>
        </DropdownRow>
        {categories.map((cat) => (
          <DropdownRow
            key={cat}
            onPress={() => pickCategory(cat)}
            trailing={category === cat ? <DropdownCheck /> : undefined}
          >
            <Text style={[st.payerDropItemText, category === cat && { color: C.primary }]}>{cat}</Text>
          </DropdownRow>
        ))}
      </Dropdown>

      <Dropdown visible={payerDropOpen} position={payerDropPos} onClose={() => setPayerDropOpen(false)} style={{ minWidth: 180 }}>
        <DropdownRow
          onPress={() => { lightHaptic(); setPaidBy(null); setPayerDropOpen(false); }}
          divider={false}
          trailing={!paidBy ? <DropdownCheck /> : undefined}
        >
          <Text style={[st.payerDropItemText, !paidBy && { color: C.primary }]}>No payer</Text>
        </DropdownRow>
        {sortedPeople.map((person, i) => (
          <DropdownRow
            key={person.id}
            icon={<Avatar name={person.name} index={i} size={26} />}
            onPress={() => { lightHaptic(); setPaidBy(person.id); setPayerDropOpen(false); }}
            divider
            trailing={paidBy === person.id ? <DropdownCheck /> : undefined}
          >
            <Text style={[st.payerDropItemText, paidBy === person.id && { color: C.primary }]}>{person.name}</Text>
          </DropdownRow>
        ))}
      </Dropdown>

      <ScrollView style={st.scroll} contentContainerStyle={st.content}>
        {!anyAssigned ? (
          <Text style={st.unassignedNote}>
            No items are assigned yet. Put them against a rat on the Assign tab and everyone&apos;s share shows up here.
          </Text>
        ) : (
          <>
            {splits.map((split, i) => {
              const paid = isPersonPaid(split.person.id);
              return (
                <PersonCard
                  key={split.person.id}
                  split={split}
                  index={i}
                  color={PERSON_COLORS[i % PERSON_COLORS.length]}
                  payer={payer}
                  paid={paid}
                  isPayer={split.person.id === paidBy}
                  onOpenDetail={() => setDetailPerson({ split, colorIdx: i })}
                  onMarkPaid={() => { if (savedSplitId) setPersonPaid(savedSplitId, split.person.id, !paid, !paid ? split.total : 0); }}
                  onShare={() => setSharePerson({ split, colorIdx: i })}
                />
              );
            })}

            <GiftPicker
              style={{ marginTop: 8, paddingHorizontal: 4 }}
              people={rawSplits.map((sp) => sp.person.name)}
              colorIndex={(name) => rawSplits.findIndex((sp) => sp.person.name === name)}
              covered={coveredPeople}
              coveredBy={coveredBy}
              onChange={setGift}
              defaultCoverer={payer?.name}
            />
          </>
        )}
      </ScrollView>

      <View style={[st.footer, { flexDirection: 'row', gap: 10 }]}>
        {/* Nothing to send while nobody is on anything — the receipt would be a list of zeroes. */}
        <Button variant="secondary" size="big" label="Share receipt" icon={<SendIcon color={C.text} size={18} />} onPress={() => setShareImageVisible(true)} disabled={!anyAssigned} style={{ flex: 1 }} />
        <Button variant="primary" size="big" label="Done" onPress={handleDone} style={{ flex: 1 }} />
      </View>
      </BillSwipe>

      {shareImageVisible && <BillShareModal onClose={() => setShareImageVisible(false)} />}
      {sharePerson && <BillShareModal personId={sharePerson.split.person.id} onClose={() => setSharePerson(null)} />}

      <PersonDetailModal
        split={detailPerson?.split ?? null}
        index={detailPerson?.colorIdx ?? 0}
        restaurantName={restaurantName || undefined}
        date={receiptDate ? fmtDate(receiptDate) || receiptDate : undefined}
        billTotal={total}
        payer={payer}
        paid={detailPerson ? isPersonPaid(detailPerson.split.person.id) : false}
        isPayer={detailPerson?.split.person.id === paidBy}
        onClose={() => setDetailPerson(null)}
        onMarkPaid={() => {
          if (!detailPerson || !savedSplitId) return;
          const id = detailPerson.split.person.id;
          const wasPaid = isPersonPaid(id);
          setPersonPaid(savedSplitId, id, !wasPaid, !wasPaid ? detailPerson.split.total : 0);
        }}
        onShare={() => { if (detailPerson) { setSharePerson(detailPerson); setDetailPerson(null); } }}
      />

      <Portal>
        <Snackbar
          visible={snackVisible}
          onDismiss={() => setSnackVisible(false)}
          duration={2500}
          style={st.snackbar}
          action={{ label: 'OK', onPress: () => setSnackVisible(false), textColor: C.primary }}
        >
          Split saved to history
        </Snackbar>
      </Portal>
      </PersonLinksProvider>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  totalBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.screen, paddingTop: 14, paddingBottom: 10 },
  totalLabel: { ...Type.fieldLabel, color: C.textSub },
  totalAmt: { ...Type.h2, color: C.text, lineHeight: 30 },
  categoryRow: { flexDirection: 'row', paddingHorizontal: Spacing.screen, paddingBottom: 10 },
  payerDrop: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: C.card },
  payerDropText: { ...Type.pillLabel, color: C.text },
  payerDropItemText: { ...Type.labelMedium, color: C.text },


  scroll: { flex: 1 },
  content: { paddingHorizontal: Spacing.screen, paddingVertical: 16, gap: 10, paddingBottom: 16 },
  unassignedNote: { ...Type.note, color: C.textDim, textAlign: 'center', paddingHorizontal: Spacing.screen, paddingTop: 28 },

  rowClosed: { opacity: 0.5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowTitle: { ...Type.cardTitle, color: C.text },
  closedTitle: { color: C.textDim },
  // The same muted line as a line item's modifiers (review.tsx / assign.tsx) — one size and one
  // colour for "the small grey text under a name", wherever the name is a person or a dish.
  rowDesc: { ...Type.caption, color: C.textDim, marginTop: -2 },
  rowTotal: { ...Type.cardTitle, color: C.text },
  paidAmountRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  paidAmountText: { ...Type.cardTitle, color: C.textSub, textDecorationLine: 'line-through' },

  // The item lines, tax/tip rows and total that used to be hand-drawn here are gone: a person's
  // pop-up now shows the shared receipt card instead, the same one a rat gets in a trip or home.
  expandActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 10 },

  footer: { paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingTop: 8, gap: 8 },
  snackbar: { backgroundColor: C.card, marginBottom: 8 },

  modalPersonName: { ...Type.h3, color: C.text, lineHeight: 26 },
});
