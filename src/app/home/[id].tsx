import { PressBtn } from '@/components/PressBtn';
import { UndoDeleteChip } from '@/components/UndoDeleteChip';
import { deleteWithUndo } from '@/utils/deletedExpense';
import { useSwipeGuard } from '@/utils/useSwipeGuard';
import { PersonLinksProvider } from '@/components/PersonLinks';
import { BillTypeIcon, ExpenseIcon, TrashIcon } from '@/components/FigmaIcons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionPill } from '@/components/ActionPill';
import { ExpenseRowText, Button, Card, Chevron, ConfirmModal, DateRangeField, Dropdown, DropdownRow, EditSheet, EmptyPie, FieldLabel, IconBadge, Input, SectionLabel, ModalBackdrop, RatDropdown, SpendingPie } from '@/components/design';
import { HeaderMonthPicker } from '@/components/GroupHeader';
import { AddExpenseMenu } from '@/components/AddExpenseMenu';
import { GroupPageTop } from '@/components/GroupPageTop';
import { ClaimRatModal } from '@/components/ClaimRatModal';
import { EditHomeModal } from '@/components/EditHomeModal';
import { saveHomePhoto } from '@/lib/accountPhotos';
import { resetGroupScroll, useGroupScroll } from '@/utils/useGroupScroll';
import { resetHomeMonth, useHomeMonth } from '@/utils/useHomeMonth';
import { expenseInMonth, useHomeSettleUp } from '@/utils/useSettleUp';
import { groupLook, homeKind } from '@/utils/groupKinds';
import { GroupBudget } from '@/components/GroupBudget';
import { ShareCodeModal } from '@/components/ShareCodeModal';
import { takeGroupEditRequest } from '@/utils/pendingGroupEdit';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { InputMetrics, Spacing } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import { useMyName, sortWithMeFirst, personShare } from '@/utils/sortPeople';
import { fmtWhole } from '@/utils/calculator';
import { getCategoryColorMap, getCategoryData } from '@/utils/categoryColors';
import { expenseISODate } from '@/utils/date';
import { mediumHaptic, selectionHaptic, lightHaptic } from '@/utils/haptics';
import type { SplitRecord } from '@/types';
import { Text } from '@/components/design/Text';
import { joinInviteMessage } from '@/utils/joinCode';
import { useServerRefresh } from '@/utils/useServerRefresh';
import { usePullToRefresh } from '@/utils/usePullToRefresh';

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];



// ── Quick edit modal for home expenses (exact copy of home/[id].tsx's) ───────

