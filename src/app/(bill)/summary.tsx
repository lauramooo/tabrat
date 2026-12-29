import { ExpenseHistory, FlagSheet, useCanFlag } from '@/components/ExpenseHistory';
import { PersonLinksProvider } from '@/components/PersonLinks';
import { PressBtn } from '@/components/PressBtn';
import { RATS_HEAD, RATS_HEAD_GAP, RatBubbleSection, RatBubbles } from '@/components/RatBubbles';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { Portal, Snackbar } from 'react-native-paper';
import { BalanceChip, Button, SectionLabel, Chevron, ChevronSize, CopiedToastHost, Dropdown, DropdownRow, KeyboardAwareScrollView, SegmentedToggle } from '@/components/design';
import { SettleFooter, SettleSheet } from '@/components/BillActionSheets';
import { NudgeSheet, SettleUpSheet } from '@/components/BalanceDetailsModal';
import { useBillFigures } from '@/components/useBillFigures';
import { PersonBillPayChips, PersonBillReceipt, ShareCardContent, useBillShareText } from '@/components/BillShareModal';
import { ReceiptFrame, ShareImageModal } from '@/components/design/ShareImageModal';
import { BillHeader, BillSheet, BillSwipe, FlowSteps, useLeaveBill } from '@/components/FlowSteps';
import { useBillChanged } from '@/utils/billChanged';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { useMyName } from '@/utils/sortPeople';
import { lightHaptic, successHaptic } from '@/utils/haptics';

import { Text } from '@/components/design/Text';



// -- Screen --------------------------------------------------------------------

