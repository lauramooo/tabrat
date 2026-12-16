import { effectivePayers, isSettled, paidSoFar, stillOwed } from '@/utils/billPayments';
import { PersonLinksProvider } from '@/components/PersonLinks';
import { PressBtn } from '@/components/PressBtn';
import { RATS_HEAD, RATS_HEAD_GAP, RatBubbles } from '@/components/RatBubbles';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import { Portal, Snackbar } from 'react-native-paper';
import { BalanceChip, Button, FieldLabel, Chevron, ChevronSize, CopiedToastHost, Dropdown, DropdownRow } from '@/components/design';
import { SendIcon } from '@/components/FigmaIcons';
import { BillInviteSheet, PersonBillReceipt, ShareCardContent, useBillSplits, useRatColor } from '@/components/BillShareModal';
import { ReceiptFrame, captureView, shareImage } from '@/components/design/ShareImageModal';
import { BillHeader, BillSheet, BillSwipe, FlowSteps, ReceiptButton } from '@/components/FlowSteps';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { chargesTotal, fmt } from '@/utils/calculator';
import { fmtDate } from '@/utils/date';
import { canRemind, sendReminders } from '@/lib/reminders';
import { errorMessage } from '@/utils/errors';
import { useMyDebts } from '@/utils/useMyDebts';
import { useMyBalances } from '@/utils/useMyBalances';
import { sameName, useMyName } from '@/utils/sortPeople';
import { lightHaptic, mediumHaptic, successHaptic } from '@/utils/haptics';

import { Text } from '@/components/design/Text';



// -- Screen --------------------------------------------------------------------

