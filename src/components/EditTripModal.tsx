import { useEffect, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { Button, EditSheet, ConfirmModal, CurrencyField, DateRangeField, FieldLabel, KeyboardAwareScrollView, DROPDOWN_REVEAL } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { CategoriesField, RatsField } from '@/components/GroupEditFields';
import { HouseholdsField } from '@/components/HouseholdsField';
import { UsualSplitField } from '@/components/UsualSplitField';
import { keepHouseholds } from '@/utils/households';
import { InputMetrics } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import { getCurrencySymbol, sanitizeNumberInput, parseAmount } from '@/utils/calculator';
import { sortWithMeFirst } from '@/utils/sortPeople';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';
import { AppInput } from '@/components/design/AppInput';
import { GroupNameField } from '@/components/GroupPhotoButton';
import type { PickedPhoto } from '@/components/PhotoSourceModal';
import { saveTripPhoto } from '@/lib/accountPhotos';
import type { DefaultSplit, GroupRatId, TripKind } from '@/types';
import { evenPercents, groupRat, type Percents, percentsError, percentsFrom, splitFromPercents, tripKind } from '@/utils/groupKinds';


const SCREEN_H = Dimensions.get('window').height;

/** The edit form for a trip: its name, dates, people, currencies and budgets. */
export function EditTripModal({ visible, trip, myName, onClose, onSave, onLivePreview }: {
  visible: boolean;
  trip: { id: string; name: string; emoji: string; kind?: TripKind; rat?: GroupRatId; photoUri?: string | null; startDate: string; endDate?: string; people?: string[]; currencies?: string[]; currency?: string; budget?: number; groupBudget?: number; personLinks?: Record<string, string>; households?: string[][]; defaultSplit?: DefaultSplit } | null;
  myName: string;
  onClose: () => void;
  onSave: (data: { name: string; emoji: string; startDate: string; endDate: string; people: string[]; currencies: string[]; budget?: number; groupBudget?: number; households: string[][]; defaultSplit: DefaultSplit | null }) => void;
  /** Lets the screen header (rendered outside this modal) preview name/date edits live, before Save is pressed. Called with null when the modal is closed. */
  onLivePreview?: (preview: { name: string; startDate: string; endDate: string } | null) => void;
}) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('✈️');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [currencies, setCurrencies] = useState<string[]>(['USD']);
  const [people, setPeople] = useState<string[]>([]);
  const [households, setHouseholds] = useState<string[][]>([]);
  // The usual split: each rat's percent, or null for equally.
  const [percents, setPercents] = useState<Percents | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [myBudget, setMyBudget] = useState('');
  const [groupBudget, setGroupBudget] = useState('');
  // A photo picked (or deleted, null) here, kept on Save; undefined = the group's own.
  const [photo, setPhoto] = useState<PickedPhoto | null | undefined>(undefined);
  // A rat picked here, kept on Save too; undefined = the group's own.
  const [rat, setRat] = useState<GroupRatId | undefined>(undefined);
  const shownRat = rat ?? groupRat(tripKind(trip ?? undefined), trip ?? undefined);
  const { setGroupRat, history, expenseCategories, addExpenseCategory, updateExpenseCategory, removeExpenseCategory } = useSplitStore();
  const [deleteCatConfirm, setDeleteCatConfirm] = useState<string | null>(null);

  const requestDeleteCategory = (cat: string) => {
    const inUse = trip ? history.some((r) => r.tripId === trip.id && r.expenseCategory === cat) : false;
    if (inUse) { setDeleteCatConfirm(cat); return; }
    lightHaptic();
    removeExpenseCategory(cat);
  };
  const deleteCatCount = deleteCatConfirm && trip
    ? history.filter((r) => r.tripId === trip.id && r.expenseCategory === deleteCatConfirm).length
    : 0;

  useEffect(() => {
    if (trip && visible) {
      setName(trip.name ?? ''); setEmoji(trip.emoji ?? '✈️');
      setStartDate(trip.startDate ?? ''); setEndDate(trip.endDate ?? '');
      setCurrencies(trip.currencies ?? (trip.currency ? [trip.currency] : ['USD']));
      setPeople(sortWithMeFirst(trip.people ?? [], myName));
      setHouseholds(trip.households ?? []);
      setPercents(percentsFrom(trip.defaultSplit, sortWithMeFirst(trip.people ?? [], myName))); setError(null);
      setMyBudget(trip.budget ? String(trip.budget) : ''); setGroupBudget(trip.groupBudget ? String(trip.groupBudget) : '');
      setPhoto(undefined); setRat(undefined);
    } else if (!visible) {
      onLivePreview?.(null);
    }
  }, [visible]);

  useEffect(() => {
    if (visible) onLivePreview?.({ name, startDate, endDate });
  }, [visible, name, startDate, endDate]);

  const toggleCurrency = (code: string) => {
    selectionHaptic();
    setCurrencies((prev) => prev.includes(code) ? (prev.length > 1 ? prev.filter((c) => c !== code) : prev) : [...prev, code]);
  };

  const changed = !!trip && (photo !== undefined || shownRat !== groupRat(tripKind(trip), trip) || JSON.stringify([name, emoji, startDate, endDate, currencies, people, myBudget, groupBudget, households, percents]) !== JSON.stringify([
    trip.name ?? '', trip.emoji ?? '✈️', trip.startDate ?? '', trip.endDate ?? '',
    trip.currencies ?? (trip.currency ? [trip.currency] : ['USD']), sortWithMeFirst(trip.people ?? [], myName),
    trip.budget ? String(trip.budget) : '', trip.groupBudget ? String(trip.groupBudget) : '', trip.households ?? [],
    percentsFrom(trip.defaultSplit, sortWithMeFirst(trip.people ?? [], myName)),
  ]));

  if (!visible) return null;

  return (
    <>
    <EditSheet
      visible={visible}
      onClose={onClose}
      title={<Text style={s.title}>Edit group</Text>}
    >
      <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: SCREEN_H * 0.6 }}>
        <GroupNameField kind={tripKind(trip ?? undefined)} rat={shownRat} onRat={setRat} photoUri={photo === undefined ? trip?.photoUri : photo?.uri}
          onPhoto={setPhoto} name={name} onChangeName={setName} />

        <FieldLabel>DATES</FieldLabel>
        <DateRangeField startDate={startDate} endDate={endDate} onChange={(st, en) => { setStartDate(st); setEndDate(en); }} style={s.field} />

        <FieldLabel>RATS</FieldLabel>
        <RatsField names={people} onChange={(next) => { setPeople(next); setHouseholds((prev) => keepHouseholds(prev, next) ?? []); if (percents) setPercents(evenPercents(next)); setError(null); }} links={trip?.personLinks} />
        <HouseholdsField people={people} households={households} onChange={setHouseholds} />

        <FieldLabel>CURRENCY</FieldLabel>
        <View style={{ marginBottom: 16 }}>
          <CurrencyField selected={currencies} onToggle={toggleCurrency} />
        </View>

        <View style={s.budgetRow}>
          {([['myBudget', 'MY BUDGET', myBudget, setMyBudget], ['groupBudget', 'GROUP BUDGET', groupBudget, setGroupBudget]] as const).map(([key, label, value, set]) => (
            <View key={key} style={{ flex: 1 }}>
              <FieldLabel>{label}</FieldLabel>
              <AppInput
                leading={<Text style={s.moneyPrefix}>{getCurrencySymbol(currencies[0] ?? 'USD')}</Text>} style={s.moneyField}
                value={value}
                onChangeText={(v) => set(sanitizeNumberInput(v))}
                keyboardType="decimal-pad"
                placeholder="No limit"
              />
            </View>
          ))}
        </View>

        <UsualSplitField people={people} percents={percents} onChange={(next) => { setPercents(next); setError(null); }} />

        <FieldLabel>CATEGORIES</FieldLabel>
        <CategoriesField
          categories={expenseCategories}
          onAdd={addExpenseCategory}
          onRename={updateExpenseCategory}
          onRemove={requestDeleteCategory}
          countUses={(cat) => history.filter((r) => r.expenseCategory === cat).length}
        />
        <View style={{ height: 4 }} />
      </KeyboardAwareScrollView>
      {!!error && <Text style={s.error}>{error}</Text>}
      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label="Save" disabled={!changed}
          onPress={() => {
            if (!name.trim()) return;
            const splitError = percentsError(percents, people);
            if (splitError) { setError(splitError); return; }
            mediumHaptic();
            if (trip && shownRat !== groupRat(tripKind(trip), trip)) setGroupRat('trip', trip.id, shownRat);
            if (trip && photo !== undefined) saveTripPhoto(trip.id, photo);
            const myBudgetNum = parseAmount(myBudget);
            const groupBudgetNum = parseAmount(groupBudget);
            onSave({
              name: name.trim(), emoji, startDate, endDate, people, currencies, households,
              defaultSplit: splitFromPercents(percents, people) ?? null,
              budget: myBudgetNum > 0 ? myBudgetNum : undefined,
              groupBudget: groupBudgetNum > 0 ? groupBudgetNum : undefined,
            });
            onClose();
          }} />
      </View>
    </EditSheet>
    <ConfirmModal
      visible={!!deleteCatConfirm}
      onClose={() => setDeleteCatConfirm(null)}
      onConfirm={() => {
        if (!deleteCatConfirm) return;
        mediumHaptic();
        removeExpenseCategory(deleteCatConfirm);
        setDeleteCatConfirm(null);
      }}
      title="Delete category?"
      body={`This category is used on ${deleteCatCount} expense${deleteCatCount !== 1 ? 's' : ''} in this group. ${deleteCatCount !== 1 ? "Those expenses won't be deleted — they'll" : "That expense won't be deleted — it'll"} just be uncategorized.`}
      confirmLabel="Delete"
      confirmVariant="destructive"
    />
    </>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text },
  error: { ...Type.cardDesc, color: C.errorText },
  field: { marginBottom: 16 },
  budgetRow: { flexDirection: 'row', gap: 10 },
  moneyPrefix: { ...Type.bodySmall, color: C.textSub },
  moneyField: { marginBottom: 16, gap: 4 },
});
