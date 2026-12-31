import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeInLeft, FadeOutLeft, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RatsField } from '@/components/GroupEditFields';
import { HouseholdsField } from '@/components/HouseholdsField';
import { GroupKindCarousel } from '@/components/GroupKindCarousel';
import { GroupNameField } from '@/components/GroupPhotoButton';
import { pageHeaderOptions } from '@/components/PageHeader';
import type { PickedPhoto } from '@/components/PhotoSourceModal';
import { UsualSplitField } from '@/components/UsualSplitField';
import {
  Button, CurrencyField, DateRangeField, DetailsToggle, DROPDOWN_REVEAL, FieldLabel, FooterBar, KeyboardAwareScrollView, ToggleSwitch,
} from '@/components/design';
import { AppInput } from '@/components/design/AppInput';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { CURRENCIES } from '@/constants/currencies';
import { InputMetrics, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { saveHomePhoto, saveTripPhoto } from '@/lib/accountPhotos';
import { useSplitStore } from '@/store/useSplitStore';
import type { GroupKind, GroupRatId, HomeKind, TripKind } from '@/types';
import { parseAmount, sanitizeNumberInput } from '@/utils/calculator';
import { fmtDateRange } from '@/utils/date';
import { keepHouseholds } from '@/utils/households';
import {
  evenPercents, GROUP_KINDS, groupLook, KIND_PRESET, percentsError, type Percents, randomRat, splitFromPercents,
} from '@/utils/groupKinds';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';

// Ongoing's switch springs into the dates' place as they fade off to the left, and back again: the barest bounce.
// The mass has to be set: Reanimated's own is 4, which makes the same spring overshoot by a quarter of the way.
const SWITCH_SLIDE = LinearTransition.springify().mass(1).damping(24).stiffness(220);
const DATES_OUT = FadeOutLeft.duration(200).easing(Easing.in(Easing.cubic));
const DATES_IN = FadeInLeft.duration(260).delay(80).easing(Easing.out(Easing.cubic));

/**
 * Create a group: what it is (a trip, a home, a couple, an event, other), its name and photo, its rats, its date(s)
 * or Ongoing (shown month by month), and under More options its currency, budgets and how a new expense is split.
 * The kind fills the rest in (`KIND_PRESET`) and every one of them can be changed. Dates make a trip row; ongoing a home row.
 */
export default function NewGroupScreen() {
  const router = useRouter();
  const { addTrip, addHome, defaultCurrency } = useSplitStore();

  const [kind, setKind] = useState<GroupKind>('trip');
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  // Its picture is one of its kind's own rats, at random, until you choose one.
  const [pickedRat, setRat] = useState<GroupRatId | undefined>(undefined);
  const [startRats] = useState(() => Object.fromEntries(GROUP_KINDS.map((k) => [k, randomRat(k)])) as Record<GroupKind, GroupRatId>);
  const rat = pickedRat ?? startRats[kind];
  const [ongoing, setOngoing] = useState(KIND_PRESET.trip.ongoing);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const [households, setHouseholds] = useState<string[][]>([]);
  const [more, setMore] = useState(false);
  const [currencies, setCurrencies] = useState<string[]>([defaultCurrency ?? 'USD']);
  const [myBudget, setMyBudget] = useState('');
  const [groupBudget, setGroupBudget] = useState('');
  // The usual split: each rat's percent, or null for equally.
  const [percents, setPercents] = useState<Percents | null>(null);
  const [error, setError] = useState<string | null>(null);

  // You're on it to start with.
  useEffect(() => {
    const load = async () => {
      try {
        const stored = Platform.OS === 'web'
          ? localStorage.getItem('profile_username')
          : await AsyncStorage.getItem('profile_username');
        if (stored) setPeople((prev) => (prev.includes(stored) ? prev : [stored, ...prev]));
      } catch {}
    };
    load();
  }, []);

  const look = groupLook(kind);

  // Picking a kind fills in its defaults.
  const pickKind = (next: GroupKind) => {
    if (next === kind) return;
    const preset = KIND_PRESET[next];
    setKind(next);
    pickOngoing(preset.ongoing);
    if (preset.shares) { setMore(true); setPercents(evenPercents(people)); } else setPercents(null);
    setError(null);
  };
  // Ongoing hides the dates; an ongoing group has the one currency.
  const pickOngoing = (next: boolean) => {
    setOngoing(next);
    if (next) { setStartDate(''); setEndDate(''); setCurrencies((prev) => prev.slice(0, 1)); }
  };
  // A rat added or taken off while splitting by percent: back to even between everyone.
  const changePeople = (next: string[]) => {
    setPeople(next);
    setHouseholds((prev) => keepHouseholds(prev, next) ?? []);
    if (percents) setPercents(evenPercents(next));
  };

  const toggleCurrency = (code: string) => {
    selectionHaptic();
    if (ongoing) { setCurrencies([code]); return; }
    setCurrencies((prev) => (prev.includes(code) ? (prev.length > 1 ? prev.filter((c) => c !== code) : prev) : [...prev, code]));
  };
  const currencySymbol = CURRENCIES.find((c) => c.code === currencies[0])?.symbol ?? '$';

  // "Split 60 / 40" for two rats, once it adds up; more than two would be a row of numbers.
  const splitSummary = !percents ? 'Split equally'
    : people.length === 2 && !percentsError(percents, people)
      ? `Split ${people.map((n) => parseAmount(percents[n] ?? '') || 0).join(' / ')}`
      : 'Split by percent';

  const handleCreate = () => {
    if (!name.trim()) { setError('Give it a name.'); return; }
    const splitError = percentsError(percents, people);
    if (splitError) { setMore(true); setError(splitError); return; }
    const defaultSplit = splitFromPercents(percents, people);
    mediumHaptic();
    const budget = parseAmount(myBudget) > 0 ? parseAmount(myBudget) : undefined;
    const group = parseAmount(groupBudget) > 0 ? parseAmount(groupBudget) : undefined;
    if (ongoing) {
      const homeKind: HomeKind = kind === 'home' || kind === 'couple' ? kind : 'other';
      const id = addHome(name.trim(), '', people, currencies[0] ?? 'USD', {
        kind: homeKind, rat, budget, groupBudget: group, defaultSplit, households: keepHouseholds(households, people),
      });
      if (photo) saveHomePhoto(id, photo);
      router.replace({ pathname: '/home/[id]', params: { id } } as any);
      return;
    }
    const tripKind: TripKind = kind === 'trip' || kind === 'event' ? kind : 'other';
    const id = addTrip(name.trim(), '', startDate.trim(), people.length > 0 ? people : undefined, currencies[0] ?? 'USD', currencies, budget, group, {
      kind: tripKind, rat, endDate: endDate || undefined, defaultSplit, households: keepHouseholds(households, people),
    });
    if (photo) saveTripPhoto(id, photo);
    router.replace({ pathname: '/trip/[id]', params: { id } } as any);
  };

  const budgetLabel = (who: string) => (ongoing ? `${who} BUDGET A MONTH` : `${who} BUDGET`);

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={pageHeaderOptions({
        headerTransparent: false,
        headerStyle: { backgroundColor: C.bg },
        headerTitle: name.trim() || 'New group',
        headerSubtitle: !ongoing && startDate ? fmtDateRange(startDate, endDate) || startDate : '',
      })} />
      <View style={s.fill}>
      <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* -- Name, with its photo before it -- */}
        <GroupNameField kind={kind} rat={rat} onRat={setRat} photoUri={photo?.uri} onPhoto={setPhoto}
          name={name} onChangeName={(v) => { setName(v); setError(null); }} placeholder={KIND_PRESET[kind].placeholder} autoFocus />

        {/* -- What it is -- */}
        <FieldLabel>TYPE</FieldLabel>
        <View style={s.carousel}><GroupKindCarousel value={kind} onChange={pickKind} /></View>

        {/* -- Rats -- */}
        <FieldLabel>RATS</FieldLabel>
        <RatsField names={people} onChange={changePeople} />
        <HouseholdsField people={people} households={households} onChange={setHouseholds} />

        {/* -- Its date(s), or Ongoing instead: switched on, the dates and their label fade away to the left and the
            switch slides into their place, its own label with it; off, they come back and it slides back after them. An ongoing group is shown month by month. -- */}
        <View style={s.datesRow}>
          {!ongoing && (
            <Animated.View style={s.flex} entering={DATES_IN} exiting={DATES_OUT}>
              <FieldLabel>DATES</FieldLabel>
              <DateRangeField
                startDate={startDate}
                endDate={endDate}
                onChange={(st, en) => { setStartDate(st); setEndDate(en); }}
              />
            </Animated.View>
          )}
          <Animated.View layout={SWITCH_SLIDE}>
            <FieldLabel>ONGOING</FieldLabel>
            <ToggleSwitch accessibilityLabel="Ongoing" style={s.ongoingSwitch} value={ongoing} onChange={pickOngoing} />
          </Animated.View>
        </View>

        {/* The split stays on when it's folded away, so the toggle says what it is. */}
        <DetailsToggle open={more} noun="options" summary={splitSummary} onPress={() => setMore((v) => !v)} style={s.more} />
        {more && (
          <>
            {/* -- Currency: an ongoing group has one, a dated one can take several -- */}
            <FieldLabel>CURRENCY</FieldLabel>
            <View style={s.field}>
              <CurrencyField selected={currencies} onToggle={toggleCurrency} single={ongoing} />
            </View>

            <FieldLabel>{budgetLabel('MY')}</FieldLabel>
            <AppInput
              leading={<Text style={s.moneyPrefix}>{currencySymbol}</Text>} style={s.moneyField}
              value={myBudget}
              onChangeText={(v) => setMyBudget(sanitizeNumberInput(v))}
              keyboardType="decimal-pad"
              placeholder="No limit"
            />
            <FieldLabel>{budgetLabel('GROUP')}</FieldLabel>
            <AppInput
              leading={<Text style={s.moneyPrefix}>{currencySymbol}</Text>} style={s.moneyField}
              value={groupBudget}
              onChangeText={(v) => setGroupBudget(sanitizeNumberInput(v))}
              keyboardType="decimal-pad"
              placeholder="No limit"
            />

            {/* -- How a new expense is split; any expense can still be split another way -- */}
            <UsualSplitField people={people} percents={percents} onChange={(next) => { setPercents(next); setError(null); }} />
          </>
        )}

        {error && <Text style={s.errorText}>{error}</Text>}
      </KeyboardAwareScrollView>

      <FooterBar>
        <Button variant="primary" size="big" label={`Create ${look.noun}`} onPress={handleCreate} />
      </FooterBar>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  fill: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: Spacing.screen, paddingVertical: 20, paddingTop: 16 },
  carousel: { marginBottom: 16 },
  field: { marginBottom: 16, gap: Spacing.sm },
  // The dates, with Ongoing at their right: each a label over its control, the switch as tall as the date field so they line up.
  datesRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, marginBottom: 16 },
  ongoingSwitch: { height: InputMetrics.height, alignSelf: 'flex-start' },
  more: { marginBottom: 16 },
  moneyPrefix: { ...Type.bodySmall, color: C.textSub },
  moneyField: { marginBottom: 16, gap: 4 },
  errorText: { color: C.errorText, ...Type.cardDesc, marginTop: 8 },
});
