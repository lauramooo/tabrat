import { stillOwed } from '@/utils/billPayments';
import { PersonLinksProvider } from '@/components/PersonLinks';
import { useSwipeGuard } from '@/utils/useSwipeGuard';
import { BillTypeIcon, ExpenseIcon, LinkIcon, ReopenIcon, TrashIcon } from '@/components/FigmaIcons';
import { CheckMark } from '@/components/design/CircleButtons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProgressBar } from 'react-native-paper';
import { ActionPill } from '@/components/ActionPill';
import { GroupActionsMenu } from '@/components/GroupActionsMenu';
import { ShareCodeModal } from '@/components/ShareCodeModal';
import { ClaimRatModal } from '@/components/ClaimRatModal';
import { EditTripModal } from '@/components/EditTripModal';
import { resetGroupScroll, useGroupScroll } from '@/utils/useGroupScroll';
import { takeGroupEditRequest } from '@/utils/pendingGroupEdit';
import { Avatar } from '@/components/Avatar';
import { AddExpenseMenu } from '@/components/AddExpenseMenu';
import { GroupPageTop } from '@/components/GroupPageTop';
import { saveTripPhoto } from '@/lib/accountPhotos';
import { useTripSettleUp } from '@/utils/useSettleUp';
import { ExpenseRowText, Card, CenteredModal, ConfirmModal, DateRangeField, EditableTitle, EmptyPie, IconBadge, RatDropdown, SpendingPie, CurrencyDropdown } from '@/components/design';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt, fmtWhole, getCurrencySymbol } from '@/utils/calculator';
import { getCategoryColorMap, getCategoryData } from '@/utils/categoryColors';
import { fmtDate, expenseISODate, fmtDateRange } from '@/utils/date';
import { useMyName, personShare, sortWithMeFirst } from '@/utils/sortPeople';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import type { SplitRecord } from '@/types';
import { Text } from '@/components/design/Text';
import { joinInviteMessage } from '@/utils/joinCode';
import { openTripExpense } from '@/utils/openExpense';
import { useServerRefresh } from '@/utils/useServerRefresh';

// ── Swipeable expense row ─────────────────────────────────────────────────────

function ExpenseRow({ tab, catColor, scopePerson, onEdit, onDelete, onUnlink, onLongPress, onOpen }: {
  tab: SplitRecord; catColor?: { bg: string; text: string };
  /** When set, the row leads with this person's share and shows the full total under it. */
  scopePerson?: string;
  onEdit: () => void; onDelete: () => void; onUnlink: () => void; onLongPress?: () => void; onOpen: (ref: Swipeable) => void;
}) {
  const swipeRef = useRef<Swipeable>(null);
  const { swipeProps, guard } = useSwipeGuard(swipeRef, () => { if (swipeRef.current) onOpen(swipeRef.current); });
  const isManual = tab.source === 'manual';
  const badgeBg = isManual ? AVATAR_PALETTE[4].bg : C.billBg;
  const badgeFg = isManual ? AVATAR_PALETTE[4].text : C.billFg;
  // Bills (not quick expenses) can also be unlinked back out to a standalone bill.
  const renderRightActions = (progress: any) => (
    <View style={{ flexDirection: 'row' }}>
      {!isManual && (
        <ActionPill progress={progress} iconNode={(c) => <LinkIcon color={c} size={15} />} label="Unlink" color={C.pillInfo}
          onPress={() => { swipeRef.current?.close(); onUnlink(); }} />
      )}
      <ActionPill progress={progress} iconNode={(c) => <TrashIcon color={c} size={15} />} label="Delete" color={C.error}
        onPress={() => { swipeRef.current?.close(); onDelete(); }} />
    </View>
  );
  return (
    <Swipeable ref={swipeRef} renderRightActions={renderRightActions} overshootRight={false} friction={2} rightThreshold={40}
      {...swipeProps}>
      <Card onPress={guard(onEdit)} onLongPress={onLongPress} pressBorderColor={badgeBg}>
        <IconBadge bg={badgeBg}>
          {isManual ? <ExpenseIcon color={badgeFg} size={16} /> : <BillTypeIcon color={badgeFg} size={16} />}
        </IconBadge>
        <ExpenseRowText expense={tab} catColor={catColor} scopePerson={scopePerson} />
      </Card>
    </Swipeable>
  );
}