export default function SummaryScreen() {
  const myName = useMyName();
  const flagButtons = useRef<View>(null);
  const { items, people, restaurantName, receiptDate, saveSplit, activeTripId, activeHomeId, expenseCategories, homeExpenseCategories, updateRecord, savedSplitId, history, trips, homes } = useSplitStore();
  const {
    total, splits, colorOf, anyAssigned, owing, settled: reopenWho, isPersonPaid, nameOf, owedToPayer, allSettledAmount, allTagText,
    settleRows, reopenRows, settleOne, reopenOne, confirmSettle, nudgeDebts, personPropsOf,
  } = useBillFigures();
  // The rats header holds at the top once the scroll reaches it, and nothing above it does. Past that
  // point a copy of it is laid over the top of the list (the one in the list is exactly under it), so
  // nothing follows the scroll frame by frame and there's nothing to lag or jump.
  const savedRef = useRef(false);
  const [snackVisible, setSnackVisible] = useState(false);
  // The share pop-up: which receipt to send, all rats' or one rat's, picked by bubble as on the page.
  const [sharing, setSharing] = useState(false);
  const shareText = useBillShareText();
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
  const pickCategory = (cat: string | undefined) => {
    lightHaptic();
    Keyboard.dismiss();
    if (savedSplitId) updateRecord(savedSplitId, { expenseCategory: cat });
    setCatDropPos(null);
  };

  const [sheet, setSheet] = useState<'nudge' | 'settle' | 'reopen' | 'flag' | null>(null);
  // More options → Something's off, while you're on the bill and haven't said so yet.
  const canFlag = useCanFlag(savedSplitId);
  // Save while the bill has changed since it was opened, else Done, which leaves it.
  const billChanged = useBillChanged();
  const leaveBill = useLeaveBill();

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
    // The rats side by side, all of them first; the one picked is the one shown below.
    <RatBubbleSection heading={<SectionLabel>BALANCES</SectionLabel>}>
      <RatBubbles names={splits.map((sp) => ({ id: sp.person.id, name: sp.person.name, index: colorOf(sp.person.id) }))} scope={scope} onPick={setScope} myName={myName} />
    </RatBubbleSection>
  );

  const selected = scope ? splits.find((sp) => sp.person.id === scope) ?? null : null;
  const personProps = selected ? personPropsOf(selected) : null;
  // The all-rats receipt, as on the page (Short or Full, as picked there).
  const allReceipt = (
    <ShareCardContent
      afterHeader={<BalanceChip mono balance={owedToPayer} label={allTagText} style={st.tag} />}
      splits={splits}
      total={total}
      restaurantName={restaurantName || undefined}
      date={receiptDate || undefined}
      mode={showItems ? 'full' : 'short'}
      settledIds={splits.filter(isPersonPaid).map((sp) => sp.person.id)}
      paidAmount={allSettledAmount}
    />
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
      <KeyboardAwareScrollView style={st.scroll} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled" keepInView={flagButtons}>
        {!anyAssigned && (
          <Text style={st.unassignedNote}>
            No items are assigned yet. Put them against a rat on the Assign tab and everyone&apos;s share shows up here.
          </Text>
        )}
        {anyAssigned && (
          <>
            {selected ? (
              <>
                <View style={st.receipt}><ReceiptFrame fluid>
                  <PersonBillReceipt {...personProps!} />
                </ReceiptFrame></View>
                {/* Under the receipt, not on it: copy where to pay, open the app, or ask for it. */}
                <PersonBillPayChips {...personProps!} />
              </>
            ) : (
              <>
                <View style={st.showItems}>
                  <SegmentedToggle options={RECEIPT_MODES} value={showItems ? 'full' : 'short'} onChange={(m) => setShowItems(m === 'full')} />
                </View>
                <View style={st.receipt}><ReceiptFrame fluid>
                  {allReceipt}
                </ReceiptFrame></View>
              </>
            )}
          </>
        )}
        {/* A saved bill: any "I didn't have this" flags (raised from More options → Something's off) and its history of edits. */}
        {!!savedSplitId && <View style={st.history}><ExpenseHistory recordId={savedSplitId} buttonsRef={flagButtons} flagInMenu /></View>}
      </KeyboardAwareScrollView>
      </View>

      <SettleFooter owing={savedSplitId ? owing.length : 0} settled={reopenWho.length} onSettle={(reopen) => setSheet(reopen ? 'reopen' : 'settle')}
        canNudge={nudgeDebts.length > 0} onNudge={() => setSheet('nudge')}
        // Nothing to send while nobody is on anything — the receipt would be a list of zeroes.
        canShare={anyAssigned} onShare={() => setSharing(true)}
        onFlag={canFlag ? () => setSheet('flag') : undefined}
        changed={billChanged.changed} onSaved={billChanged.markSaved} onDone={leaveBill} />
      </BillSwipe>

      {sheet === 'flag' && !!savedSplitId && <FlagSheet recordId={savedSplitId} onClose={() => setSheet(null)} />}
      {sheet === 'nudge' && <NudgeSheet debts={nudgeDebts} onClose={() => setSheet(null)} />}
      {/* Settle is Home's Settle up sheet on this tab; Reopen takes payments back. */}
      {sheet === 'settle' && <SettleUpSheet itemId={savedSplitId} onClose={() => setSheet(null)} />}
      {sheet === 'reopen' && <SettleSheet reopen settledRows={reopenRows} onReopenRow={reopenOne} onSettleRow={settleOne} rows={settleRows} onConfirm={confirmSettle} onClose={() => setSheet(null)} />}

      {sharing && (
        <ShareImageModal title="Share receipt" initialKey={scope} onClose={() => setSharing(false)}
          fileName={(key) => (key ? `${nameOf(key)}-receipt.png` : 'tab-summary.png')}
          rats={{ names: splits.map((sp) => ({ id: sp.person.id, name: sp.person.name, index: colorOf(sp.person.id) })), myName }}
          variants={[
            { key: '', label: 'All', content: allReceipt, text: shareText(splits, total, showItems ? 'full' : 'short') },
            ...splits.map((sp) => ({
              key: sp.person.id, label: sp.person.name,
              content: <PersonBillReceipt {...personPropsOf(sp)} />,
              text: shareText([sp], sp.total, 'full'),
            })),
          ]} />
      )}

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

const RECEIPT_MODES: { key: 'short' | 'full'; label: string }[] = [
  { key: 'short', label: 'Short' },
  { key: 'full', label: 'Full' },
];

const st = StyleSheet.create({
  // Already inside the content's page margin.
  history: { marginTop: Spacing.sm },
  categoryRow: { flexDirection: 'row', paddingHorizontal: Spacing.screen, paddingBottom: 10 },
  payerDrop: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: C.card },
  payerDropText: { ...Type.pillLabel, color: C.text },
  payerDropItemText: { ...Type.labelMedium, color: C.text },


  scroll: { flex: 1 },
  // No gap of its own: a Section brings its own 24 above, and what sits under a receipt its 10.
  content: { paddingHorizontal: Spacing.screen, paddingTop: RATS_HEAD_GAP, paddingBottom: 16 },
  unassignedNote: { ...Type.note, color: C.textDim, paddingTop: Spacing.xl },

  // Held at the top once scrolled to; the page's own fill, so what scrolls under it doesn't show through.
  // 10 (the list's gap) + 6 + 8 (its own top padding) = the 24 between sections on the Items tab.
  ratsHead: { ...RATS_HEAD, backgroundColor: C.bg },
    // Narrower than the screen: a receipt is a slip, not a page.
  tag: { alignSelf: 'center', marginTop: 4 },
  showItems: { width: '100%', maxWidth: 360, alignSelf: 'center', marginBottom: 10 },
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

  snackbar: { backgroundColor: C.card, marginBottom: 8 },

  modalPersonName: { ...Type.h3, color: C.text, lineHeight: 26 },
});
