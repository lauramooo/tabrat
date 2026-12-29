import { Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PaymentApps } from '@/components/PaymentApps';
import { usePayPreferences } from '@/components/PayPreferences';
import { MoneyIcon } from '@/components/FigmaIcons';
import { Chevron, CurrencyPickerList, DROPDOWN_REVEAL, EditSheet, IconBadge, KeyboardAwareScrollView, ListCard, SectionHeading } from '@/components/design';
import { C } from '@/constants/colors';
import { CURRENCIES } from '@/constants/currencies';
import { Spacing } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import { currencyLabel } from '@/utils/calculator';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';

const currencyOf = (code: string) => CURRENCIES.find((c) => c.code === code);

// Settings → Money: the currency new bills and groups start in, then the payment apps you use. Each edit in a sheet
// from the bottom, kept as soon as it's made — there's no Save.
export default function MoneySettingsScreen() {
  const { defaultCurrency, setDefaultCurrency } = useSplitStore();
  const pay = usePayPreferences({ load: true });
  const currency = defaultCurrency ?? 'USD';
  const [pickingCurrency, setPickingCurrency] = useState(false);
  usePayAutosave(pay);

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Money', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />
      <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        {/* Its parts under Home's bold headings, a section's gap (Spacing.section) apart, content Spacing.sm under each. */}
        <SectionHeading style={s.heading}>Default currency</SectionHeading>
        {/* A list card: its name over "$ USD", opening the list in a sheet. */}
        <ListCard onPress={() => { selectionHaptic(); setPickingCurrency(true); }} pressBorderColor={C.homeBg}
          badge={<IconBadge bg={C.homeBg}><MoneyIcon color={C.homeFg} size={16} /></IconBadge>}
          title={currencyOf(currency)?.name ?? currency} sub={currencyLabel(currency)}
          right={<Chevron direction="right" />} />

        {pay.loaded && <View style={s.nextSection}><PaymentApps prefs={pay} /></View>}
      </KeyboardAwareScrollView>

      {pickingCurrency && (
        <EditSheet visible onClose={() => setPickingCurrency(false)} title="Default currency">
          <CurrencyPickerList selected={[currency]}
            onToggle={(code) => { lightHaptic(); setDefaultCurrency(code); setPickingCurrency(false); }} />
        </EditSheet>
      )}
    </SafeAreaView>
  );
}

/**
 * Pay preferences keep themselves here, a moment after you stop changing them (and on leaving the page), in place of
 * the Save their own page had.
 */
function usePayAutosave(pay: ReturnType<typeof usePayPreferences>) {
  const save = useRef(pay.save);
  useEffect(() => { save.current = pay.save; });
  const pending = useRef(false);
  const seen = useRef(false);
  useEffect(() => {
    if (!pay.loaded) return;
    // The load itself isn't a change.
    if (!seen.current) { seen.current = true; return; }
    pending.current = true;
    const timer = setTimeout(() => { pending.current = false; void save.current(); }, 600);
    return () => clearTimeout(timer);
  }, [pay.loaded, pay.apps, pay.payHandles, pay.defaultApp]);
  useEffect(() => () => { if (pending.current) void save.current(); }, []);
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: Spacing.screen, paddingTop: 16, paddingBottom: 24 },
  // Content starts Spacing.sm under a heading, as under any heading (SectionLabel.tsx).
  heading: { marginBottom: Spacing.sm },
  nextSection: { marginTop: Spacing.section },
});
