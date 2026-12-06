import { PressBtn } from '@/components/PressBtn';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, CenteredModal, ConfirmModal, DateRangeField, Dropdown, DropdownRow, FieldLabel, GiftPicker, Input, KeyboardAwareScrollView } from '@/components/design';
import { BillTypeIcon, ExpenseIcon, LinkIcon, ReceiptIcon, CameraIcon, CheckCircleIcon, ChevronDownCircleIcon, ChevronUpCircleIcon, CloseCircleIcon, PencilIcon, PlusCircleIcon, SearchIcon, TrashIcon, XMarkIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { TitleBar } from '@/components/FlowSteps';
import { BillCard } from '@/components/BillCard';
import { PersonChip } from '@/components/PersonChip';
import { InputMetrics } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import { useMyName, sortWithMeFirst, billFitsGroup } from '@/utils/sortPeople';
import { fmt, currencyLabel, getCurrencySymbol, sanitizeNumberInput, splitWithGifts } from '@/utils/calculator';
import { fmtDate, parseLocalDate } from '@/utils/date';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { convertToBase, getExchangeRates } from '@/utils/currency';
import type { SplitRecord } from '@/types';
import { useMyBalances } from '@/utils/useMyBalances';
import { applyTextShortcuts } from '@/utils/text';
import { Text, TextInput } from '@/components/design/Text';

// -- Category rename modal -----------------------------------------------------

function CategoryRenameModal({ cat, onClose }: { cat: string | null; onClose: () => void }) {
  const { history, updateExpenseCategory } = useSplitStore();
  const [value, setValue] = useState('');

  useEffect(() => { if (cat) setValue(cat); }, [cat]);

  const count = cat ? history.filter((r) => r.expenseCategory === cat).length : 0;

  const handleSave = () => {
    const trimmed = value.trim();
    if (!trimmed || !cat) { onClose(); return; }
    if (trimmed !== cat) updateExpenseCategory(cat, trimmed);
    onClose();
  };

  return (
    <CenteredModal visible={!!cat} onClose={onClose} title={<Text style={s.modalTitle}>Rename category</Text>}>
      <Input
        style={[s.catEditInput, { outlineWidth: 0, marginBottom: 12 } as any]}
        value={value}
        onChangeText={setValue}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={handleSave}
        selectTextOnFocus
      />
      {count > 0 && (
        <Text style={s.renameNote}>
          Editing this category will apply the change to all expenses with this category ({count} expense{count !== 1 ? 's' : ''}).
        </Text>
      )}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16, justifyContent: 'flex-end' }}>
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label="Save" onPress={handleSave} />
      </View>
    </CenteredModal>
  );
}

// -- Main screen ---------------------------------------------------------------

type Mode = 'expense' | 'bill' | 'link';
const MODES = [
  { key: 'expense', label: 'Expense', Icon: ExpenseIcon, size: 13 },
  { key: 'bill', label: 'Bill', Icon: BillTypeIcon, size: 13 },
  { key: 'link', label: 'Link bill', Icon: LinkIcon, size: 13 },
] as const;