// ── Quick-edit modal (same as Groups/Home) ──────────────────────────────────────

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
        <Avatar name={name} index={index} size={30} />
        <Text style={[qst.personName, paid && qst.personNamePaid]} numberOfLines={1}>{name}</Text>
        {paid ? (
          <View style={qst.paidAmountRow}>
            <CheckMark selected={false} color={C.success} />
            <Text style={qst.paidAmountText}>{fmt(amount)}</Text>
          </View>
        ) : (
          <Text style={qst.personAmt}>{fmt(amount)}</Text>
        )}
      </View>
    </Swipeable>
  );
}

function ExpenseQuickModal({ item, onClose }: { item: SplitRecord; onClose: () => void }) {
  const { updateRecord, setPersonPaid, history } = useSplitStore();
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
    <CenteredModal visible onClose={onClose} title={<EditableTitle value={name} onChangeText={commitName} placeholder="Expense title" fallback="Expense" />}>
      <DateRangeField single clearable={false} startDate={date} onChange={(d) => commitDate(d)} />

      {people.length > 0 && (
        <>
          <Text style={qst.sectionLabel}>WHO'S PAID</Text>
          {people.map((person, i) => {
            // Someone treated as a gift owes nothing, so there's nothing to mark paid.
            if (person.id === paidById || live.coveredPeople?.includes(person.name)) return null;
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
        </>
      )}

      <View style={qst.savedRow}>
        {savedFlash && (
          <>
            <CheckMark selected={false} color={C.success} />
            <Text style={qst.savedText}>Saved</Text>
          </>
        )}
      </View>
    </CenteredModal>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────

export default function TripExpensesScreen() {
  const { id: tripId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { history, deleteHistory, unlinkTabFromTrip, updateTrip, closeTrip, deleteTrip } = useSplitStore();

  const groupScroll = useGroupScroll(tripId!);

  // Opening the trip is when its expense list should catch up with what everyone else added.
  useServerRefresh();
  useEffect(() => () => resetGroupScroll(tripId!), [tripId]);
  const [scopePerson, setScopePerson] = useState(''); // '' = all rats, else = person name
  const myName = useMyName();
  const [quickEditTab, setQuickEditTab] = useState<SplitRecord | null>(null);
  const [unlinkTab, setUnlinkTab] = useState<SplitRecord | null>(null);
  const [actionsMenu, setActionsMenu] = useState(false);
  const [shareModal, setShareModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editHeaderPreview, setEditHeaderPreview] = useState<{ name: string; startDate: string; endDate: string } | null>(null);
  const activeSwipeable = useRef<Swipeable | null>(null);
  // Edit picked from the Balance tab's ⋮ menu lands back here with the edit form open.
  useFocusEffect(useCallback(() => { if (takeGroupEditRequest(tripId!)) setEditModalVisible(true); }, [tripId]));

  const { trip, currency: tripCurrency, currencyOptions, setCurrency, fromOwn, convertedTabs, settlement } = useTripSettleUp(tripId);
  const tabs = history
    .filter((r) => r.tripId === tripId)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const isInScope = (tab: SplitRecord) =>
    !scopePerson || personShare(tab, scopePerson) > 0;


  const scopedTabs = useMemo(
    () => tabs.filter((t) => isInScope(t)),
    [tabs, scopePerson],
  );

  const groupedTabs = useMemo(() => {
    const now = new Date();
    const nowISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const yest = new Date(now); yest.setDate(yest.getDate() - 1);
    const yesterdayISO = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
    const map = new Map<string, SplitRecord[]>();
    for (const tab of scopedTabs) {
      const iso = expenseISODate(tab);
      if (!map.has(iso)) map.set(iso, []);
      map.get(iso)!.push(tab);
    }
    return [...map.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([iso, items]) => ({
        iso,
        label: iso === nowISO ? 'Today' : iso === yesterdayISO ? 'Yesterday' : new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
        items,
      }));
  }, [scopedTabs]);

  const showExpenseActions = (tab: SplitRecord) => {
    mediumHaptic();
    setQuickEditTab(tab);
  };

  // Category breakdown for the donut, filtered by the selected rat — the expense cards' category
  // chips read their colors off the same data, so the chart and the chips always agree.
  const { catData, catTotal } = useMemo(() => getCategoryData(convertedTabs, scopePerson), [convertedTabs, scopePerson]);
  const catColorByLabel = useMemo(() => getCategoryColorMap(catData), [catData]);

  const { myBudgetSpent, groupBudgetSpent } = useMemo(() => {
    let mine = 0;
    let group = 0;
    for (const tab of convertedTabs) {
      const pa = tab.personAmounts?.find((p) => p.name === myName);
      mine += pa?.amount ?? 0;
      group += tab.total;
    }
    return { myBudgetSpent: mine, groupBudgetSpent: group };
  }, [convertedTabs, myName]);

  if (!trip) {
    return (
      <SafeAreaView style={s.safe} edges={['bottom']}>
        <View style={s.emptyScreen}><Text style={s.emptyTitle}>Trip not found</Text></View>
      </SafeAreaView>
    );
  }

  const tripPeople = sortWithMeFirst(trip.people ?? [], myName);
  const handleSaveTrip = (data: { name: string; emoji: string; startDate: string; endDate: string; people: string[]; currencies: string[]; budget?: number; groupBudget?: number }) => {
    updateTrip(trip.id, data.name, data.emoji, data.startDate, data.endDate, data.people, data.currencies[0], data.currencies, data.budget, data.groupBudget);
  };

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <PersonLinksProvider value={trip.personLinks ?? {}}>
      <Stack.Screen options={{ headerShown: false }} />

      <ScrollView {...groupScroll.scrollProps} style={s.scroll} contentContainerStyle={[s.content, groupScroll.contentStyle]} showsVerticalScrollIndicator={false}>
        <GroupPageTop
          kind="Trip"
          name={editHeaderPreview?.name || trip.name}
          dateText={(() => {
            const start = editHeaderPreview ? editHeaderPreview.startDate : trip.startDate;
            const end = editHeaderPreview ? editHeaderPreview.endDate : trip.endDate;
            return start ? fmtDateRange(start, end) : '';
          })()}
          people={tripPeople} photoUri={trip.photoUri}
          myName={myName} settlement={settlement} currency={tripCurrency}
          active="expenses" groupId={tripId!}
          onBack={() => router.back()} onMore={() => setActionsMenu(true)}
          onChangePhoto={(photo) => saveTripPhoto(trip.id, photo)}
        />

        {/* ── The total in view (with, on a multi-currency trip, the currency it's shown in), and the rat it's filtered to ── */}
        <View style={s.totalBar}>
          <View>
            <Text style={s.totalBarLabel}>TOTAL SPENT</Text>
            <View style={s.totalBarAmtRow}>
              <Text style={s.totalBarAmt}>{fmtWhole(catTotal, tripCurrency)}</Text>
              {currencyOptions.length > 1 && <CurrencyDropdown options={currencyOptions} value={tripCurrency} onChange={setCurrency} />}
            </View>
          </View>
          <RatDropdown people={tripPeople} myName={myName} value={scopePerson} onChange={setScopePerson} />
        </View>

        {/* ── Where the money goes (scoped to the selected rat) ── */}
        {tabs.length > 0 && (
          <View style={[s.chartSection, { paddingTop: 4 }]}>
            {catData.length === 0 ? (
              <Text style={s.noDataNote}>No expense data for this view.</Text>
            ) : (
              <SpendingPie data={catData} currency={tripCurrency} />
            )}
          </View>
        )}

        {tabs.length === 0 && (
          <View style={[s.chartSection, { paddingTop: 4 }]}>
            <EmptyPie text="Add expenses to see where the money goes." />
          </View>
        )}

        {/* ── Budget: your own only when scoped to you, the group's only for all rats ── */}
        {(
          (!!trip.budget && scopePerson === myName) || (!!trip.groupBudget && !scopePerson)
        ) && (
          <View style={s.chartSection}>
            <Text style={s.sectionLabel}>BUDGET</Text>
            <View style={{ gap: 14 }}>
              {!!trip.budget && scopePerson === myName && (() => {
                const remaining = fromOwn(trip.budget) - myBudgetSpent;
                const over = remaining < 0;
                return (
                  <View style={s.budgetRow}>
                    <Text style={{ alignSelf: 'flex-end' }}>
                      <Text style={[s.budgetAmt, over && { color: C.error }]}>{getCurrencySymbol(tripCurrency)}{Math.round(Math.abs(remaining))}</Text>
                      <Text style={s.budgetSub}> {over ? 'over budget' : 'left to spend'}</Text>
                    </Text>
                    <ProgressBar progress={Math.min(1, myBudgetSpent / fromOwn(trip.budget))} color={over ? C.error : C.yellow} style={s.budgetBar} />
                  </View>
                );
              })()}
              {!!trip.groupBudget && !scopePerson && (() => {
                const remaining = fromOwn(trip.groupBudget) - groupBudgetSpent;
                const over = remaining < 0;
                return (
                  <View style={s.budgetRow}>
                    <Text style={{ alignSelf: 'flex-end' }}>
                      <Text style={[s.budgetAmt, over && { color: C.error }]}>{getCurrencySymbol(tripCurrency)}{Math.round(Math.abs(remaining))}</Text>
                      <Text style={s.budgetSub}> {over ? 'over budget' : 'left to spend'}</Text>
                    </Text>
                    <ProgressBar progress={Math.min(1, groupBudgetSpent / fromOwn(trip.groupBudget))} color={over ? C.error : C.yellow} style={s.budgetBar} />
                  </View>
                );
              })()}
            </View>
          </View>
        )}

        <View style={s.section}>
          {scopedTabs.length === 0 ? (
            <View style={s.emptySection}>
              <Text style={s.emptySectionText}>No expenses yet — add the first one below.</Text>
            </View>
          ) : (
            <View style={{ gap: 24 }}>
              {groupedTabs.map((group) => (
                <View key={group.iso}>
                  <Text style={s.sectionLabel}>{group.label.toUpperCase()}</Text>
                  <View style={{ gap: 8 }}>
                    {group.items.map((tab) => (
                      <ExpenseRow key={tab.id} tab={convertedTabs.find((c) => c.id === tab.id) ?? tab} catColor={catColorByLabel.get(tab.expenseCategory ?? 'Other')} scopePerson={scopePerson}
                        onEdit={() => openTripExpense(router, tab, tripId!)}
                        onDelete={() => { lightHaptic(); deleteHistory(tab.id); }}
                        onUnlink={() => { lightHaptic(); setUnlinkTab(tab); }}
                        onLongPress={() => showExpenseActions(tab)}
                        onOpen={(ref) => { if (activeSwipeable.current && activeSwipeable.current !== ref) activeSwipeable.current.close(); activeSwipeable.current = ref; }} />
                    ))}
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={{ height: 8 }} />
      </ScrollView>


      <GroupActionsMenu
        visible={actionsMenu}
        onDismiss={() => setActionsMenu(false)}
        closeLabel="Mark as settled"
        onEdit={() => setEditModalVisible(true)}
        onShare={() => setShareModal(true)}
        onCloseGroup={() => { closeTrip(trip.id); router.back(); }}
        onDelete={() => setDeleteConfirm(true)}
      />
      <ShareCodeModal
        visible={shareModal}
        onClose={() => setShareModal(false)}
        title="Share trip"
        code={trip.joinCode}
        message={joinInviteMessage('trip', trip.joinCode ?? '', trip.name)}
      />
      <ConfirmModal
        visible={deleteConfirm}
        onClose={() => setDeleteConfirm(false)}
        onConfirm={() => {
          mediumHaptic();
          setDeleteConfirm(false);
          deleteTrip(trip.id);
          router.back();
        }}
        title="Delete trip?"
        body={`This will permanently remove "${trip.name}" and all its expenses.`}
        confirmLabel="Delete"
        confirmVariant="destructive"
      />

      <ConfirmModal
        visible={!!unlinkTab}
        onClose={() => setUnlinkTab(null)}
        onConfirm={() => {
          if (!unlinkTab) return;
          mediumHaptic();
          unlinkTabFromTrip(unlinkTab.id);
          setUnlinkTab(null);
        }}
        title="Unlink from trip?"
        body={`"${unlinkTab?.restaurantName || 'This bill'}" goes back to being its own bill and comes off this trip's who owes who.`}
        confirmLabel="Unlink"
        confirmIcon={<LinkIcon size={16} color={C.text} />}
      />

      <EditTripModal visible={editModalVisible} trip={trip} myName={myName}
        onClose={() => setEditModalVisible(false)} onSave={handleSaveTrip} onLivePreview={setEditHeaderPreview} />

      <ClaimRatModal kind="trip" id={trip.id} names={trip.people ?? []} links={trip.personLinks} />

      <AddExpenseMenu tripId={tripId!} />

      {quickEditTab && <ExpenseQuickModal item={quickEditTab} onClose={() => setQuickEditTab(null)} />}
      </PersonLinksProvider>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { paddingBottom: 16 },
  emptyScreen: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyTitle: { ...Type.emptyTitle, color: C.text },

  // Total + rat filter
  totalBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.screen, paddingTop: 14, paddingBottom: 10 },
  totalBarLabel: { ...Type.fieldLabel, color: C.textSub },
  totalBarAmt: { ...Type.h2, color: C.text, lineHeight: 30 },
  // The currency sits on the amount's baseline, like a unit after it.
  totalBarAmtRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm },

  chartSection: { paddingHorizontal: Spacing.screen, paddingTop: 16 },
  noDataNote: { ...Type.note, color: C.textDim, textAlign: 'center', paddingVertical: 16 },
  budgetRow: { gap: 6 },
  budgetAmt: { ...Type.cardTitle, color: C.text },
  budgetSub: { ...Type.cardDesc, color: C.textSub },
  budgetBar: { height: 8, borderRadius: 4, backgroundColor: C.border },

  section: { paddingHorizontal: Spacing.screen, paddingTop: 16 },
  sectionLabel: { ...Type.fieldLabel, color: C.textSub, marginBottom: 10 },

  emptySection: { paddingVertical: 20, alignItems: 'center' },
  emptySectionText: { ...Type.note, color: C.textDim },

  // Footer
});

const qst = StyleSheet.create({
  sectionLabel: { ...Type.fieldLabel, color: C.textSub, marginTop: 2 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.card },
  personName: { flex: 1, ...Type.labelMedium, color: C.text },
  personNamePaid: { color: C.textDim },
  personAmt: { ...Type.cardTitle, color: C.text },
  paidAmountRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  paidAmountText: { ...Type.cardTitle, color: C.textSub, textDecorationLine: 'line-through' },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 18 },
  savedText: { fontFamily: 'Poppins_500Medium', fontSize: 12, color: C.success },
});
