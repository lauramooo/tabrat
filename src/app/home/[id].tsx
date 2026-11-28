import DateTimePicker from '@react-native-community/datetimepicker';
import { PressBtn } from '@/components/PressBtn';
import { CalendarIcon, CheckCircleIcon, ChevronDownCircleIcon, ChevronUpCircleIcon, CloseCircleIcon, MoreIcon, PencilIcon, PlusCircleIcon, PlusIcon, ReopenIcon, SendIcon, SortIcon, TrashIcon } from '@/components/FigmaIcons';
import { ShareCodeModal } from '@/components/ShareCodeModal';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import Svg, { G, Path } from 'react-native-svg';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { GroupHeader, HeaderMonthPicker } from '@/components/GroupHeader';
import { GroupActionsButton, GroupActionsMenu } from '@/components/GroupActionsMenu';
import { takeGroupEditRequest } from '@/utils/pendingGroupEdit';
import { QuickAddBar } from '@/components/QuickAddBar';
import { Button, Card, EmptyHint, EmptyPie, CenteredModal, CircleIconButton, ClosedSettlementRow, ConfirmModal, DatePickerModal, Divider, Dropdown, DropdownRow, EditableTitle, FieldLabel, Input, PayModal, RunningTotalsCard, SectionLabel, PersonReceiptModal, ReceiptPeopleRow, SettleModeBar, SettlementRow, SettleUpShareModal, ModalBackdrop, KeyboardAwareScrollView, MissingPayerNotice } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { PersonChip } from '@/components/PersonChip';
import { InputMetrics } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import { useMyName, sortWithMeFirst } from '@/utils/sortPeople';
import { calculateTripSettlement, fmt, settlementBreakdown, toSettlementTabs, getCurrencySymbol, sanitizeNumberInput } from '@/utils/calculator';
import { getCategoryData } from '@/utils/categoryColors';
import { fmtDate, parseLocalDate } from '@/utils/date';
import { mediumHaptic, selectionHaptic, lightHaptic } from '@/utils/haptics';
import { layoutPieSegments, roundedSegmentPath } from '@/utils/pieLayout';
import { Text, TextInput } from '@/components/design/Text';
import { joinInviteMessage } from '@/utils/joinCode';

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const DEFAULT_HOME_CATEGORIES = [
  'Rent', 'Utilities', 'Groceries', 'Internet', 'Cleaning',
  'Repairs', 'Insurance', 'Subscriptions', 'Household', 'Other',
];

function toISO(d: string): string {
  const m = d.match(/^(\w+)\s+(\d+),\s*(\d+)$/);
  if (!m) return '';
  const months: Record<string, string> = {
    Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
    Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
  };
  return `${m[3]}-${months[m[1]] ?? '01'}-${m[2].padStart(2, '0')}`;
}