// Adding to a trip or a home: a page laid out like a bill, with the ways to add across the top — a
// single expense (this form), a bill to scan, or one already split to link. A trip's expenses are
// also edited here.
export default function GroupExpenseScreen() {
  const { tripId, homeId, expenseId } = useLocalSearchParams<{ tripId?: string; homeId?: string; expenseId?: string }>();
  const router = useRouter();
  const {
    trips, homes, history, saveTripExpenseDirectly, saveHomeExpenseDirectly, deleteHistory, startTripEntry, startHomeEntry,
    linkTabToTrip, linkTabToHome, tripViewCurrency, defaultCurrency,
    expenseCategories: tripCategories, addExpenseCategory: addTripCategory, removeExpenseCategory: removeTripCategory,
    homeExpenseCategories, addHomeExpenseCategory, removeHomeExpenseCategory,
  } = useSplitStore();
  const expenseCategories = homeId ? homeExpenseCategories : tripCategories;
  const addExpenseCategory = homeId ? addHomeExpenseCategory : addTripCategory;
  const removeExpenseCategory = homeId ? removeHomeExpenseCategory : removeTripCategory;
  const { bills: billBalances } = useMyBalances();
  const [mode, setMode] = useState<Mode>('expense');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const myName = useMyName();
  const trip = trips.find((t) => t.id === tripId);
  const home = homes.find((h) => h.id === homeId);
  const tripPeople = sortWithMeFirst(trip?.people ?? home?.members ?? [], myName);
  const tripCurrencies = home ? [home.currency ?? 'USD']
    : trip?.currencies ?? (trip?.currency ? [trip.currency] : [defaultCurrency]);

  // The currency the trip is being viewed in, else the user's own if the trip has it, else its first.
  const initialCurrency = [tripViewCurrency[tripId ?? ''], defaultCurrency].find((c) => tripCurrencies.includes(c))
    ?? tripCurrencies[0] ?? defaultCurrency;

  // Standalone bills that can be linked in. For a trip, only those where everyone on the bill is on
  // it — anyone else would show up in who owes who as a stranger to the trip.
  const linkable = history
    .filter((r) => (home ? !r.homeId && !r.tripId : billFitsGroup(r, trip?.people ?? [])))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const today = fmtDate(new Date());

  const [expenseName, setExpenseName] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [catFilter, setCatFilter] = useState('');
  const [catFilterFocused, setCatFilterFocused] = useState(false);
  // Where the category list opens: right under the category row, as wide as it, so it stays inside the modal.
  const [catDropPos, setCatDropPos] = useState<{ top: number; left: number; width: number }>({ top: 0, left: 0, width: 0 });
  const [renamingCat, setRenamingCat] = useState<string | null>(null);
  const catCardRef = useRef<View>(null);
  const [expenseCurrency, setExpenseCurrency] = useState<string>(initialCurrency);
  const [expCurrencyOpen, setExpCurrencyOpen] = useState(false);
  const [expCurrencyDropPos, setExpCurrencyDropPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const expCurrencyBtnRef = useRef<View>(null);
  const [amountText, setAmountText] = useState('');
  const [amountFocused, setAmountFocused] = useState(false);
  const [participants, setParticipants] = useState<string[]>(tripPeople);
  const [paidByName, setPaidByName] = useState<string | null>(tripPeople[0] ?? null);
  // Gift split: `covered` participants owe nothing; `coveredBy` split their shares.
  const [covered, setCovered] = useState<string[]>([]);
  const [coveredBy, setCoveredBy] = useState<string[]>([]);
  const [receiptUri, setReceiptUri] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!expenseId) return;
    const record = history.find((r) => r.id === expenseId);
    if (!record) return;
    setExpenseName(record.restaurantName ?? '');
    setStartDate(record.receiptDate ?? today);
    setEndDate(record.receiptEndDate ?? '');
    setCategory(record.expenseCategory ?? null);
    // Rounded to cents — a total summed from shares can carry float noise (87.30000000000001).
    setAmountText(record.total > 0 ? String(Math.round(record.total * 100) / 100) : '');
    setParticipants(record.people);
    setPaidByName(record.paidByName ?? null);
    setCovered(record.coveredPeople ?? []);
    setCoveredBy(record.coveredBy ?? []);
    if (record.currency) setExpenseCurrency(record.currency);
    setReceiptUri(record.imageUri);
  }, []);

  const pickReceiptImage = async (fromCamera: boolean) => {
    lightHaptic();
    if (fromCamera) {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') return;
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (!result.canceled && result.assets[0]) setReceiptUri(result.assets[0].uri);
  };

  const handleAttachReceipt = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Cancel', 'Take Photo', 'Choose from Library'], cancelButtonIndex: 0 },
        (idx) => {
          if (idx === 1) pickReceiptImage(true);
          else if (idx === 2) pickReceiptImage(false);
        },
      );
    } else if (Platform.OS === 'android') {
      Alert.alert('Attach receipt', undefined, [
        { text: 'Take Photo', onPress: () => pickReceiptImage(true) },
        { text: 'Choose from Library', onPress: () => pickReceiptImage(false) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    } else {
      pickReceiptImage(false);
    }
  };

  const amount = parseFloat(amountText) || 0;

  // Per-day / per-person calculation
  const dayCount = (() => {
    if (!endDate) return 0;
    const st = parseLocalDate(startDate);
    const en = parseLocalDate(endDate);
    if (isNaN(st.getTime()) || isNaN(en.getTime())) return 0;
    const diff = Math.round((en.getTime() - st.getTime()) / 86400000) + 1;
    return diff > 1 ? diff : 0;
  })();
  const perDay = dayCount > 0 && amount > 0 ? amount / dayCount : 0;
  const perPersonPerDay = dayCount > 0 && amount > 0 && participants.length > 0
    ? amount / (dayCount * participants.length) : 0;

  const filteredCats = catFilter.trim()
    ? expenseCategories.filter((c) => c.toLowerCase().includes(catFilter.toLowerCase()))
    : expenseCategories;

  const handleCatSubmit = () => {
    const t = catFilter.trim(); if (!t) return;
    const existing = expenseCategories.find((c) => c.toLowerCase() === t.toLowerCase());
    setCategory(existing ?? t);
    if (!existing) addExpenseCategory(t);
    setCatOpen(false); setCatFilter('');
  };

  const toggleParticipant = (name: string) => {
    selectionHaptic();
    // paidByName is intentionally independent of participants — someone can pay without
    // splitting the cost themselves, so removing them as a participant shouldn't clear them
    // as the payer.
    setParticipants((prev) => (prev.includes(name) ? prev.filter((p) => p !== name) : [...prev, name]));
    // Someone no longer on the expense can't be treated on it (they can still cover someone).
    setCovered((prev) => prev.filter((p) => p !== name));
  };

  // Back to the trip or home this was opened from; the replace is only for a cold deep link.
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: homeId ? '/home/[id]' : '/trip/[id]', params: { id: homeId ?? tripId! } } as any);
  };

  const pickMode = (next: Mode) => {
    selectionHaptic();
    if (next !== 'bill') { setMode(next); return; }
    if (homeId) startHomeEntry(homeId); else startTripEntry(tripId!);
    // Pushed, so back from the bill lands here again with whatever was typed still in the form.
    router.push('/upload');
  };

  const link = async (bill: SplitRecord) => {
    lightHaptic();
    if (homeId) linkTabToHome(bill.id, homeId);
    else {
      const from = bill.currency ?? 'USD';
      const base = trip?.currency ?? 'USD';
      const rates = from !== base ? await getExchangeRates(base) : null;
      linkTabToTrip(bill.id, tripId!, (amount) => convertToBase(amount, from, base, rates));
    }
    goBack();
  };

  const handleSave = () => {
    if (!expenseName.trim()) { setError('Enter an expense name.'); return; }
    if (!amount || amount <= 0) { setError('Enter an amount.'); return; }
    if (participants.length === 0) { setError('Select at least one participant.'); return; }
    if (covered.length > 0 && coveredBy.length === 0) { setError("Pick who's covering the people being treated."); return; }
    setError(null);
    mediumHaptic();
    if (homeId) {
      saveHomeExpenseDirectly({
        name: expenseName.trim(), receiptDate: startDate, receiptEndDate: endDate || undefined, category,
        amount, participants, paidByName, homeId,
      });
      goBack();
      return;
    }
    if (expenseId) deleteHistory(expenseId);
    saveTripExpenseDirectly({
      name: expenseName.trim(),
      receiptDate: startDate,
      receiptEndDate: endDate || undefined,
      category,
      rawItems: [{ name: expenseName.trim(), price: amount, quantity: 1 }],
      participants,
      paidByName,
      tripId: tripId!,
      currency: expenseCurrency,
      imageUri: receiptUri,
      coveredPeople: covered,
      coveredBy,
    });
    goBack();
  };

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ headerShown: false }} />
      <TitleBar
        title={expenseName || (expenseId ? 'Expense' : 'New expense')}
        date={startDate}
        right={!!expenseId && (
          <PressBtn onPress={() => setConfirmDelete(true)} activeOpacity={0.5} hitSlop={12} accessibilityLabel="Delete expense">
            <TrashIcon color={C.text} size={20} />
          </PressBtn>
        )} />
      {/* Three different ways to add, not steps — so labelled choices, unlike a bill's step bar. */}
      {!expenseId && (
        <View style={s.modes}>
          {MODES.map(({ key, label, Icon, size }) => (
            <Button key={key} variant="filter" size="small" active={mode === key} label={label}
              icon={<Icon color={mode === key ? C.bg : C.text} size={size} />}
              onPress={() => { if (mode !== key) pickMode(key); }} />
          ))}
        </View>
      )}

      {mode === 'link' ? (
        <ScrollView style={s.scroll} contentContainerStyle={s.linkList} showsVerticalScrollIndicator={false}>
          <Text style={s.linkHint}>
            {home ? 'Bills you have already split.' : 'Bills where all rats are on this trip. Anyone already marked settled stays settled.'}
          </Text>
          {linkable.length === 0 && (
            <View style={s.linkEmpty}>
              <ReceiptIcon size={40} color={C.textDim} />
              <Text style={s.linkMeta}>{home ? 'No standalone bills to link' : 'No bills with only this trip’s rats'}</Text>
            </View>
          )}
          {linkable.map((bill) => (
            <BillCard key={bill.id} bill={bill} balance={billBalances.find((b) => b.bill.id === bill.id)}
              closed={bill.status === 'closed'} onPress={() => link(bill)} />
          ))}
        </ScrollView>
      ) : (
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1, position: 'relative' }}>
        <KeyboardAwareScrollView style={s.scroll} contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

          {/* -- Name -- */}
          <FieldLabel>NAME</FieldLabel>
          <Card padding={0} row={false} radius={10} style={{ marginBottom: 8 }}>
            <View style={s.detailRow}>
              <TextInput
                style={[s.detailInput, { outlineWidth: 0 } as any]}
                value={expenseName}
                onChangeText={(v) => { setExpenseName(applyTextShortcuts(v)); setError(null); }}
                placeholder="Expense name"
                placeholderTextColor={C.textDim}
                returnKeyType="next"
              />
            </View>
          </Card>

          {/* -- Category -- */}
          <FieldLabel style={{ marginTop: 12 }}>CATEGORY</FieldLabel>
          <View ref={catCardRef}>
            <Card padding={0} row={false} radius={10} style={{ marginBottom: 8 }}>
              <PressBtn style={s.detailRow} onPress={() => {
                if (catOpen) { setCatOpen(false); setCatFilter(''); return; }
                setCatFilter('');
                if (catCardRef.current) {
                  catCardRef.current.measureInWindow((x, y, w, h) => {
                    setCatDropPos({ top: y + h + 4, left: x, width: w });
                    setCatOpen(true);
                  });
                } else {
                  setCatOpen(true);
                }
              }} activeOpacity={0.7}>
                <Text style={[s.detailText, !category && { color: C.textDim }, { flex: 1 }]} numberOfLines={1}>
                  {category ?? 'Select category'}
                </Text>
                {catOpen
                  ? <ChevronUpCircleIcon color={C.text} size={15} />
                  : <ChevronDownCircleIcon color={C.text} size={15} />}
              </PressBtn>
            </Card>
          </View>

          {/* -- Amount -- */}
          <FieldLabel style={{ marginTop: 12 }}>AMOUNT</FieldLabel>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Card padding={0} row={false} radius={10} style={[s.moneyCardBorder, { flex: 1 }, amountFocused && s.moneyCardFocused]}>
              <View style={[s.amountRow, { gap: 4 }]}>
                <Text style={s.moneyPrefix}>{getCurrencySymbol(expenseCurrency)}</Text>
                <TextInput
                  style={[s.detailInput, { flex: 1, outlineWidth: 0 } as any]}
                  value={amountText}
                  onChangeText={(v) => setAmountText(sanitizeNumberInput(v))}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={C.textDim}
                  onFocus={() => setAmountFocused(true)}
                  onBlur={() => setAmountFocused(false)}
                />
              </View>
            </Card>
            {tripCurrencies.length > 1 && (
              <Card padding={0} row={false} radius={10} style={{ width: 128 }}>
                <PressBtn
                  ref={expCurrencyBtnRef}
                  style={[s.amountRow, { paddingHorizontal: 10 }]}
                  onPress={() => {
                    selectionHaptic();
                    if (expCurrencyBtnRef.current) {
                      expCurrencyBtnRef.current.measureInWindow((x, y, w, h) => {
                        // At least wide enough for a "CHF CHF" row, anchored to the button's right edge.
                        const width = Math.max(w, 160);
                        setExpCurrencyDropPos({ top: y + h + 4, left: Math.max(0, x + w - width), width });
                        setExpCurrencyOpen(true);
                      });
                    } else {
                      setExpCurrencyOpen((o) => !o);
                    }
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[s.detailText, { flex: 1 }]} numberOfLines={1}>{currencyLabel(expenseCurrency)}</Text>
                  {expCurrencyOpen
                    ? <ChevronUpCircleIcon color={C.text} size={13} />
                    : <ChevronDownCircleIcon color={C.text} size={13} />}
                </PressBtn>
              </Card>
            )}
          </View>
          <Dropdown visible={expCurrencyOpen} position={expCurrencyDropPos} onClose={() => setExpCurrencyOpen(false)}>
            {tripCurrencies.map((code, i) => (
              <DropdownRow
                key={code}
                onPress={() => { selectionHaptic(); setExpenseCurrency(code); setExpCurrencyOpen(false); }}
                divider={i > 0}
                trailing={expenseCurrency === code ? <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} /> : undefined}
              >
                <Text style={s.detailText}>{currencyLabel(code)}</Text>
              </DropdownRow>
            ))}
          </Dropdown>

          <FieldLabel style={{ marginTop: 20 }}>DATES</FieldLabel>
          <DateRangeField
            startDate={startDate}
            endDate={endDate}
            onChange={(st, en) => { setStartDate(st); setEndDate(en); }}
            clearable={false}
          />

          {/* Per-day/person breakdown */}
          {dayCount > 0 && amount > 0 && (
            <View style={s.perDayBanner}>
              <Text style={s.perDayItem}><Text style={s.perDayVal}>{dayCount}</Text> days</Text>
              <View style={s.perDayDot} />
              <Text style={s.perDayItem}><Text style={s.perDayVal}>{fmt(perDay)}</Text>/day</Text>
              {perPersonPerDay > 0 && (
                <>
                  <View style={s.perDayDot} />
                  <Text style={s.perDayItem}><Text style={s.perDayVal}>{fmt(perPersonPerDay)}</Text>/person/day</Text>
                </>
              )}
            </View>
          )}

          {/* -- Participants -- */}
          {tripPeople.length > 0 && (
            <>
              <FieldLabel style={{ marginTop: 20 }}>
                {`RATS${participants.length > 0 ? `  (${participants.length})` : ''}`}
              </FieldLabel>
              <View style={s.chipsWrap}>
                {tripPeople.map((name, i) => (
                  <PersonChip key={name} name={name} index={i} selected={participants.includes(name)} onPress={() => toggleParticipant(name)} />
                ))}
              </View>
            </>
          )}

          {/* -- Who paid -- shows everyone on the trip, not just participants: someone can cover
              an expense they didn't personally share in (e.g. paying for a group activity they
              skipped), so the payer isn't restricted to the participant list. */}
          {tripPeople.length > 0 && (
            <>
              <FieldLabel style={{ marginTop: 20 }}>WHO PAID?</FieldLabel>
              <View style={s.chipsWrap}>
                {tripPeople.map((name, i) => (
                  <PersonChip
                    key={name}
                    name={name}
                    index={i}
                    selected={paidByName === name}
                    onPress={() => { selectionHaptic(); setPaidByName(name); }}
                  />
                ))}
              </View>
            </>
          )}

          {/* -- Gifts -- */}
          {!homeId && <GiftPicker
            style={{ marginTop: 16 }}
            people={participants}
            coverers={tripPeople}
            colorIndex={(name) => tripPeople.indexOf(name)}
            covered={covered}
            coveredBy={coveredBy}
            onChange={(c, by) => { setCovered(c); setCoveredBy(by); setError(null); }}
            defaultCoverer={paidByName}
            preview={amount > 0 ? splitWithGifts(amount, participants, covered, coveredBy) : undefined}
            currency={expenseCurrency}
          />}

          {tripPeople.length === 0 && (
            <View style={s.noParticipantsNote}>
              <MaterialCommunityIcons name="information-outline" size={14} color={C.textDim} />
              <Text style={s.noParticipantsText}>Add rats to track who paid for each expense.</Text>
            </View>
          )}

          {/* -- Receipt attachment -- */}
          {homeId ? null : receiptUri ? (
            <View style={{ marginTop: 20 }}>
              <PressBtn onPress={handleAttachReceipt} activeOpacity={0.85}>
                <Image source={{ uri: receiptUri }} style={s.receiptThumb} resizeMode="cover" />
              </PressBtn>
              <PressBtn style={s.receiptRemoveBtn} onPress={() => { lightHaptic(); setReceiptUri(undefined); }} hitSlop={8}>
                <XMarkIcon size={13} color={C.white} />
                <Text style={s.receiptRemoveText}>Remove</Text>
              </PressBtn>
            </View>
          ) : (
            <PressBtn style={s.receiptDropZone} onPress={handleAttachReceipt} activeOpacity={0.7} noShadow>
              <CameraIcon size={26} color={C.textSub} />
              <Text style={s.receiptDropText}>Attach receipt</Text>
            </PressBtn>
          )}

          <View style={{ height: 16 }} />
        </KeyboardAwareScrollView>
        <LinearGradient colors={[`${C.bg}00`, C.bg]} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 28, pointerEvents: 'none' }} />
        </View>

        {!!error && <Text style={s.errorText}>{error}</Text>}

        <View style={s.footer}>
          <Button
            variant="primary"
            size="big"
            label={expenseId ? 'Update expense' : 'Save expense'}
            icon={<CheckCircleIcon size={18} color={C.text} />}
            onPress={handleSave}
          />
        </View>
      </View>
      )}

      <ConfirmModal
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete expense?"
        body="This will remove it from the trip."
        confirmLabel="Delete"
        confirmVariant="destructive"
        onConfirm={() => { mediumHaptic(); setConfirmDelete(false); deleteHistory(expenseId!); goBack(); }}
      />

      <CategoryRenameModal cat={renamingCat} onClose={() => setRenamingCat(null)} />

      {/* Category dropdown — anchored below category card */}
      <Dropdown
        visible={catOpen}
        position={catDropPos}
        onClose={() => { setCatOpen(false); setCatFilter(''); }}
        scroll={false}
        style={{ paddingHorizontal: 14, paddingBottom: 6 }}
      >
        <View style={[s.catFilterRow, catFilterFocused && s.catFilterRowFocused]}>
          <SearchIcon color={C.text} size={14} />
          <TextInput
            style={[s.catFilterInput, { outlineWidth: 0, outlineStyle: 'none' } as any]}
            value={catFilter}
            onChangeText={setCatFilter}
            onFocus={() => setCatFilterFocused(true)}
            onBlur={() => setCatFilterFocused(false)}
            placeholder="Search or create…"
            placeholderTextColor={C.textDim}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={handleCatSubmit}
          />
          {catFilter.length > 0 && (
            <PressBtn onPress={() => setCatFilter('')} hitSlop={8}>
              <CloseCircleIcon size={15} color={C.textDim} />
            </PressBtn>
          )}
        </View>
        <ScrollView style={{ maxHeight: 260 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={s.catOption}>
            <PressBtn style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              onPress={() => { setCategory(null); setCatOpen(false); setCatFilter(''); }} activeOpacity={0.7}>
              <Text style={[s.catOptionText, !category && { color: C.primary, fontFamily: 'Poppins_600SemiBold' }]}>None</Text>
              {!category && <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} />}
            </PressBtn>
          </View>
          {filteredCats.map((cat) => (
            <View key={cat} style={s.catOption}>
              <PressBtn style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
                onPress={() => { selectionHaptic(); setCategory(cat); setCatOpen(false); setCatFilter(''); }} activeOpacity={0.7}>
                <Text style={[s.catOptionText, category === cat && { color: C.primary, fontFamily: 'Poppins_600SemiBold' }]}>{cat}</Text>
                {category === cat && <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} />}
              </PressBtn>
              <PressBtn onPress={() => { setCatOpen(false); setCatFilter(''); setRenamingCat(cat); }} hitSlop={10} activeOpacity={0.7}>
                <PencilIcon color={C.textDim} size={14} />
              </PressBtn>
              <PressBtn onPress={() => { lightHaptic(); removeExpenseCategory(cat); if (category === cat) setCategory(null); }} hitSlop={10} activeOpacity={0.7}>
                <XMarkIcon size={14} color={C.error} />
              </PressBtn>
            </View>
          ))}
          {catFilter.trim().length > 0 && !filteredCats.find((c) => c.toLowerCase() === catFilter.toLowerCase()) && (
            <PressBtn style={s.catCreateRow} onPress={handleCatSubmit} activeOpacity={0.7}>
              <PlusCircleIcon color={C.primary} size={15} strokeWidth={1.8} />
              <Text style={s.catCreateText}>Create "{catFilter.trim()}"</Text>
            </PressBtn>
          )}
        </ScrollView>
      </Dropdown>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 12 },

  modes: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },

  // Link a bill
  linkList: { padding: 16, gap: 8 },
  linkHint: { ...Type.cardDesc, color: C.textSub },
  linkEmpty: { alignItems: 'center', paddingTop: 60, gap: 12 },
  linkMeta: { ...Type.cardDesc, color: C.textSub },

  // Receipt attachment
  receiptDropZone: {
    marginTop: 20, alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1.5, borderColor: C.border, borderStyle: 'dashed', borderRadius: InputMetrics.radius,
    paddingVertical: 28, backgroundColor: C.card,
  },
  receiptDropText: { ...Type.labelMedium, color: C.textSub },
  receiptThumb: { width: '100%', height: 160, borderRadius: 12, backgroundColor: C.card },
  receiptRemoveBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
    marginTop: 8, backgroundColor: C.error, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5,
  },
  receiptRemoveText: { ...Type.pillLabel, color: C.white },

  separator: { height: 1, backgroundColor: C.border },

  detailRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, height: InputMetrics.height,
  },
  detailInput: {
    flex: 1, minWidth: 0, ...Type.bodySmall, color: C.text, padding: 0,
  },
  detailText: { ...Type.bodySmall, color: C.text },
  moneyPrefix: { ...Type.bodySmall, color: C.textSub },
  moneyCardBorder: { borderWidth: 1.5, borderColor: 'transparent' },
  moneyCardFocused: { borderColor: C.text },

  // Category dropdown
  catFilterRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border,
  },
  catFilterRowFocused: { borderBottomColor: C.text },
  catFilterInput: {
    flex: 1, minWidth: 0, ...Type.bodySmall, color: C.text, padding: 0,
  },
  catOption: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border,
  },
  catOptionText: { ...Type.labelMedium, color: C.text },
  catCreateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 12 },
  catCreateText: { ...Type.labelMedium, color: C.primary },

  // Amount row (inside card)
  amountRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, height: InputMetrics.height,
  },

  // Per-day banner
  perDayBanner: {
    flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8,
    marginTop: 10, padding: 12, borderRadius: 10,
    backgroundColor: C.primaryDim, borderWidth: 1, borderColor: C.primary + '30',
  },
  perDayItem: { ...Type.cardDesc, color: C.text },
  perDayVal: { fontFamily: 'Poppins_900Black', fontSize: 15, color: C.primary },
  perDayDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: C.textDim },

  // Participants / who paid
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  noParticipantsNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 16, paddingHorizontal: 4 },
  noParticipantsText: { flex: 1, ...Type.cardDesc, color: C.textDim, lineHeight: 18 },

  // Footer
  errorText: { color: C.error, textAlign: 'center', ...Type.cardDesc, paddingHorizontal: 16, paddingBottom: 4 },
  footer: { padding: 16, paddingTop: 8 },

  // Category rename modal
  modalTitle: { ...Type.h3, color: C.text },
  catEditRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 11, paddingHorizontal: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  catEditText: { ...Type.bodySmall, color: C.text, flex: 1 },
  catEditInput: { ...Type.bodySmall },
  newCatRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  newCatInput: { flex: 1, ...Type.labelMedium, color: C.text, padding: 0 },
  newCatBtn: { width: 36, height: 36, borderRadius: 9, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, justifyContent: 'center', alignItems: 'center' },
  renameNote: { ...Type.cardDesc, color: C.textSub, lineHeight: 18 },
});