export default function SummaryScreen() {
  const myName = useMyName();
  const { items, people, tax, tip, extraCharges, restaurantName, receiptDate, paidBy, saveSplit, activeTripId, activeHomeId, expenseCategories, homeExpenseCategories, updateRecord, savedSplitId, history, setPersonPaid, trips, homes } = useSplitStore();
  const total = items.reduce((s, i) => s + i.price, 0) + tax + tip + chargesTotal(extraCharges);
  const payer = paidBy ? people.find((p) => p.id === paidBy) ?? null : null;
  // Everyone who paid: `payers` when several did (or one was picked from the list), else the single paidBy.
  const payersStored = useSplitStore((s) => s.payers);
  // Always adds up to the bill as it stands now (see effectivePayers), never to what it was when someone was picked.
  const payersState = effectivePayers(payersStored, paidBy, total);
  const payerIds = payersState.map((p) => p.personId);
  const manyPayers = payerIds.length > 1;
  const paymentStatuses = (savedSplitId ? history.find((r) => r.id === savedSplitId)?.paymentStatuses : undefined) ?? [];
  const statusOf = (personId: string) => paymentStatuses.find((ps) => ps.personId === personId);
  // The rats header holds at the top once the scroll reaches it, and nothing above it does. Past that
  // point a copy of it is laid over the top of the list (the one in the list is exactly under it), so
  // nothing follows the scroll frame by frame and there's nothing to lag or jump.
  const savedRef = useRef(false);
  const [snackVisible, setSnackVisible] = useState(false);
  const [inviteVisible, setInviteVisible] = useState(false);
  // The receipt on the page, which is what Share receipt sends as an image.
  const receiptRef = useRef<View>(null);
  const [sharing, setSharing] = useState(false);
  // Whose share is on show: a rat's id, or '' for all rats.
  const [scope, setScope] = useState('');
  // The all-rats receipt: one line per rat, or each rat's items under their name.
  const [showItems, setShowItems] = useState(false);
  // A bill in a trip/home gets a category like any other expense there (it opens here, not in the
  // quick-expense form that has the category picker).
  const catBtnRef = useRef<View>(null);
  const [catDropPos, setCatDropPos] = useState<{ top: number; left: number } | null>(null);
  const savedRecord = savedSplitId ? history.find((r) => r.id === savedSplitId) : undefined;
  const category = savedRecord?.expenseCategory;
  const categories = activeHomeId ? homeExpenseCategories : expenseCategories;
  const showCategory = !!savedSplitId && !!(activeTripId || activeHomeId);
  const paidIn = (id: string) => payersState.find((p) => p.personId === id)?.amount ?? 0;
  const pickCategory = (cat: string | undefined) => {
    lightHaptic();
    Keyboard.dismiss();
    if (savedSplitId) updateRecord(savedSplitId, { expenseCategory: cat });
    setCatDropPos(null);
  };

  // Until something has been put against someone's name there is no split to show: everyone would
  // read $0 with an empty receipt, and asking who was treated means nothing yet.
  const anyAssigned = items.some((i) => i.assignedTo.length > 0);

  const { splits } = useBillSplits();
  const colorOf = useRatColor();
  const selectedIndex = colorOf(scope);
  const selected = scope ? splits.find((sp) => sp.person.id === scope) ?? null : null;
  // What each rat owes on this bill: their share less what they put in as a payer. Measured against the
  // bill as it stands now, so editing an item (or who paid) after someone settled can't leave them "settled" short.
  const debtOf = (sp: { person: { id: string }; total: number }) => Math.max(Math.round((sp.total - paidIn(sp.person.id)) * 100) / 100, 0);
  const remainingOf = (sp: { person: { id: string }; total: number }) => stillOwed(statusOf(sp.person.id), debtOf(sp));
  const isPersonPaid = (sp: { person: { id: string }; total: number }) => debtOf(sp) > 0.005 && isSettled(statusOf(sp.person.id), debtOf(sp));
  const selectedPaid = selected ? isPersonPaid(selected) : false;
  const shareReceipt = async () => {
    if (!receiptRef.current || sharing) return;
    mediumHaptic();
    setSharing(true);
    try {
      const uri = await captureView(receiptRef.current);
      await shareImage(uri, selected ? `${selected.person.name}-receipt.png` : 'bill-summary.png', '');
    } catch (e) {
      console.log('[summary] receipt capture failed:', e);
    } finally { setSharing(false); }
  };
  // The balance card's Settle: a rat who owes is marked settled; the payer's card settles everyone still owing them.
  // Hands back what puts each one back as it was, for the Undo chip.
  const owing = splits.filter((sp) => remainingOf(sp) > 0.005);
  const settleFromCard = () => {
    mediumHaptic();
    const who = selected && remainingOf(selected) > 0.005 ? [selected] : selected && payerIds.includes(selected.person.id) ? owingOthers : [];
    const before = who.map((sp) => ({ id: sp.person.id, paid: statusOf(sp.person.id)?.amountPaid ?? 0 }));
    who.forEach((sp) => setPersonPaid(savedSplitId!, sp.person.id, true, debtOf(sp)));
    return () => before.forEach((b) => setPersonPaid(savedSplitId!, b.id, false, b.paid));
  };
  // The settled card's Reopen: the rat (or, on the payer's card, everyone who'd settled) goes back to owing.
  const reopenFromCard = () => {
    lightHaptic();
    const who = selected && payerIds.includes(selected.person.id)
      ? splits.filter((sp) => sp.person.id !== selected.person.id && isPersonPaid(sp))
      : splits.filter((sp) => sp.person.id === selected?.person.id);
    who.forEach((sp) => setPersonPaid(savedSplitId!, sp.person.id, false, 0));
  };
  // Nudge: the reminder to a rat who owes the user on this bill; a guest has nowhere to send one.
  const { owedToMe } = useMyDebts(useMyBalances());
  const nudgeDebt = selected && savedSplitId
    ? owedToMe.find((d) => d.itemId === savedSplitId && sameName(d.debt.from, selected.person.name)) : undefined;
  const nudge = async () => {
    if (!nudgeDebt) return;
    if (!canRemind(nudgeDebt)) return `${nudgeDebt.debt.from} isn't on Tab Rat yet`;
    mediumHaptic();
    try { await sendReminders([nudgeDebt], myName); return `Sent reminder to ${nudgeDebt.debt.from}`; }
    catch (e) { return errorMessage(e, 'Could not send the reminder'); }
  };
  // Those who still owe, for the bubbles on a payer's card, in the colours they have everywhere else.
  const owingOthers = owing.filter((sp) => sp.person.id !== selected?.person.id);
  const ratBubbles = { names: owingOthers.map((sp) => sp.person.name), colorOrder: people.map((p) => p.name) };
  const settledAmount = splits.reduce((sum, sp) => (sp.person.id !== selected?.person.id && isPersonPaid(sp) ? sum + paidSoFar(statusOf(sp.person.id), debtOf(sp)) : sum), 0);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? '';
  // What the tag under the amount says: for all rats who paid (and what's owed them), for one rat
  // where they stand.
  const owedToPayer = owing.reduce((sum, sp) => sum + remainingOf(sp), 0);
  const owedToSelected = owingOthers.reduce((sum, sp) => sum + remainingOf(sp), 0);
  const tagText = (() => {
    if (!selected) {
      if (!payerIds.length) return 'No one down as paying';
      const names = payerIds.map(nameOf).join(' & ');
      return `${names} paid`;
    }
    if (!payerIds.length) return `${selected.person.name} has ${fmt(selected.total)} to pay`;
    const own = remainingOf(selected);
    if (own > 0.005) return `${selected.person.name} owes ${fmt(own)}${payerIds.length === 1 && !payerIds.includes(selected.person.id) ? ` to ${payer?.name}` : ''}`;
    if (selectedPaid) return 'Settled';
    if (payerIds.includes(selected.person.id) && paidIn(selected.person.id) - selected.total > 0.005) return owedToSelected > 0.005 ? `${selected.person.name} is owed ${fmt(owedToSelected)}` : 'Settled';
    return `${selected.person.name} paid their share`;
  })();

  useEffect(() => {
    if (!savedRef.current && items.length > 0) {
      savedRef.current = true;
      saveSplit();
      successHaptic();
      setSnackVisible(true);
    }
  }, []);

  // A trip/home bill shows its trip's/home's links; a standalone tab's people carry their own.
  const groupLinks = (activeTripId ? trips.find((t) => t.id === activeTripId)?.personLinks
    : activeHomeId ? homes.find((h) => h.id === activeHomeId)?.personLinks : undefined) ?? {};
  const personLinks = { ...groupLinks, ...Object.fromEntries(people.flatMap((p) => (p.userId ? [[p.name, p.userId]] : []))) };

  const ratsBar = (
    <>
      <FieldLabel>BALANCES</FieldLabel>

            {/* The rats side by side, all of them first; the one picked is the one shown below. */}
            <RatBubbles names={splits.map((sp) => ({ id: sp.person.id, name: sp.person.name, index: colorOf(sp.person.id) }))} scope={scope} onPick={setScope} myName={myName} />
    </>
  );

  return (
    <BillSheet>
      <PersonLinksProvider value={personLinks}>
      <CopiedToastHost>
      <BillHeader />
      <FlowSteps active={3} />
      <BillSwipe active={3}>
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
          selected={!category}
        >
          <Text style={[st.payerDropItemText, !category && { color: C.primary }]}>No category</Text>
        </DropdownRow>
        {categories.map((cat) => (
          <DropdownRow
            key={cat}
            onPress={() => pickCategory(cat)}
            selected={category === cat}
          >
            <Text style={[st.payerDropItemText, category === cat && { color: C.primary }]}>{cat}</Text>
          </DropdownRow>
        ))}
      </Dropdown>

      <View style={st.scroll}>
      {/* Pinned above the scroll: the rats stay exactly where they are, a set distance under the steps, however the page scrolls or bounces. */}
      {anyAssigned && <View style={st.ratsHead}>{ratsBar}</View>}
      <ScrollView style={st.scroll} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
        {!anyAssigned && (
          <Text style={st.unassignedNote}>
            No items are assigned yet. Put them against a rat on the Assign tab and everyone&apos;s share shows up here.
          </Text>
        )}
        {anyAssigned && (
          <>
            {selected ? (
              <>
                <View ref={receiptRef} collapsable={false} style={st.receipt}><ReceiptFrame fluid>
                  <PersonBillReceipt
                    split={selected}
                    index={selectedIndex}
                    restaurantName={restaurantName || undefined}
                    date={receiptDate ? fmtDate(receiptDate) || receiptDate : undefined}
                    payers={payerIds.filter((id) => nameOf(id)).map((id) => ({ name: nameOf(id), amount: paidIn(id) }))}
                    billTotal={total}
                    owedFromRats={owingOthers.length}
                    paidOn={(selected && payerIds.includes(selected.person.id)
                      ? paymentStatuses.filter((ps) => ps.paid && ps.paidAt).map((ps) => ps.paidAt!).sort().pop()
                      : paymentStatuses.find((ps) => ps.personId === selected?.person.id)?.paidAt)}
                    onReopen={savedSplitId ? reopenFromCard : undefined}
                    settled={selectedPaid}
                    owedNow={owedToSelected}
                    paidSoFar={paidSoFar(statusOf(selected.person.id), debtOf(selected))}
                    onSettle={savedSplitId && (remainingOf(selected) > 0.005 || (payerIds.includes(selected.person.id) && owedToSelected > 0.005)) ? settleFromCard : undefined}
                    onNudge={nudgeDebt ? nudge : undefined}
                    bubbles={ratBubbles}
                    settledAmount={settledAmount}
                  />
                </ReceiptFrame></View>
              </>
            ) : (
              <>
                <View style={st.showItems}>
                  <Button variant="filter" size="small" active={!showItems} label="Short" onPress={() => { lightHaptic(); setShowItems(false); }} />
                  <Button variant="filter" size="small" active={showItems} label="Full" onPress={() => { lightHaptic(); setShowItems(true); }} />
                </View>
                <View ref={receiptRef} collapsable={false} style={st.receipt}><ReceiptFrame fluid>
                  <ShareCardContent
                    afterHeader={<BalanceChip mono balance={owedToPayer} label={tagText} style={st.tag} />}
                    splits={splits}
                    total={total}
                    restaurantName={restaurantName || undefined}
                    date={receiptDate || undefined}
                    mode={showItems ? 'full' : 'short'}
                  />
                </ReceiptFrame></View>
              </>
            )}
          </>
        )}
      </ScrollView>
      </View>

      <View style={[st.footer, { flexDirection: 'row', gap: 10 }]}>
        <ReceiptButton />
        {/* Nothing to send while nobody is on anything — the receipt would be a list of zeroes. */}
        <Button variant="secondary" size="big" label="Share receipt" icon={<SendIcon color={C.text} size={ChevronSize.medium} />} onPress={shareReceipt} disabled={!anyAssigned || sharing} style={{ flex: 1 }} />
        <Button variant="primary" size="big" label="Invite to tab" onPress={() => { mediumHaptic(); setInviteVisible(true); }} style={{ flex: 1 }} />
      </View>
      </BillSwipe>

      {inviteVisible && <BillInviteSheet onClose={() => setInviteVisible(false)} />}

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
      </CopiedToastHost>
      </PersonLinksProvider>
    </BillSheet>
  );
}