function getHomeExpenseDate(r: { date: string; receiptDate?: string }): string {
  if (r.receiptDate) {
    const iso = toISO(r.receiptDate);
    if (iso) return iso;
  }
  const d = new Date(r.date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fromISO(d: string): string {
  if (!d) return '';
  const [y, mo, day] = d.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[parseInt(mo, 10) - 1]} ${parseInt(day, 10)}, ${y}`;
}
function parseDateDisplay(d: string): Date {
  const iso = toISO(d);
  const dt = iso ? new Date(iso + 'T00:00:00') : parseLocalDate(d);
  return isNaN(dt.getTime()) ? new Date() : dt;
}
function isoToDisplay(isoStr: string): string {
  return isoStr ? fmtDate(isoStr) : '';
}

// ── Pie donut (SVG ring, rounded segment caps; exact copy of trip's PieDonut) ──

const PIE_SIZE = 140;
const PIE_RING = 26;
// Small fixed visual gap between segments — kept deliberately tiny so it can't distort how
// big a segment reads relative to its true share of the total.
const PIE_GAP = 3;
// Just enough length that a near-zero category still renders as a visible hairline rather
// than a literal 0-length (invisible) dash — not a "readable minimum," since inflating tiny
// slices misrepresents how small they actually are. Segments are otherwise sized exactly
// proportional to value/total, which is the whole point of the chart.
const PIE_MIN_SWEEP = 3;
// Slight rounding on each segment's 4 corners — purely cosmetic, computed as an actual small
// corner radius on the segment's own shape rather than a stroke line-cap, so it never eats
// into (or extends past) the segment's true angular sweep the way a "round" cap does.
const PIE_CORNER = 4;

function PieDonut({ data, centerText, currency }: {
  data: { value: number; color: string; textColor: string; label: string }[];
  centerText?: string;
  currency?: string;
}) {
  const [tooltip, setTooltip] = useState<{ label: string; value: number; textColor: string } | null>(null);
  const wasLongPress = useRef(false);
  const toggleTooltip = (d: { label: string; value: number; textColor: string }) =>
    setTooltip((prev) => (prev?.label === d.label ? null : { label: d.label, value: d.value, textColor: d.textColor }));
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0 || data.length === 0) return null;
  const radius = (PIE_SIZE - PIE_RING) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = PIE_SIZE / 2;
  // Each segment's length comes straight from its true share of the total — PIE_MIN_SWEEP
  // only keeps a near-zero share from disappearing entirely, it doesn't inflate anything
  // already big enough to see. Positions are laid out slot-by-slot (see pieLayout.ts) rather
  // than by raw cumulative value, because several near-zero categories in a row would
  // otherwise all land at virtually the same angle and stack invisibly on top of each other.
  const segments = layoutPieSegments(data, circumference, PIE_GAP, PIE_MIN_SWEEP);
  const paintOrder = [...segments].sort((a, b) => b.len - a.len);
  const outerR = radius + PIE_RING / 2;
  const innerR = radius - PIE_RING / 2;
  return (
    <View style={{ width: PIE_SIZE, height: PIE_SIZE }}>
      <Svg width={PIE_SIZE} height={PIE_SIZE} viewBox={`0 0 ${PIE_SIZE} ${PIE_SIZE}`}>
        <G transform={`rotate(-90, ${center}, ${center})`}>
          {paintOrder.map((d) => {
            const startAngle = -d.offset / radius;
            const endAngle = (-d.offset + d.len) / radius;
            return (
              <Path
                key={d.label}
                d={roundedSegmentPath(center, center, innerR, outerR, startAngle, endAngle, PIE_CORNER)}
                fill={d.color}
                // react-native-svg's web shapes are plain DOM elements: RN press/responder props
                // aren't valid on them (each logs "Unknown event handler property" and never
                // fires), so web gets a DOM click that toggles the tooltip instead. onPress must
                // be an explicit null there — the web shim otherwise overwrites onClick with it.
                {...(Platform.OS === 'web' ? {
                  onPress: null as any,
                  onClick: () => toggleTooltip(d),
                } : {
                  onPressIn: () => { wasLongPress.current = false; },
                  onPress: () => { lightHaptic(); toggleTooltip(d); },
                  onLongPress: () => { wasLongPress.current = true; lightHaptic(); setTooltip({ label: d.label, value: d.value, textColor: d.textColor }); },
                  onPressOut: () => { if (wasLongPress.current) { setTooltip(null); wasLongPress.current = false; } },
                })}
              />
            );
          })}
        </G>
      </Svg>
      <View style={s.pieCenterOverlay}>
        {tooltip ? (
          <View style={s.pieTooltip}>
            <Text style={[s.pieTooltipAmt, { color: tooltip.textColor }]}>{fmt(tooltip.value, currency)}</Text>
            <Text style={s.pieTooltipLabel} numberOfLines={1}>{tooltip.label}</Text>
          </View>
        ) : centerText ? <Text style={s.pieCenterText}>{centerText}</Text> : null}
      </View>
    </View>
  );
}

// Simple settlement: who owes who based on who paid vs equal shares
function computeSettlement(
  expenses: Array<{ paidByName?: string; personAmounts?: Array<{ name: string; amount: number }>; total: number }>,
  members: string[],
) {
  const balance: Record<string, number> = {};
  members.forEach((m) => (balance[m] = 0));

  for (const exp of expenses) {
    const payer = exp.paidByName;
    if (!payer) continue;
    if (!(payer in balance)) balance[payer] = 0;
    // Payer gets credited total
    balance[payer] += exp.total;
    // Each participant owes their share
    if (exp.personAmounts && exp.personAmounts.length > 0) {
      for (const pa of exp.personAmounts) {
        if (!(pa.name in balance)) balance[pa.name] = 0;
        balance[pa.name] -= pa.amount;
      }
    } else {
      const n = members.length || 1;
      for (const m of members) {
        balance[m] -= exp.total / n;
      }
    }
  }

  // Convert balances to debt pairs
  const settlements: Array<{ from: string; to: string; amount: number }> = [];
  const pos = Object.entries(balance).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
  const neg = Object.entries(balance).filter(([, v]) => v < -0.005).sort((a, b) => a[1] - b[1]);
  let pi = 0; let ni = 0;
  let posArr = pos.map(([k, v]) => ({ name: k, val: v }));
  let negArr = neg.map(([k, v]) => ({ name: k, val: -v }));
  while (pi < posArr.length && ni < negArr.length) {
    const amount = Math.min(posArr[pi].val, negArr[ni].val);
    if (amount > 0.005) settlements.push({ from: negArr[ni].name, to: posArr[pi].name, amount });
    posArr[pi].val -= amount;
    negArr[ni].val -= amount;
    if (posArr[pi].val < 0.005) pi++;
    if (negArr[ni].val < 0.005) ni++;
  }
  return settlements;
}

function HomeDatePickerRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [showNative, setShowNative] = useState(false);
  const [iosDate, setIosDate] = useState(new Date());
  const openPicker = () => { setIosDate(value ? parseDateDisplay(value) : new Date()); setShowNative(true); };
  const onNativeChange = (_: any, date?: Date) => {
    if (Platform.OS === 'android') { setShowNative(false); if (date) onChange(fmtDate(date)); }
    else if (date) setIosDate(date);
  };
  return (
    <>
      {Platform.OS === 'web' ? (
        <View style={[s.editDateBox, { position: 'relative' }]}>
          <CalendarIcon size={15} color={C.text} />
          <Text style={[s.editDateText, !value && { color: C.textDim }]}>{value || label}</Text>
          {createElement('input', {
            type: 'date',
            value: toISO(value),
            onChange: (e: any) => { const v = e.target.value; if (v) onChange(fromISO(v)); },
            style: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0, cursor: 'pointer', border: 'none', outline: 'none' } as any,
          })}
        </View>
      ) : (
        <PressBtn style={s.editDateBox} onPress={openPicker} activeOpacity={0.8}>
          <CalendarIcon size={15} color={C.text} />
          <Text style={[s.editDateText, !value && { color: C.textDim }]}>{value || label}</Text>
          {value ? <PressBtn onPress={() => onChange('')} hitSlop={10}><CloseCircleIcon size={15} color={C.textDim} /></PressBtn> : null}
        </PressBtn>
      )}
      {showNative && Platform.OS === 'android' && <DateTimePicker value={iosDate} mode="date" display="calendar" onChange={onNativeChange} />}
      {Platform.OS === 'ios' && (
        <DatePickerModal
          visible={showNative}
          value={iosDate}
          onChange={(d) => onChange(fmtDate(d))}
          onClose={() => setShowNative(false)}
          title={label}
        />
      )}
    </>
  );
}

function EditHomeModal({
  home,
  onClose,
  onSave,
}: {
  home: { id: string; name: string; emoji: string; members: string[]; createdAt: string; endDate?: string };
  onClose: () => void;
  onSave: (name: string, emoji: string, members: string[], startDate: string, endDate: string) => void;
}) {
  const { history, homeExpenseCategories, addHomeExpenseCategory, updateHomeExpenseCategory, removeHomeExpenseCategory } = useSplitStore();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🏠');
  const [members, setMembers] = useState<string[]>([]);
  const [newMember, setNewMember] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [newCatInput, setNewCatInput] = useState('');
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [catValue, setCatValue] = useState('');
  const [deleteCatConfirm, setDeleteCatConfirm] = useState<string | null>(null);
  const [catAddPressed, setCatAddPressed] = useState(false);

  useEffect(() => {
    setName(home.name ?? '');
    setEmoji(home.emoji ?? '🏠');
    setMembers([...home.members]);
    setNewMember('');
    setStartDate(isoToDisplay(home.createdAt));
    setEndDate(home.endDate ? isoToDisplay(home.endDate) : '');
    setNewCatInput(''); setEditingCat(null);
  }, []);

  const addMember = () => {
    const t = newMember.trim();
    if (t && !members.includes(t)) { lightHaptic(); setMembers((p) => [...p, t]); }
    setNewMember('');
  };

  const commitCatEdit = () => {
    const oldCat = editingCat;
    const trimmed = catValue.trim();
    setEditingCat(null);
    if (!oldCat) return;
    if (trimmed && trimmed !== oldCat) updateHomeExpenseCategory(oldCat, trimmed);
  };

  const requestDeleteCategory = (cat: string) => {
    const inUse = history.some((r) => r.homeId === home.id && r.expenseCategory === cat);
    if (inUse) { setDeleteCatConfirm(cat); return; }
    lightHaptic();
    removeHomeExpenseCategory(cat);
  };
  const deleteCatCount = deleteCatConfirm
    ? history.filter((r) => r.homeId === home.id && r.expenseCategory === deleteCatConfirm).length
    : 0;

  return (
    <>
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <ModalBackdrop style={s.modalBackdrop} onPress={onClose}>
        <Pressable style={s.modalSheet} onPress={() => {}}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 }}>
            <EditableTitle value={name} onChangeText={setName} placeholder="Home name" fallback="Home" />
            <CircleIconButton variant="close" size={20} color={C.text} onPress={onClose} />
          </View>
          <KeyboardAwareScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

            <FieldLabel style={{ marginBottom: 6 }}>DATES</FieldLabel>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
              <HomeDatePickerRow label="Start" value={startDate} onChange={setStartDate} />
              <Text style={{ color: C.textDim, ...Type.labelMedium }}>–</Text>
              <HomeDatePickerRow label="End" value={endDate} onChange={setEndDate} />
            </View>

            <FieldLabel style={{ marginBottom: 6 }}>MEMBERS</FieldLabel>
            {members.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                {members.map((m, i) => (
                  <PersonChip
                    key={m}
                    name={m}
                    index={i}
                    selected
                    removable
                    onPress={() => { lightHaptic(); setMembers((p) => p.filter((x) => x !== m)); }}
                  />
                ))}
              </View>
            )}
            <Card row={false} padding={0} radius={10} style={{ overflow: 'hidden', marginBottom: 16 }}>
              <View style={s.friendAddRow}>
                <TextInput
                  style={[s.friendAddInput, { outlineWidth: 0 } as any]}
                  value={newMember} onChangeText={setNewMember}
                  placeholder="Add a member" placeholderTextColor={C.textDim}
                  onSubmitEditing={addMember} returnKeyType="done"
                />
                {newMember.trim() ? (
                  <PressBtn onPress={addMember} hitSlop={8} activeOpacity={0.7}>
                    <PlusCircleIcon color={C.primary} size={15} strokeWidth={1.8} />
                  </PressBtn>
                ) : null}
              </View>
            </Card>

            <FieldLabel style={{ marginBottom: 6 }}>CATEGORIES</FieldLabel>
            <Card row={false} padding={0} radius={10} style={{ marginBottom: 16 }}>
              {homeExpenseCategories.map((cat, i) => {
                const isEditing = editingCat === cat;
                const renameCount = isEditing ? history.filter((r) => r.expenseCategory === cat).length : 0;
                return (
                  <View key={cat}>
                    {i > 0 && <Divider />}
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, gap: 8 }}>
                      {isEditing ? (
                        <Input
                          style={[s.editInput, { flex: 1, outlineWidth: 0 } as any]}
                          value={catValue}
                          onChangeText={setCatValue}
                          autoFocus
                          selectTextOnFocus
                          returnKeyType="done"
                          onSubmitEditing={commitCatEdit}
                          onBlur={commitCatEdit}
                        />
                      ) : (
                        <Text style={[s.friendListName, { flex: 1 }]}>{cat}</Text>
                      )}
                      <PressBtn onPress={() => { setCatValue(cat); setEditingCat(cat); }} hitSlop={8}>
                        <PencilIcon color={C.text} size={16} />
                      </PressBtn>
                      <PressBtn onPress={() => requestDeleteCategory(cat)} hitSlop={8}>
                        <CloseCircleIcon color={C.text} size={18} filled fillColor={C.error} />
                      </PressBtn>
                    </View>
                    {isEditing && renameCount > 0 && (
                      <Text style={{ ...Type.cardDesc, color: C.textSub, lineHeight: 16, paddingHorizontal: 14, paddingBottom: 10 }}>
                        Editing this category will apply the change to all expenses with this category ({renameCount} expense{renameCount !== 1 ? 's' : ''}).
                      </Text>
                    )}
                  </View>
                );
              })}
              {homeExpenseCategories.length > 0 && <Divider />}
              <View style={s.friendAddRow}>
                <TextInput
                  style={[s.friendAddInput, { outlineWidth: 0 } as any]}
                  value={newCatInput} onChangeText={setNewCatInput}
                  placeholder="Add category…" placeholderTextColor={C.textDim}
                  onSubmitEditing={() => { const t = newCatInput.trim(); if (t) { addHomeExpenseCategory(t); setNewCatInput(''); } }}
                  returnKeyType="done"
                />
                {newCatInput.trim() ? (
                  <PressBtn
                    onPress={() => { const t = newCatInput.trim(); if (t) { addHomeExpenseCategory(t); setNewCatInput(''); } }}
                    onPressIn={() => setCatAddPressed(true)}
                    onPressOut={() => setCatAddPressed(false)}
                    hitSlop={8}
                    noShadow
                  >
                    <PlusCircleIcon color={C.text} size={15} filled={catAddPressed} />
                  </PressBtn>
                ) : null}
              </View>
            </Card>

            <View style={{ height: 4 }} />
          </KeyboardAwareScrollView>
          <View style={{ flexDirection: 'row', gap: 10, paddingTop: 8, justifyContent: 'flex-end' }}>
            <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
            <Button variant="primary" size="small" label="Save"
              onPress={() => { if (!name.trim()) return; mediumHaptic(); onSave(name.trim(), emoji, members, toISO(startDate), endDate ? toISO(endDate) : ''); onClose(); }}
            />
          </View>
        </Pressable>
      </ModalBackdrop>
    </Modal>
    <ConfirmModal
      visible={!!deleteCatConfirm}
      onClose={() => setDeleteCatConfirm(null)}
      onConfirm={() => {
        if (!deleteCatConfirm) return;
        mediumHaptic();
        removeHomeExpenseCategory(deleteCatConfirm);
        setDeleteCatConfirm(null);
      }}
      title="Delete category?"
      body={`This category is used on ${deleteCatCount} expense${deleteCatCount !== 1 ? 's' : ''} in this home. Deleting it won't remove those expenses.`}
      confirmLabel="Delete"
      confirmVariant="destructive"
    />
    </>
  );
}

