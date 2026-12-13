import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Animated, Dimensions, Image, Keyboard, Platform, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { CategoryDropdown } from '@/components/CategoryDropdown';
import { ExpenseBasics } from '@/components/ExpenseBasics';
import { CameraIcon } from '@/components/FigmaIcons';
import { PersonChip } from '@/components/PersonChip';
import { PressBtn } from '@/components/PressBtn';
import { Card, ChipDropdown, RemoveChip, CurrencyDropdown, DateRangeField, FieldLabel, GiftPicker, ProgressSummary, type DropdownPosition } from '@/components/design';
import { Text, TextInput } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { InputMetrics, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt, getCurrencySymbol, sanitizeNumberInput, splitWithGifts, parseAmount } from '@/utils/calculator';
import { fmtDate, parseLocalDate } from '@/utils/date';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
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
  const { trips, homes, history, saveTripExpenseDirectly, saveHomeExpenseDirectly, deleteHistory, defaultCurrency } = useSplitStore();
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
  const [catPos, setCatPos] = useState<DropdownPosition | null>(null);
  const catRef = useRef<View>(null);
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
  // Split equally, or each person's exact amount (typed in, by name).
  const [exact, setExact] = useState(false);
  const [exactText, setExactText] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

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
    // Shares that aren't all the same (and aren't a treat) were typed in as exact amounts.
    const shares = record.personAmounts ?? [];
    if (!record.coveredPeople?.length && shares.some((p) => Math.abs(p.amount - shares[0].amount) > 0.005)) {
      setExact(true);
      setExactText(Object.fromEntries(shares.map((p) => [p.name, String(Math.round(p.amount * 100) / 100)])));
    }
    setPaidByName(record.paidByName ?? null);
    setCovered(record.coveredPeople ?? []);
    setCoveredBy(record.coveredBy ?? []);
    if (record.currency) setCurrency(record.currency);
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
    selectionHaptic();
    // paidByName is intentionally independent of participants — someone can pay without
    // splitting the cost themselves, so removing them as a participant shouldn't clear them
    // as the payer.
    setParticipants((prev) => (prev.includes(n) ? prev.filter((p) => p !== n) : [...prev, n]));
    // Someone no longer on the expense can't be treated on it (they can still cover someone).
    setCovered((prev) => prev.filter((p) => p !== n));
  };

  // Exact amounts: everyone with an amount is on it, and what's typed has to add up to the total.
  const exactAmounts = people
    .map((n) => ({ name: n, amount: parseAmount(exactText[n] ?? '') || 0 }))
    .filter((e) => e.amount > 0);
  const exactLeft = amount - exactAmounts.reduce((sum, e) => sum + e.amount, 0);

  const save = () => {
    if (!name.trim()) { setError('Enter an expense name.'); return; }
    if (!amount || amount <= 0) { setError('Enter an amount.'); return; }
    if (exact) {
      if (exactAmounts.length === 0) { setError("Enter each rat's amount."); return; }
      if (Math.abs(exactLeft) > 0.005) {
        setError(exactLeft > 0 ? `${fmt(exactLeft, currency)} still to assign.` : `The amounts are ${fmt(-exactLeft, currency)} over the total.`);
        return;
      }
    }
    const on = exact ? exactAmounts.map((e) => e.name) : participants;
    if (on.length === 0) { setError('Select at least one participant.'); return; }
    if (!exact && covered.length > 0 && coveredBy.length === 0) { setError("Pick who's covering the people being treated."); return; }
    setError(null);
    mediumHaptic();
    if (homeId) {
      saveHomeExpenseDirectly({
        name: name.trim(), receiptDate: startDate, receiptEndDate: endDate || undefined, category,
        amount, participants: on, paidByName, homeId, exactAmounts: exact ? exactAmounts : undefined,
      });
    } else {
      if (expenseId) deleteHistory(expenseId);
      saveTripExpenseDirectly({
        name: name.trim(),
        receiptDate: startDate,
        receiptEndDate: endDate || undefined,
        category,
        rawItems: [{ name: name.trim(), price: amount, quantity: 1 }],
        participants: on,
        paidByName,
        tripId: tripId!,
        currency,
        imageUri: receiptUri,
        coveredPeople: exact ? [] : covered,
        coveredBy: exact ? [] : coveredBy,
        exactAmounts: exact ? exactAmounts : undefined,
      });
    }
    onDone();
  };

  const toggleCategories = () => {
    selectionHaptic();
    if (catPos) { setCatPos(null); return; }
    // Below the field, unless it sits in the screen's lower half (the Add expense sheet): its search
    // brings up the keyboard, which would cover a list opened there, so it opens upward instead.
    const openAtField = () => catRef.current?.measureInWindow((x, y, w, h) => {
      const winH = Dimensions.get('window').height;
      setCatPos(y + h > winH / 2 ? { bottom: winH - y + 4, left: x, width: w } : { top: y + h + 4, left: x, width: w });
    });
    // With the keyboard up (the name was being typed) the Add expense sheet is lifted above it, and
    // drops back as the keyboard goes: measured now, the list would be left hanging where the field
    // used to be. So the keyboard goes first, and the field is measured once the sheet has settled.
    if (Keyboard.isVisible()) {
      let opened = false;
      const open = () => { if (opened) return; opened = true; sub.remove(); clearTimeout(fallback); setTimeout(openAtField, 60); };
      const sub = Keyboard.addListener('keyboardDidHide', open);
      const fallback = setTimeout(open, 600);
      Keyboard.dismiss();
      return;
    }
    openAtField();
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
      category={category} categoryOpen={!!catPos} onPressCategory={toggleCategories} categoryRef={catRef}
      onClearCategory={() => { selectionHaptic(); setCategory(null); setCatPos(null); }} />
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
          <View style={s.chipsWrap}>
            {people.map((n, i) => (
              <PersonChip key={n} name={n} index={i} selected={paidByName === n}
                onPress={() => { selectionHaptic(); setPaidByName(n); }} />
            ))}
          </View>
        </>
      )}

      {/* -- Participants: split equally (picked to start with), or each one's exact amount -- */}
      {people.length > 0 && (
        <>
          <View style={s.exactHeading}>
            <FieldLabel style={{ flex: 1, marginBottom: 0 }}>{'WHO’S SPLITTING'}</FieldLabel>
            {/* The "All rats" chip's look: split equally (to start with) or exact amounts. */}
            <ChipDropdown minWidth={170} value={exact ? 'exact' : 'equal'}
              options={[{ value: 'equal', label: 'Equally' }, { value: 'exact', label: 'Exact amounts' }]}
              onChange={(v) => { setExact(v === 'exact'); setError(null); }} />
          </View>
          {/* How much of the total is handed out yet: the bill's assign-step bar. */}
          {exact && amount > 0 && (
            <ProgressSummary style={s.exactProgress} left={`${fmt(amount - exactLeft, currency)} of ${fmt(amount, currency)}`}
              right={Math.abs(exactLeft) <= 0.005 ? 'All assigned' : exactLeft > 0 ? `${fmt(exactLeft, currency)} left` : `${fmt(-exactLeft, currency)} over`}
              progress={(amount - exactLeft) / amount} over={exactLeft < -0.005} />
          )}
          {exact ? (
            <View style={s.exactList}>
              {people.map((n, i) => (
                <Card key={n}>
                  <Avatar name={n} index={i} size={30} />
                  <Text style={[s.detailText, { flex: 1 }]} numberOfLines={1}>{n === myName ? `${n} (me)` : n}</Text>
                  <View style={s.exactInputBox}>
                    <Text style={s.exactSymbol}>{getCurrencySymbol(currency)}</Text>
                    <TextInput
                      style={[s.detailInput, s.exactInput, { outlineWidth: 0 } as any]}
                      value={exactText[n] ?? ''}
                      onChangeText={(v) => { setExactText((prev) => ({ ...prev, [n]: sanitizeNumberInput(v) })); setError(null); }}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor={C.textDim}
                      accessibilityLabel={`${n}'s amount`}
                    />
                  </View>
                </Card>
              ))}
            </View>
          ) : (
            <View style={s.chipsWrap}>
              {people.map((n, i) => (
                <PersonChip key={n} name={n} index={i} selected={participants.includes(n)} onPress={() => toggleParticipant(n)} />
              ))}
            </View>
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

      {/* -- Receipt attachment -- */}
      {homeId ? null : receiptUri ? (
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

  // The category list: drawn once, at the end of whatever holds the form.
  const categoryList = (
    <CategoryDropdown kind={homeId ? 'home' : 'trip'} visible={!!catPos} position={catPos}
      value={category} onChange={setCategory} onClose={() => setCatPos(null)} />
  );

  const errorText = error ? <Text style={s.errorText}>{error}</Text> : null;

  return { basics, details, categoryList, errorText, save, canSave, closeCategories: () => setCatPos(null) };
}

const s = StyleSheet.create({
  // The heading with the split chip at its right, level with it.
  exactHeading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 20, marginBottom: Spacing.sm },

  // assign.tsx's progress section.
  exactProgress: { marginBottom: Spacing.md },
  exactList: { gap: Spacing.sm },
  exactInputBox: { flexDirection: 'row', alignItems: 'center', gap: 4, width: 110, height: 40, paddingHorizontal: 10, borderRadius: 10, backgroundColor: C.bg },
  exactSymbol: { ...Type.bodySmall, color: C.textSub },
  exactInput: { textAlign: 'right' },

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
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  noParticipantsNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 16, paddingHorizontal: 4 },
  noParticipantsText: { flex: 1, ...Type.cardDesc, color: C.textDim, lineHeight: 18 },

  errorText: { color: C.error, textAlign: 'center', ...Type.cardDesc },
});