const st = StyleSheet.create({
  categoryRow: { flexDirection: 'row', paddingHorizontal: Spacing.screen, paddingBottom: 10 },
  payerDrop: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: C.card },
  payerDropText: { ...Type.pillLabel, color: C.text },
  payerDropItemText: { ...Type.labelMedium, color: C.text },


  scroll: { flex: 1 },
  content: { paddingHorizontal: Spacing.screen, paddingTop: RATS_HEAD_GAP, gap: 10, paddingBottom: 16 },
  unassignedNote: { ...Type.note, color: C.textDim, paddingTop: Spacing.xl },

  // Held at the top once scrolled to; the page's own fill, so what scrolls under it doesn't show through.
  // 10 (the list's gap) + 6 + 8 (its own top padding) = the 24 between sections on the Items tab.
  ratsHead: { ...RATS_HEAD, backgroundColor: C.bg },
    // Narrower than the screen: a receipt is a slip, not a page.
  tag: { alignSelf: 'center', marginTop: 4 },
  showItems: { width: '100%', maxWidth: 360, alignSelf: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8, },
  receipt: { width: '100%', maxWidth: 360, alignSelf: 'center' },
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

  footer: { paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingTop: 8, gap: 8 },
  snackbar: { backgroundColor: C.card, marginBottom: 8 },

  modalPersonName: { ...Type.h3, color: C.text, lineHeight: 26 },
});