export default function HomeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const myName = useMyName();
  const insets = useSafeAreaInsets();
  // The actions menu renders in a full-screen Modal, ignoring the header's own layout — position
  // it using the safe-area inset plus the standard native header content height so it lands just
  // under the header button regardless of device, matching BillHeader's actions menu.
  const { homes, history, homePayments, settleMode, setSettleMode, deleteHome, closeHome, reopenHome, updateHome, addHomePayment, removeHomePaymentsFor, saveHomeExpenseDirectly } = useSplitStore();

  const home = homes.find((h) => h.id === id);
  const [actionsModal, setActionsModal] = useState(false);
  // Edit picked from the Expenses tab's ⋮ menu lands back here with the edit form open.
  useFocusEffect(useCallback(() => { if (takeGroupEditRequest(id!)) setEditVisible(true); }, [id]));
  const [shareModal, setShareModal] = useState(false);
  const [settleShareVisible, setSettleShareVisible] = useState(false);
  const [receiptPerson, setReceiptPerson] = useState<string | null>(null);
  const [editVisible, setEditVisible] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [payModal, setPayModal] = useState<{ from: string; to: string; amount: number } | null>(null);
  const [reopenConfirm, setReopenConfirm] = useState<{ from: string; to: string } | null>(null);
  const [totalsExpanded, setTotalsExpanded] = useState(false);
  const [sortDesc, setSortDesc] = useState(true);
  const activeSwipeable = useRef<Swipeable | null>(null);

  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0-based
  const [scopePerson, setScopePerson] = useState('');
  const [scopeDropOpen, setScopeDropOpen] = useState(false);
  const [scopeDropPos, setScopeDropPos] = useState<{ top: number; right: number } | null>(null);
  const scopeBtnRef = useRef<View>(null);

  const homeExpenses = useMemo(() =>
    history.filter((r) => r.homeId === id).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [history, id],
  );

  const monthExpenses = useMemo(() =>
    homeExpenses.filter((r) => {
      const iso = getHomeExpenseDate(r);
      const [y, mo] = iso.split('-').map(Number);
      return y === viewYear && mo - 1 === viewMonth;
    }),
    [homeExpenses, viewYear, viewMonth],
  );

  const personTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const exp of monthExpenses) {
      if (exp.personAmounts && exp.personAmounts.length > 0) {
        for (const pa of exp.personAmounts) {
          totals[pa.name] = (totals[pa.name] ?? 0) + pa.amount;
        }
      }
    }
    return Object.entries(totals)
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [monthExpenses]);

  const { catData, catTotal } = useMemo(() => getCategoryData(monthExpenses, scopePerson), [monthExpenses, scopePerson]);

  const myHomePayments = useMemo(() =>
    (homePayments ?? []).filter((p) => {
      if (p.homeId !== id) return false;
      const d = new Date(p.date);
      return d.getFullYear() === viewYear && d.getMonth() === viewMonth;
    }),
    [homePayments, id, viewYear, viewMonth],
  );

  const settlementInput = useMemo(() => [
    ...toSettlementTabs(monthExpenses),
    ...myHomePayments.map((p) => ({
      paidByName: p.from,
      personAmounts: [{ name: p.to, amount: p.amount }],
    })),
  ], [monthExpenses, myHomePayments]);

  const settlements = useMemo(() =>
    calculateTripSettlement(settlementInput, settleMode),
    [settlementInput, settleMode],
  );

  const visibleSettlement = useMemo(() =>
    scopePerson ? settlements.filter((t) => t.from === scopePerson || t.to === scopePerson) : settlements,
    [settlements, scopePerson],
  );

  // Debts fully covered by recorded payments and no longer active in the (payment-netted)
  // `settlements` above — i.e. actually closed. Computed against the payment-less base
  // settlement so a pair's "original amount owed" stays stable. Same pattern as trip/[id].tsx.
  const baseSettlement = useMemo(() => calculateTripSettlement(
    toSettlementTabs(monthExpenses),
    settleMode,
  ), [monthExpenses, settleMode]);
  const closedSettlement = useMemo(() => {
    const activeKeys = new Set(settlements.map((t) => `${t.from}→${t.to}`));
    return baseSettlement
      .map((t) => ({
        ...t,
        paid: myHomePayments.filter((p) => p.from === t.from && p.to === t.to).reduce((sum, p) => sum + p.amount, 0),
      }))
      .filter((t) => t.paid >= t.amount - 0.005 && !activeKeys.has(`${t.from}→${t.to}`));
  }, [baseSettlement, settlements, myHomePayments]);
  const visibleClosedSettlement = useMemo(() =>
    scopePerson ? closedSettlement.filter((t) => t.from === scopePerson || t.to === scopePerson) : closedSettlement,
    [closedSettlement, scopePerson],
  );

  const prevMonth = () => {
    if (viewMonth === 0) { setViewYear((y) => y - 1); setViewMonth(11); }
    else setViewMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewYear((y) => y + 1); setViewMonth(0); }
    else setViewMonth((m) => m + 1);
  };
  const isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth();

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

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{
        headerTitleAlign: 'center',
        headerTransparent: false,
        headerStyle: { backgroundColor: C.bg },
        // Clears any static `title` this route might inherit — headerTitle:()=>null alone
        // doesn't suppress that string, so it would show stacked with the title row below.
        title: '',
        headerTitle: () => null,
        // back() (not a hardcoded replace to the homes list) so this returns to wherever the
        // home was actually opened from — Feed or Homes — instead of always landing on Homes
        // regardless of origin. Both screens reach this route via push, so history is intact.
        headerLeft: () => (
          <CircleIconButton variant="back" size={28} color={C.primary} onPress={() => router.back()} style={{ paddingHorizontal: 12 }} />
        ),
        headerRight: () => <GroupActionsButton onPress={() => setActionsModal(true)} />,
      }} />
      <GroupHeader
        name={home.name}
        subtitle={<HeaderMonthPicker label={`${MONTH_NAMES[viewMonth]} ${viewYear}`} onPrev={prevMonth} onNext={nextMonth} nextDisabled={isCurrentMonth} />}
        people={homePeople}
        active="dashboard"
        onSelectTab={() => { selectionHaptic(); router.push({ pathname: '/home/expenses' as any, params: { homeId: id! } }); }}
      />

      {/* ── Total + person scope dropdown (fixed, above scroll) ── */}
        <View style={s.totalBar}>
          <View>
            <Text style={s.totalBarLabel}>TOTAL</Text>
            <Text style={s.totalBarAmt}>{getCurrencySymbol('USD')}{Math.round(catTotal)}</Text>
          </View>
          <PressBtn
            ref={scopeBtnRef}
            style={s.scopeDrop}
            onPress={() => {
              selectionHaptic();
              if (scopeBtnRef.current) {
                scopeBtnRef.current.measureInWindow((x, y, w, h) => {
                  const sw = Dimensions.get('window').width;
                  setScopeDropPos({ top: y + h + 4, right: sw - x - w });
                  setScopeDropOpen(true);
                });
              } else {
                setScopeDropOpen((o) => !o);
              }
            }}
            activeOpacity={0.8}
          >
            <Text style={s.scopeDropText}>
              {scopePerson ? (scopePerson === myName ? `${scopePerson} (me)` : scopePerson) : 'Everyone'}
            </Text>
            {scopeDropOpen
              ? <ChevronUpCircleIcon color={C.text} size={15} />
              : <ChevronDownCircleIcon color={C.text} size={15} />}
          </PressBtn>
        </View>
      <Dropdown visible={scopeDropOpen} position={scopeDropPos} onClose={() => setScopeDropOpen(false)} style={{ minWidth: 190 }}>
        {([
          { label: 'Everyone', value: '' },
          ...(myName ? [{ label: `${myName} (me)`, value: myName }] : []),
          ...homePeople.filter((n) => n !== myName).map((n) => ({ label: n, value: n })),
        ] as { label: string; value: string }[]).map((opt, i) => (
          <DropdownRow
            key={opt.value || '__everyone'}
            onPress={() => { selectionHaptic(); setScopePerson(opt.value); setScopeDropOpen(false); }}
            divider={i > 0}
            trailing={scopePerson === opt.value ? <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} /> : undefined}
          >
            <Text style={[s.scopeDropItemText, scopePerson === opt.value && { color: C.primary }]}>{opt.label}</Text>
          </DropdownRow>
        ))}
      </Dropdown>

      <ScrollView contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator={false}>

        {/* ── Dashboard ── */}
        <>
            {/* Spending by category pie chart */}
            {monthExpenses.length > 0 && (
              <View style={[s.section, { paddingTop: 4 }]}>
                <View style={s.pieSection}>
                  {catData.length === 0 ? (
                    <Text style={s.noDataNote}>No expense data yet.</Text>
                  ) : (
                    <View style={s.pieRow}>
                      <PieDonut data={catData} centerText={fmt(catTotal)} />
                      <View style={s.pieLegend}>
                        {catData.map(({ label, value, color, textColor }) => (
                          <View key={label} style={s.legendRow}>
                            <View style={[s.legendDot, { backgroundColor: color }]} />
                            <Text style={[s.legendAmt, { color: textColor }]} numberOfLines={1}>{fmt(value)}</Text>
                            <Text style={[s.legendLabel, { color: textColor }]} numberOfLines={1}>{label}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </View>
              </View>
            )}

            {/* Empty month: each section's heading with a hint of what will show up there */}
            {monthExpenses.length === 0 && (
              <View style={[s.section, { paddingTop: 4 }]}>
                <EmptyPie size={PIE_SIZE} ring={PIE_RING} centerText={`${getCurrencySymbol('USD')}0`} text="Add expenses to see where the money goes." />
              </View>
            )}
            {monthExpenses.length === 0 && visibleSettlement.length === 0 && (
              <View style={s.section}>
                <SectionLabel style={{ marginBottom: 8 }}>WHO OWES WHO</SectionLabel>
                <EmptyHint text="Nothing here yet" />
              </View>
            )}

            <MissingPayerNotice
              expenses={monthExpenses.filter((e) => !e.paidByName)}
              onOpen={(e) => { useSplitStore.getState().loadSplit(e, true); router.push('/summary'); }}
            />

            {/* WHO OWES WHO */}
            {visibleSettlement.length > 0 && (
              <View style={s.section}>
                <SectionLabel style={{ marginBottom: 8 }}>WHO OWES WHO</SectionLabel>
                <SettleModeBar mode={settleMode} onModeChange={setSettleMode} onShare={() => setSettleShareVisible(true)} />
                <View style={{ gap: 8 }}>
                  {visibleSettlement.map((txn, i) => {
                    const fromIdx = homePeople.indexOf(txn.from);
                    const avatarIdx = fromIdx >= 0 ? fromIdx : i;
                    const paidSoFar = myHomePayments
                      .filter((p) => p.from === txn.from && p.to === txn.to)
                      .reduce((sum, p) => sum + p.amount, 0);
                    return (
                      <SettlementRow
                        key={i}
                        txn={txn}
                        avatarIdx={avatarIdx}
                        scopePerson={scopePerson}
                        myName={myName}
                        paidSoFar={paidSoFar}
                        onPress={() => { selectionHaptic(); setPayModal({ from: txn.from, to: txn.to, amount: txn.amount }); }}
                        onMarkPaid={() => { selectionHaptic(); addHomePayment(home.id, txn.from, txn.to, txn.amount); }}
                        onSwipeOpen={(ref) => {
                          if (activeSwipeable.current && activeSwipeable.current !== ref) activeSwipeable.current.close();
                          activeSwipeable.current = ref;
                        }}
                      />
                    );
                  })}
                </View>
              </View>
            )}

            {/* PAID / closed debts */}
            {visibleClosedSettlement.length > 0 && (
              <View style={s.section}>
                <SectionLabel style={{ marginBottom: 8 }}>PAID</SectionLabel>
                <View style={{ gap: 8 }}>
                  {visibleClosedSettlement.map((txn, i) => {
                    const fromIdx = homePeople.indexOf(txn.from);
                    const avatarIdx = fromIdx >= 0 ? fromIdx : i;
                    return (
                      <ClosedSettlementRow
                        key={i}
                        txn={txn}
                        avatarIdx={avatarIdx}
                        scopePerson={scopePerson}
                        myName={myName}
                        onReopen={() => { selectionHaptic(); setReopenConfirm({ from: txn.from, to: txn.to }); }}
                        onSwipeOpen={(ref) => {
                          if (activeSwipeable.current && activeSwipeable.current !== ref) activeSwipeable.current.close();
                          activeSwipeable.current = ref;
                        }}
                      />
                    );
                  })}
                </View>
              </View>
            )}

            {monthExpenses.length > 0 && visibleSettlement.length === 0 && (
              <View style={s.section}>
                <Card row={false} padding={0} radius={14} style={{ overflow: 'hidden' }}>
                  <View style={s.settleCard}>
                    <CheckCircleIcon color={C.success} size={16} />
                    <Text style={[s.settleOwes, { color: C.success, marginLeft: 4 }]}>All settled up for {MONTH_NAMES[viewMonth]}!</Text>
                  </View>
                </Card>
              </View>
            )}
            {/* Only when an expense really has no payer — a one-person trip (or everyone even) has no debts either. */}
            {monthExpenses.length > 0 && visibleSettlement.length === 0 && monthExpenses.some((t) => !t.paidByName && !t.paidById) && (
              <Text style={s.noSettlementNote}>Set a payer on each expense to see who owes who.</Text>
            )}

            {/* Receipts — each person's share, what they paid, and who to Zelle */}
            {monthExpenses.length > 0 && (
              <View style={s.section}>
                <SectionLabel style={{ marginBottom: 8 }}>RECEIPTS</SectionLabel>
                <ReceiptPeopleRow people={homePeople} onPick={setReceiptPerson} />
              </View>
            )}

            {personTotals.length === 0 && (
              <View style={s.section}>
                <SectionLabel style={{ marginBottom: 8 }}>RUNNING TOTALS</SectionLabel>
                <EmptyHint text="Nothing here yet" />
              </View>
            )}

            {/* Running totals per person */}
            {personTotals.length > 0 && (
              <View style={s.section}>
                <PressBtn style={s.sectionHeaderRow} onPress={() => { selectionHaptic(); setTotalsExpanded((e) => !e); }} activeOpacity={1} noShadow>
                  <SectionLabel style={{ marginBottom: 0 }}>RUNNING TOTALS</SectionLabel>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <PressBtn onPress={(e) => { e.stopPropagation(); selectionHaptic(); setSortDesc((d) => !d); }} hitSlop={8} activeOpacity={1} noShadow>
                      <View style={sortDesc ? { transform: [{ rotate: '180deg' }] } : undefined}>
                        <SortIcon size={12} color={C.textDim} />
                      </View>
                    </PressBtn>
                    {totalsExpanded
                      ? <ChevronUpCircleIcon color={C.text} size={15} />
                      : <ChevronDownCircleIcon color={C.text} size={15} />}
                  </View>
                </PressBtn>
                {totalsExpanded && (
                  <RunningTotalsCard
                    people={[...personTotals].sort((a, b) => sortDesc ? b.amount - a.amount : a.amount - b.amount)}
                    onPressPerson={(name) => { selectionHaptic(); setReceiptPerson(name); }}
                  />
                )}
              </View>
            )}

        </>

        <View style={{ height: 8 }} />
      </ScrollView>

      <QuickAddBar
        people={homePeople}
        myName={myName}
        currency="USD"
        onSave={({ name, amount, payer }) => saveHomeExpenseDirectly({
          name,
          receiptDate: fmtDate(new Date()),
          category: null,
          amount,
          participants: home.members,
          paidByName: payer,
          homeId: home.id,
        })}
        addLabel="Add expense"
        // Adding lives on the Expenses tab, so this opens it with the add sheet up.
        onAdd={() => { selectionHaptic(); router.push({ pathname: '/home/expenses' as any, params: { homeId: id!, openAdd: 'true' } }); }}
        footerStyle={s.footer}
      />

      {receiptPerson && (
        <PersonReceiptModal
          title={home.name}
          subtitle={`${MONTH_NAMES[viewMonth]} ${viewYear}`}
          people={homePeople}
          records={[...monthExpenses].reverse()}
          payments={myHomePayments}
          settlements={settlements}
          initialPerson={receiptPerson}
          onClose={() => setReceiptPerson(null)}
        />
      )}
      {settleShareVisible && (
        <SettleUpShareModal
          title={home.name}
          subtitle={`${MONTH_NAMES[viewMonth]} ${viewYear}`}
          people={homePeople}
          settlements={{ simple: calculateTripSettlement(settlementInput, 'simple'), fewer: calculateTripSettlement(settlementInput, 'fewer') }}
          initialMode={settleMode}
          onClose={() => setSettleShareVisible(false)}
        />
      )}
      {payModal && (
        <PayModal
          from={payModal.from} to={payModal.to} maxAmount={payModal.amount}
          breakdown={settleMode === 'simple' ? settlementBreakdown(toSettlementTabs(monthExpenses), payModal.from, payModal.to) : undefined}
          paymentHistory={homePayments
            .filter((p) => p.homeId === home.id && p.from === payModal.from && p.to === payModal.to)
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((p) => ({ amount: p.amount, date: p.date }))}
          onClose={() => setPayModal(null)}
          onConfirm={(amount) => { mediumHaptic(); addHomePayment(home.id, payModal.from, payModal.to, amount); setPayModal(null); }}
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

      {/* Actions modal */}
      <GroupActionsMenu
        visible={actionsModal}
        onDismiss={() => setActionsModal(false)}
        closeLabel="Close home"
        closed={home.status === 'closed'}
        onEdit={() => setEditVisible(true)}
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
        onConfirm={() => { mediumHaptic(); deleteHome(home.id); router.back(); }}
        title={`Delete ${home.name}?`}
        body="This will remove the home and all its expenses. This cannot be undone."
        confirmLabel="Delete"
        confirmVariant="destructive"
      />

      <ConfirmModal
        visible={!!reopenConfirm}
        onClose={() => setReopenConfirm(null)}
        onConfirm={() => {
          if (!reopenConfirm) return;
          selectionHaptic();
          removeHomePaymentsFor(home.id, reopenConfirm.from, reopenConfirm.to);
          setReopenConfirm(null);
        }}
        title="Reopen?"
        body="This will move it back to who owes who so you can continue tracking."
        confirmLabel="Reopen"
        confirmIcon={<ReopenIcon size={16} color={C.text} />}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },

  // Header (matches trip/[id].tsx)

  scrollContent: { paddingBottom: 24 },


  // Total + person scope dropdown (identical to trip/[id].tsx)
  totalBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  totalBarLabel: { ...Type.fieldLabel, color: C.textSub },
  totalBarAmt: { ...Type.h2, color: C.text, lineHeight: 30 },
  scopeDrop: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: C.card, borderWidth: 1, borderColor: C.border },
  scopeDropText: { ...Type.pillLabel, color: C.text },
  scopeDropItemText: { ...Type.labelMedium, color: C.text },

  section: { paddingHorizontal: 16, paddingTop: 16 },

  // Pie chart
  pieSection: { padding: 12 },
  pieRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20 },
  pieLegend: { width: 150, gap: 3 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  legendLabel: { flex: 1, fontFamily: 'Poppins_500Medium', fontSize: 11, color: C.text },
  legendAmt: { ...Type.cardTitle, color: C.text, width: 62 },
  pieCenterText: { fontFamily: 'Poppins_900Black', fontSize: 12, color: C.text, textAlign: 'center' },
  // pointerEvents must live in a StyleSheet: react-native-web drops it from an inline style object,
  // and this overlay then swallowed every tap meant for the pie slices underneath.
  pieCenterOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', pointerEvents: 'none' },
  pieTooltip: { alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, boxShadow: '0px 3px 8px rgba(0,0,0,0.15)', elevation: 5 },
  pieTooltipAmt: { fontFamily: 'Poppins_900Black', fontSize: 13 },
  pieTooltipLabel: { fontFamily: 'Poppins_500Medium', fontSize: 10, color: C.textSub, maxWidth: 80 },
  noDataNote: { ...Type.note, color: C.textDim, textAlign: 'center', paddingVertical: 16 },

  // Settlement cards (matches trip/[id].tsx)
  settleCard: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, gap: 8 },
  settleOwes: { fontFamily: 'Poppins_500Medium', fontSize: 12, color: C.text },

  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  noSettlementNote: { ...Type.note, color: C.textDim, textAlign: 'center', marginTop: 12, marginHorizontal: 16 },

  footer: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.border },

  // Modal
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  modalSheet: { flexShrink: 1, backgroundColor: C.bg, borderRadius: 20, padding: 20, maxHeight: '88%' },
  modalTitle: { ...Type.h2, color: C.text, marginBottom: 12 },

  // Edit modal — mirrors trip/[id].tsx exactly
  editDateBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: InputMetrics.radius, height: InputMetrics.height, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14 },
  editDateText: { flex: 1, ...Type.labelMedium, color: C.text },
  friendAddRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, height: InputMetrics.height, gap: 10 },
  friendAddInput: { flex: 1, minWidth: 0, ...Type.bodySmall, color: C.text },
  friendListName: { flex: 1, ...Type.labelMedium, color: C.text },
  editInput: { ...Type.labelMedium },

  // Actions modal (matches trip/[id].tsx)
});
