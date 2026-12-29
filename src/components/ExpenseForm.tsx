import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, Animated, Image, Platform, StyleSheet, View } from 'react-native';
import { ExpenseBasics } from '@/components/ExpenseBasics';
import { CameraIcon } from '@/components/FigmaIcons';
import { RatPicker } from '@/components/RatPicker';
import { ShareRows } from '@/components/ShareRows';
import { PressBtn } from '@/components/PressBtn';
import { ChipDropdown, ConfirmModal, RemoveChip, CurrencyDropdown, DateRangeField, FieldLabel, GiftPicker, ProgressSummary } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { InputMetrics, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { previewExpenseEdit, useSplitStore } from '@/store/useSplitStore';
import { fmt, getCurrencySymbol, oddCentNote, splitByWeights, splitWithGifts, parseAmount } from '@/utils/calculator';
import { fmtDate, parseLocalDate } from '@/utils/date';
import { defaultShares } from '@/utils/groupKinds';
import { useNickname } from '@/utils/nicknames';
import { betweenHouseholds, membersOf, togetherName } from '@/utils/households';
import { reopenedBalances, type Reopened } from '@/utils/revisions';
import { convertTripTabs, settleUp, statusPayments, useHomeSettleUp, useTripSettleUp } from '@/utils/useSettleUp';

type SplitMode = 'equal' | 'exact' | 'percent' | 'shares';
const SPLIT_MODES: { value: SplitMode; label: string }[] = [
  { value: 'equal', label: 'Equally' },
  { value: 'exact', label: 'Exact amounts' },
  { value: 'percent', label: 'By percent' },
  { value: 'shares', label: 'By shares' },
];
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import { sameName, sortWithMeFirst, useMyName } from '@/utils/sortPeople';

/**
 * A trip or home expense being added or edited: everything it holds, its checks and its save. The Add
 * expense card (AddExpenseMenu) and the edit page (group-expense) both run on it, drawing `basics` (the
 * amount, name and category) and, below them, `details` (dates, who paid, who's in, treats, receipt).
 * It starts split equally between everyone, paid by whoever's adding it, dated today — so the card's
 * Add, before Show more, saves just that.
 */
export function useExpenseForm({ tripId, homeId, expenseId, onDone }: {
  tripId?: string; homeId?: string; expenseId?: string;
  /** After a save. */
  onDone: () => void;
}) {
  const { trips, homes, history, saveTripExpenseDirectly, saveHomeExpenseDirectly, updateRecord, defaultCurrency, expenseCategories, homeExpenseCategories, addExpenseCategory, addHomeExpenseCategory } = useSplitStore();
  const myName = useMyName();
  const trip = trips.find((t) => t.id === tripId);
  const home = homes.find((h) => h.id === homeId);
  const people = sortWithMeFirst(trip?.people ?? home?.members ?? [], myName);
  // The group's base currency. A home's expenses are always in it; a trip's can be in any.
  const initialCurrency = home ? home.currency ?? 'USD' : trip?.currency ?? trip?.currencies?.[0] ?? defaultCurrency;
  const today = fmtDate(new Date());

  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  // The category list opens right under the category field, as wide as it.
  const [currency, setCurrency] = useState<string>(initialCurrency);
  // A trip expense can be in any of the trip's currencies (and keeps one it was saved in); a home's is its own.
  const currencyOptions = home ? [initialCurrency] : [...new Set([initialCurrency, ...(trip?.currencies ?? []), currency])];
  const [amountText, setAmountText] = useState('');
  // Everyone's in, and whoever's adding it paid.
  const [participants, setParticipants] = useState<string[]>(people);
  const [paidByName, setPaidByName] = useState<string | null>(people.find((p) => sameName(p, myName)) ?? people[0] ?? null);
  // Gift split: `covered` participants owe nothing; `coveredBy` split their shares.
  const [covered, setCovered] = useState<string[]>([]);
  const [coveredBy, setCoveredBy] = useState<string[]>([]);
  const [receiptUri, setReceiptUri] = useState<string | undefined>(undefined);
  // Split equally, or by each person's exact amount, percent, or shares (typed in, by name). A new expense starts on
  // the group's default split (a couple's 60 / 40) when it has one.
  const [startShares] = useState(() => (expenseId ? null : defaultShares((trip ?? home)?.defaultSplit, people)));
  const [mode, setMode] = useState<SplitMode>(startShares ? 'shares' : 'equal');
  const exact = mode !== 'equal';
  const [exactText, setExactText] = useState<Record<string, string>>(startShares ?? {});
  const [error, setError] = useState<string | null>(null);
  // People an edit would quietly un-settle: asked about before it's saved.
  const [reopened, setReopened] = useState<Reopened[] | null>(null);

  // Where the group stands now, to tell whether an edit changes a settled balance (a home's, over every month).
  const editing = expenseId ? history.find((r) => r.id === expenseId) : undefined;
  const now = new Date();
  const tripSettle = useTripSettleUp(tripId);
  const homeSettle = useHomeSettleUp(homeId, now.getFullYear(), now.getMonth());

  useEffect(() => {
    if (!expenseId) return;
    const record = history.find((r) => r.id === expenseId);
    if (!record) return;
    setName(record.restaurantName ?? '');
    setStartDate(record.receiptDate ?? today);
    setEndDate(record.receiptEndDate ?? '');
    setCategory(record.expenseCategory ?? null);
    // Rounded to cents — a total summed from shares can carry float noise (87.30000000000001).
    setAmountText(record.total > 0 ? String(Math.round(record.total * 100) / 100) : '');
    setParticipants(record.people);
    // Shares that aren't all the same (and aren't a treat) were typed in as exact amounts. A cent apart is an
    // even split's odd cent (equalShares), not a typed amount.
    const shares = record.personAmounts ?? [];
    if (!record.coveredPeople?.length && shares.some((p) => Math.abs(p.amount - shares[0].amount) > 0.015)) {
      setMode('exact');
      setExactText(Object.fromEntries(shares.map((p) => [p.name, String(Math.round(p.amount * 100) / 100)])));
    }
    setPaidByName(record.paidByName ?? null);
    setCovered(record.coveredPeople ?? []);
    setCoveredBy(record.coveredBy ?? []);
    if (record.currency) setCurrency(record.currency);
    setReceiptUri(record.imageUri ?? record.imageUrl);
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
  const attachReceipt = () => {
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

  const amount = parseAmount(amountText) || 0;
  // What the card's Add needs before Show more: the rest already has its defaults.
  const canSave = !!name.trim() && amount > 0 && people.length > 0;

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

  const toggleParticipant = (n: string) => {
    // paidByName is intentionally independent of participants — someone can pay without
    // splitting the cost themselves, so removing them as a participant shouldn't clear them
    // as the payer.
    setParticipants((prev) => (prev.includes(n) ? prev.filter((p) => p !== n) : [...prev, n]));
    // Someone no longer on the expense can't be treated on it (they can still cover someone).
    setCovered((prev) => prev.filter((p) => p !== n));
  };

  // What's typed per person: amounts, percents or shares. Everyone with one is on it.
  const typed = people.map((n) => ({ name: n, value: parseAmount(exactText[n] ?? '') || 0 })).filter((e) => e.value > 0);
  const typedSum = typed.reduce((sum, e) => sum + e.value, 0);
  // Each person's amount: typed in, or worked out from percents / shares to the cent (adding up exactly).
  const exactAmounts = mode === 'exact' || typed.length === 0
    ? typed.map((e) => ({ name: e.name, amount: e.value }))
    : (() => {
        const parts = splitByWeights(amount, typed.map((e) => e.value));
        return typed.map((e, i) => ({ name: e.name, amount: parts[i] }));
      })();
  // Exact amounts have to add up to the total; percents to 100. Shares always do.
  const exactLeft = mode === 'exact' ? amount - typedSum : mode === 'percent' ? 100 - typedSum : 0;
  const oddCents = mode === 'equal' && covered.length === 0 ? oddCentNote(amount, participants, paidByName, currency) : null;

  // What the store is handed: the same for saving and for checking an edit first.
  const params = (): Parameters<typeof previewExpenseEdit>[0] => {
    const on = exact ? exactAmounts.map((e) => e.name) : participants;
    // A photo that's only the uploaded copy stays as it is (the store keeps imageUrl); a new one is this phone's.
    const imageUri = receiptUri && receiptUri !== editing?.imageUrl ? receiptUri : editing?.imageUri;
    return homeId
      ? { home: {
          name: name.trim(), receiptDate: startDate, receiptEndDate: endDate || undefined, category,
          amount, participants: on, paidByName, homeId, exactAmounts: exact ? exactAmounts : undefined, imageUri, editingId: expenseId,
        } }
      : { trip: {
          name: name.trim(), receiptDate: startDate, receiptEndDate: endDate || undefined, category,
          rawItems: [{ name: name.trim(), price: amount, quantity: 1 }],
          participants: on, paidByName, tripId: tripId!, currency, imageUri,
          coveredPeople: exact ? [] : covered, coveredBy: exact ? [] : coveredBy,
          exactAmounts: exact ? exactAmounts : undefined, editingId: expenseId,
        } };
  };

  const commit = () => {
    const p = params();
    mediumHaptic();
    if ('home' in p) saveHomeExpenseDirectly(p.home);
    else saveTripExpenseDirectly(p.trip);
    // The photo taken off: both this phone's copy and the uploaded one go.
    if (editing && !receiptUri && (editing.imageUri || editing.imageUrl)) updateRecord(editing.id, { imageUri: undefined, imageUrl: undefined });
    setReopened(null);
    onDone();
  };

  // Who this edit would un-settle: the group's standing now against what it'd be with the edit in.
  const wouldReopen = (): Reopened[] => {
    if (!editing) return [];
    const draft = previewExpenseEdit(params());
    if (!draft) return [];
    if (homeId) {
      const records = [...homeSettle.homeExpenses.filter((r) => r.id !== editing.id), draft];
      const payments = [...homeSettle.payments.filter((x) => !x.id.startsWith(`billstatus:${editing.id}:`)), ...statusPayments([draft])];
      return reopenedBalances(homeSettle.settlement, settleUp(records, payments, home?.households, myName), betweenHouseholds(homeSettle.payments, home?.households, myName));
    }
    const { convertedTabs, payments, settlement, currency: shown, needsConversion, rates, trip } = tripSettle;
    const [converted] = convertTripTabs([draft], shown, needsConversion ? rates : null, trip?.currency ?? shown);
    const records = convertedTabs.map((r) => (r.id === editing.id ? converted : r));
    const after = [...payments.filter((x) => !x.id.startsWith(`billstatus:${editing.id}:`)), ...statusPayments([converted])];
    return reopenedBalances(settlement, settleUp(records, after, trip?.households, myName), betweenHouseholds(payments, trip?.households, myName));
  };

  const save = () => {
    if (!name.trim()) { setError('Enter an expense name.'); return; }
    if (!amount || amount <= 0) { setError('Enter an amount.'); return; }
    if (exact) {
      if (typed.length === 0) { setError(mode === 'exact' ? "Enter each rat's amount." : mode === 'percent' ? "Enter each rat's percent." : "Enter each rat's shares."); return; }
      if (mode === 'exact' && Math.abs(exactLeft) > 0.005) {
        setError(exactLeft > 0 ? `${fmt(exactLeft, currency)} still to assign.` : `The amounts are ${fmt(-exactLeft, currency)} over the total.`);
        return;
      }
      if (mode === 'percent' && Math.abs(exactLeft) > 0.005) {
        setError(exactLeft > 0 ? `${+exactLeft.toFixed(2)}% still to assign.` : `The percents are ${+(-exactLeft).toFixed(2)}% over 100.`);
        return;
      }
    }
    const on = exact ? exactAmounts.map((e) => e.name) : participants;
    if (on.length === 0) { setError('Select at least one participant.'); return; }
    if (!exact && covered.length > 0 && coveredBy.length === 0) { setError("Pick who's covering the people being treated."); return; }
    setError(null);
    // Never change a settled balance without saying so.
    const reopen = wouldReopen();
    if (reopen.length > 0) { setReopened(reopen); return; }
    commit();
  };

  /** The amount, name and category. `currencyReveal` (0–1) slides a trip's currency in beside the amount. */
  const basics = ({ autoFocus, onSubmitName, currencyReveal }: {
    autoFocus?: boolean; onSubmitName?: () => void; currencyReveal?: Animated.Value | Animated.AnimatedInterpolation<number>;
  } = {}) => (
    <ExpenseBasics
      amount={amountText} onChangeAmount={(v) => { setAmountText(v); setError(null); }}
      currency={currency} autoFocus={autoFocus}
      // The trip's own currencies, beside the amount as the donut's total has them; a home or a one-currency trip has none to pick.
      amountTrailing={currencyOptions.length > 1 && <CurrencyDropdown options={currencyOptions} value={currency} onChange={setCurrency} />}
      trailingReveal={currencyReveal}
      name={name} onChangeName={(v) => { setName(v); setError(null); }} onSubmitName={onSubmitName}
      categories={homeId ? homeExpenseCategories : expenseCategories}
      category={category} onChangeCategory={setCategory}
      onCreateCategory={(cat) => { (homeId ? addHomeExpenseCategory : addExpenseCategory)(cat); setCategory(cat); }} />
  );

  // Dates, who paid, who's in (equally or exact amounts), treats, and the receipt.
  const details = (
    <>
      <FieldLabel style={{ marginTop: 16 }}>DATES</FieldLabel>
      <DateRangeField startDate={startDate} endDate={endDate} clearable={false}
        onChange={(st, en) => { setStartDate(st); setEndDate(en); }} style={{ marginBottom: 8 }} />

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

      {/* -- Who paid -- shows everyone on the trip, not just participants: someone can cover
          an expense they didn't personally share in (e.g. paying for a group activity they
          skipped), so the payer isn't restricted to the participant list. */}
      {people.length > 0 && (
        <>
          <FieldLabel style={{ marginTop: 20 }}>WHO PAID</FieldLabel>
          {/* The same bubbles as a bill's Who covered the bill: one payer here, so picking one moves the tick. */}
          <RatPicker rats={people.map((n, i) => ({ id: n, name: n, index: i }))}
            selected={paidByName ? [paidByName] : []} onToggle={setPaidByName} />
        </>
      )}

      {/* -- Participants: split equally (picked to start with), or each one's exact amount -- */}
      {people.length > 0 && (
        <>
          <View style={s.exactHeading}>
            <FieldLabel style={{ flex: 1, marginBottom: 0 }}>{'WHO’S SPLITTING'}</FieldLabel>
            {/* The "All rats" chip's look: split equally (to start with) or exact amounts. */}
            <ChipDropdown minWidth={170} value={mode}
              options={SPLIT_MODES}
              onChange={(v) => { if (v !== mode) setExactText({}); setMode(v as SplitMode); setError(null); }} />
          </View>
          {/* How much of the total is handed out yet: the bill's assign-step bar. */}
          {mode === 'exact' && amount > 0 && (
            <ProgressSummary style={s.exactProgress} left={`${fmt(amount - exactLeft, currency)} of ${fmt(amount, currency)}`}
              right={Math.abs(exactLeft) <= 0.005 ? 'All assigned' : exactLeft > 0 ? `${fmt(exactLeft, currency)} left` : `${fmt(-exactLeft, currency)} over`}
              progress={(amount - exactLeft) / amount} over={exactLeft < -0.005} />
          )}
          {mode === 'percent' && (
            <ProgressSummary style={s.exactProgress} left={`${+typedSum.toFixed(2)}% of 100%`}
              right={Math.abs(exactLeft) <= 0.005 ? 'All assigned' : exactLeft > 0 ? `${+exactLeft.toFixed(2)}% left` : `${+(-exactLeft).toFixed(2)}% over`}
              progress={typedSum / 100} over={exactLeft < -0.005} />
          )}
          {exact ? (
            <ShareRows people={people} myName={myName} values={exactText}
              onChange={(n, v) => { setExactText((prev) => ({ ...prev, [n]: v })); setError(null); }}
              symbol={mode === 'exact' ? getCurrencySymbol(currency) : mode === 'percent' ? '%' : '×'}
              placeholder={mode === 'exact' ? '0.00' : mode === 'percent' ? '0' : '1'}
              what={mode === 'exact' ? 'amount' : mode === 'percent' ? 'percent' : 'shares'}
              // Percents and shares: what that comes to, beside the field.
              figure={mode !== 'exact' && amount > 0 ? (n) => fmt(exactAmounts.find((e) => e.name === n)?.amount ?? 0, currency) : undefined} />
          ) : (
            <>
              <RatPicker rats={people.map((n, i) => ({ id: n, name: n, index: i }))}
                selected={participants} onToggle={toggleParticipant} />
              {/* The odd-cent rule, out loud: shares are exact to the cent and add up to the total. */}
              {!!oddCents && <Text style={s.oddCents}>{oddCents}</Text>}
            </>
          )}
        </>
      )}

      {/* -- Gifts (an equal split's extra) -- */}
      {!homeId && !exact && <GiftPicker
        style={{ marginTop: 16 }}
        people={participants}
        coverers={people}
        colorIndex={(n) => people.indexOf(n)}
        covered={covered}
        coveredBy={coveredBy}
        onChange={(c, by) => { setCovered(c); setCoveredBy(by); setError(null); }}
        defaultCoverer={paidByName}
        preview={amount > 0 ? splitWithGifts(amount, participants, covered, coveredBy) : undefined}
        currency={currency}
      />}

      {people.length === 0 && (
        <View style={s.noParticipantsNote}>
          <MaterialCommunityIcons name="information-outline" size={14} color={C.textDim} />
          <Text style={s.noParticipantsText}>Add rats to track who paid for each expense.</Text>
        </View>
      )}

      {/* -- Receipt attachment: proof for anyone checking the number -- */}
      {receiptUri ? (
        <View style={{ marginTop: 20 }}>
          <PressBtn onPress={attachReceipt} activeOpacity={0.85}>
            <Image source={{ uri: receiptUri }} style={s.receiptThumb} resizeMode="cover" />
          </PressBtn>
          <RemoveChip style={s.receiptRemove} onPress={() => setReceiptUri(undefined)} />
        </View>
      ) : (
        <PressBtn style={s.receiptDropZone} onPress={attachReceipt} activeOpacity={0.7} noShadow>
          <CameraIcon size={26} color={C.textSub} />
          <Text style={s.receiptDropText}>Attach receipt</Text>
        </PressBtn>
      )}
      <View style={{ height: 16 }} />
    </>
  );

  const errorText = error ? <Text style={s.errorText}>{error}</Text> : null;

  // Asked before an edit changes a balance someone had settled.
  const nick = useNickname();
  const confirmReopen = (
    <ConfirmModal
      visible={!!reopened}
      onClose={() => setReopened(null)}
      title="This changes a settled balance"
      body={(reopened ?? []).filter((r) => r.amount > 0).map((r) => `${sameName(r.name, myName) ? 'You' : togetherName(membersOf((trip ?? home)?.households, myName, r.name), nick)} had settled up, and would owe ${fmt(r.amount, currency)} again.`).join('\n')
        || 'Someone who had settled up would be owed money again.'}
      confirmLabel="Save anyway"
      onConfirm={commit}
    />
  );

  return { basics, details, errorText, save, canSave, confirmReopen };
}

const s = StyleSheet.create({
  // The heading with the split chip at its right, level with it.
  exactHeading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 20, marginBottom: Spacing.sm },

  // assign.tsx's progress section.
  exactProgress: { marginBottom: Spacing.md },
  exactSymbol: { ...Type.bodySmall, color: C.textSub },

  // Receipt attachment
  receiptDropZone: {
    marginTop: 20, alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1.5, borderColor: C.border, borderStyle: 'dashed', borderRadius: InputMetrics.radius,
    paddingVertical: 28, backgroundColor: C.card,
  },
  receiptDropText: { ...Type.labelMedium, color: C.textSub },
  receiptThumb: { width: '100%', height: 160, borderRadius: 12, backgroundColor: C.card },
  receiptRemove: { alignSelf: 'flex-start', marginTop: 8 },

  detailInput: { flex: 1, minWidth: 0, ...Type.bodySmall, color: C.text, padding: 0 },
  detailText: { ...Type.bodySmall, color: C.text },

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
  noParticipantsNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 16, paddingHorizontal: 4 },
  noParticipantsText: { flex: 1, ...Type.cardDesc, color: C.textDim, lineHeight: 18 },

  errorText: { color: C.errorText, textAlign: 'center', ...Type.cardDesc },
  oddCents: { ...Type.caption, color: C.textDim, marginTop: Spacing.sm },
});