function HomeQuickEditModal({ exp, categories, onClose }: {
  exp: SplitRecord; categories: string[]; onClose: () => void;
}) {
  const { updateRecord } = useSplitStore();
  const [name, setName] = useState(exp.restaurantName ?? '');
  const [date, setDate] = useState(exp.receiptDate ?? '');
  const [endDate, setEndDate] = useState(exp.receiptEndDate ?? '');
  const [catOpen, setCatOpen] = useState(false);
  const [catDropPos, setCatDropPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const catBtnRef = useRef<View>(null);
  const [category, setCategory] = useState<string | null>(exp.expenseCategory ?? null);

  const handleSave = () => {
    mediumHaptic();
    updateRecord(exp.id, {
      restaurantName: name.trim() || undefined,
      receiptDate: date || undefined,
      // '' (not undefined) when cleared, so the cleared range still syncs.
      receiptEndDate: exp.receiptEndDate || endDate ? endDate : undefined,
      expenseCategory: category ?? undefined,
    });
    onClose();
  };

  const changed = name !== (exp.restaurantName ?? '') || date !== (exp.receiptDate ?? '') || endDate !== (exp.receiptEndDate ?? '') || category !== (exp.expenseCategory ?? null);

  return (
    <EditSheet visible onClose={onClose} title="Edit expense">
      <Pressable onPress={() => setCatOpen(false)} style={{ gap: 2 }}>
          <FieldLabel>NAME</FieldLabel>
          <Input
            style={[s.editInput, { marginBottom: 14, outlineWidth: 0 } as any]}
            value={name} onChangeText={setName}
            placeholder="Expense name" placeholderTextColor={C.textDim}
            returnKeyType="done"
          />

          <FieldLabel>DATES</FieldLabel>
          <DateRangeField
            startDate={date}
            endDate={endDate}
            onChange={(st, en) => { setDate(st); setEndDate(en); }}
            clearable={false}
            style={{ marginBottom: 14 }}
          />

          <FieldLabel>CATEGORY</FieldLabel>
          <Card row={false} padding={0} radius={10} style={{ marginBottom: 16, overflow: 'hidden' }}>
            <PressBtn
              ref={catBtnRef}
              style={s.expRow}
              onPress={() => {
                selectionHaptic();
                if (catBtnRef.current) {
                  catBtnRef.current.measureInWindow((x, y, w, h) => {
                    setCatDropPos({ top: y + h + 4, left: x, width: w });
                    setCatOpen(true);
                  });
                } else {
                  setCatOpen((o) => !o);
                }
              }}
              activeOpacity={0.7}
            >
              {({ pressed }: { pressed: boolean }) => (
                <>
                  <Text style={[s.expText, { flex: 1 }, !category && { color: C.textDim }]}>{category ?? 'Select category'}</Text>
                  <Chevron open={catOpen} pressed={pressed} />
                </>
              )}
            </PressBtn>
          </Card>
          <Dropdown visible={catOpen} position={catDropPos} onClose={() => setCatOpen(false)}>
            {categories.map((cat) => (
              <DropdownRow
                key={cat}
                onPress={() => { Keyboard.dismiss(); selectionHaptic(); setCategory(cat); setCatOpen(false); }}
                selected={category === cat}
              >
                <Text style={[s.expText, category === cat && { color: C.primary, fontFamily: 'Poppins_600SemiBold' }]}>{cat}</Text>
              </DropdownRow>
            ))}
          </Dropdown>

          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
            <Button variant="primary" size="small" label="Save" onPress={handleSave} disabled={!changed} />
          </View>
      </Pressable>
    </EditSheet>
  );
}

// ── Swipeable home expense row (exact copy of home/[id].tsx's) ───────────────

function HomeExpenseRow({ exp, catColor, scopePerson, onDelete, onEdit, onOpen }: {
  exp: SplitRecord; catColor?: { bg: string; text: string }; onDelete: () => void; onEdit: () => void;
  /** When set, the row leads with this person's share and shows the full total under it. */
  scopePerson?: string;
  onOpen: (ref: Swipeable) => void;
}) {
  const swipeRef = useRef<Swipeable>(null);
  const { swipeProps, guard } = useSwipeGuard(swipeRef, () => { if (swipeRef.current) onOpen(swipeRef.current); });
  const isManual = exp.source === 'manual';
  const badgeBg = isManual ? AVATAR_PALETTE[4].bg : C.billBg;
  const badgeFg = isManual ? AVATAR_PALETTE[4].text : C.billFg;
  const renderRightActions = (progress: any) => (
    <ActionPill progress={progress} iconNode={(c) => <TrashIcon color={c} size={15} />} label="Delete" color={C.error}
      onPress={() => { swipeRef.current?.close(); onDelete(); }} />
  );
  return (
    <Swipeable ref={swipeRef} renderRightActions={renderRightActions} overshootRight={false} friction={2} rightThreshold={40}
      {...swipeProps}>
      <Card onPress={guard(onEdit)} pressBorderColor={badgeBg}>
        <IconBadge bg={badgeBg}>
          {isManual ? <ExpenseIcon color={badgeFg} size={16} /> : <BillTypeIcon color={badgeFg} size={16} />}
        </IconBadge>
        <ExpenseRowText expense={exp} catColor={catColor} scopePerson={scopePerson} />
      </Card>
    </Swipeable>
  );
}

export default function HomeExpensesScreen() {
  const { id: homeId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const myName = useMyName();
  const { homes, history, homeExpenseCategories, updateHome, closeHome, reopenHome, deleteHome } = useSplitStore();

  const home = homes.find((h) => h.id === homeId);
  const [quickEditExp, setQuickEditExp] = useState<SplitRecord | null>(null);
  const activeSwipeable = useRef<Swipeable | null>(null);

  const now = new Date();
  const { viewYear, viewMonth, prevMonth, nextMonth, isCurrentMonth } = useHomeMonth(homeId);
  useEffect(() => () => resetHomeMonth(homeId!), [homeId]);
  const { settlement } = useHomeSettleUp(homeId, viewYear, viewMonth);
  const groupScroll = useGroupScroll(homeId);

  // Opening the home is when its expense list should catch up with what everyone else added.
  useServerRefresh();
  const refreshControl = usePullToRefresh({ underStatusBar: true });
  useEffect(() => () => resetGroupScroll(homeId!), [homeId]);
  const [scopePerson, setScopePerson] = useState('');

  const [shareModal, setShareModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [editVisible, setEditVisible] = useState(false);
  // Edit picked from the Balance tab's ⋮ menu lands back here with the edit form open.
  useFocusEffect(useCallback(() => { if (takeGroupEditRequest(homeId!)) setEditVisible(true); }, [homeId, setEditVisible]));

  const homeExpenses = useMemo(() =>
    history.filter((r) => r.homeId === homeId).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [history, homeId],
  );

  // The month in view's: the list, chart and budget go month by month, while the balance carries over.
  const monthExpenses = useMemo(() =>
    homeExpenses.filter((r) => expenseInMonth(r, viewYear, viewMonth)),
    [homeExpenses, viewYear, viewMonth],
  );
  const { myBudgetSpent, groupBudgetSpent } = useMemo(() => ({
    myBudgetSpent: monthExpenses.reduce((sum, r) => sum + (r.personAmounts?.find((p) => p.name === myName)?.amount ?? 0), 0),
    groupBudgetSpent: monthExpenses.reduce((sum, r) => sum + r.total, 0),
  }), [monthExpenses, myName]);

  const scopedExpenses = useMemo(() =>
    scopePerson ? monthExpenses.filter((e) => personShare(e, scopePerson) > 0) : monthExpenses,
    [monthExpenses, scopePerson],
  );

  // Category breakdown for the donut, filtered by the selected rat — the expense cards' category
  // chips read their colors off the same data, so the chart and the chips always agree.
  const { catData, catTotal } = useMemo(() => getCategoryData(monthExpenses, scopePerson), [monthExpenses, scopePerson]);
  const catColorByLabel = useMemo(() => getCategoryColorMap(catData), [catData]);

  const groupedExpenses = useMemo(() => {
    const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const yest = new Date(now); yest.setDate(now.getDate() - 1);
    const yesterdayISO = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
    const map = new Map<string, SplitRecord[]>();
    for (const exp of scopedExpenses) {
      const iso = expenseISODate(exp);
      if (!map.has(iso)) map.set(iso, []);
      map.get(iso)!.push(exp);
    }
    return [...map.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([iso, items]) => ({
        iso,
        label: iso === todayISO ? 'Today' : iso === yesterdayISO ? 'Yesterday'
          : new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
        items,
      }));
  }, [scopedExpenses]);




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
  const categories = homeExpenseCategories;

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <PersonLinksProvider value={home.personLinks ?? {}}>
      <Stack.Screen options={{ headerShown: false }} />

      <ScrollView {...groupScroll.scrollProps} refreshControl={refreshControl} contentContainerStyle={[s.scrollContent, groupScroll.contentStyle]} showsVerticalScrollIndicator={false}>
        <GroupPageTop
          kind="Home"
          name={home.name}
          subtitle={(ink) => <HeaderMonthPicker color={ink} label={`${MONTH_NAMES[viewMonth]} ${viewYear}`} onPrev={prevMonth} onNext={nextMonth} nextDisabled={isCurrentMonth} />}
          people={homePeople} photoUri={home.photoUri}
          myName={myName} settlement={settlement} currency={home.currency ?? 'USD'}
          active="expenses" groupId={homeId}
          onBack={() => router.back()} actions={{
            closeLabel: "Mark as settled",
            closed: home.status === 'closed',
            onEdit: () => setEditVisible(true),
            onShare: () => setShareModal(true),
            onCloseGroup: () => closeHome(home.id),
            onReopen: () => reopenHome(home.id),
            onDelete: () => setDeleteConfirm(true),
          }}
          onChangePhoto={(photo) => saveHomePhoto(home.id, photo)}
        />

        {/* ── The total in view, and the rat it's filtered to ── */}
        <View style={s.totalBar}>
          <View>
            <Text style={s.totalBarLabel}>TOTAL SPENT</Text>
            <Text style={s.totalBarAmt}>{fmtWhole(catTotal, home.currency ?? 'USD')}</Text>
          </View>
          <RatDropdown people={homePeople} myName={myName} value={scopePerson} onChange={setScopePerson} />
        </View>

        {/* ── Where the money goes (scoped to the selected rat) ── */}
        {monthExpenses.length > 0 && (
          <View style={s.chartSection}>
            {catData.length === 0 ? (
              <Text style={s.noDataNote}>No expense data for this view.</Text>
            ) : (
              <SpendingPie data={catData} currency={home.currency ?? 'USD'} />
            )}
          </View>
        )}

        {monthExpenses.length === 0 && (
          <View style={s.chartSection}>
            <EmptyPie text="Add expenses to see where the money goes." />
          </View>
        )}

        {/* ── Budget: the month in view's ── */}
        <GroupBudget budget={home.budget} groupBudget={home.groupBudget} mySpent={myBudgetSpent} groupSpent={groupBudgetSpent}
          currency={home.currency ?? 'USD'} scopePerson={scopePerson} myName={myName} />

        <View style={s.section}>
          {scopedExpenses.length === 0 ? (
            <View style={s.emptySection}>
              <Text style={s.emptySectionText}>No expenses yet — add the first one below.</Text>
            </View>
          ) : (
            <View style={{ gap: 24 }}>
              {groupedExpenses.map((group) => (
                <View key={group.iso}>
                  <SectionLabel style={{ marginBottom: Spacing.sm }}>{group.label}</SectionLabel>
                  <View style={{ gap: 8 }}>
                    {group.items.map((exp) => (
                      <HomeExpenseRow
                        key={exp.id}
                        exp={exp}
                        catColor={catColorByLabel.get(exp.expenseCategory ?? 'Other')}
                        scopePerson={scopePerson}
                        onDelete={() => { lightHaptic(); deleteWithUndo(exp.id); }}
                        onEdit={() => { selectionHaptic(); setQuickEditExp(exp); }}
                        onOpen={(ref) => {
                          if (activeSwipeable.current && activeSwipeable.current !== ref) activeSwipeable.current.close();
                          activeSwipeable.current = ref;
                        }}
                      />
                    ))}
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={{ height: 8 }} />
      </ScrollView>


      <ShareCodeModal
        visible={shareModal}
        onClose={() => setShareModal(false)}
        title={`Share ${groupLook(homeKind(home)).noun}`}
        code={home.joinCode}
        message={joinInviteMessage('home', home.joinCode ?? '', home.name)}
      />
      <ConfirmModal
        visible={deleteConfirm}
        onClose={() => setDeleteConfirm(false)}
        onConfirm={() => { mediumHaptic(); setDeleteConfirm(false); deleteHome(home.id); router.back(); }}
        title={`Delete ${home.name}?`}
        body={`This will remove the ${groupLook(homeKind(home)).noun} and all its expenses. This cannot be undone.`}
        confirmLabel="Delete"
        confirmVariant="destructive"
      />

      <AddExpenseMenu homeId={home.id} />

      {quickEditExp && (
        <HomeQuickEditModal
          exp={quickEditExp}
          categories={categories}
          onClose={() => setQuickEditExp(null)}
        />
      )}

      {/* Edit home modal */}
      {editVisible && (
        <EditHomeModal
          home={home}
          onClose={() => setEditVisible(false)}
          onSave={(name, emoji, members, startDate, endDate) => {
            updateHome(home.id, name, emoji, members, startDate || undefined, endDate || undefined);
            setEditVisible(false);
          }}
        />
      )}

      <ClaimRatModal kind="home" id={home.id} names={home.members} links={home.personLinks} />

      </PersonLinksProvider>
      {/* Undo after deleting an expense, here or from its edit pop-up. */}
      <UndoDeleteChip />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scrollContent: { paddingBottom: 24 },

  // Total + rat filter (identical to trip/[id].tsx)
  totalBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.screen, paddingTop: 14, paddingBottom: 10 },
  totalBarLabel: { ...Type.fieldLabel, color: C.textSub },
  totalBarAmt: { ...Type.h2, color: C.text, lineHeight: 30 },

  chartSection: { paddingHorizontal: Spacing.screen, paddingTop: 4 },
  noDataNote: { ...Type.note, color: C.textDim, textAlign: 'center', paddingVertical: 16 },

  section: { paddingHorizontal: Spacing.screen, paddingTop: 16 },
  emptySection: { alignItems: 'center', paddingVertical: 40 },
  emptySectionText: { ...Type.note, color: C.textDim, textAlign: 'center' },

  expRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: InputMetrics.height },




  // Modal
  modalSheet: { flexShrink: 1, backgroundColor: C.bg, borderRadius: 20, padding: 20, maxHeight: '88%' },
  modalTitle: { ...Type.h3, color: C.text, marginBottom: 12 },

  // Quick edit modal
  expText: { ...Type.labelMedium, color: C.text },

  // Edit modal
  editInput: { ...Type.bodySmall },


});
