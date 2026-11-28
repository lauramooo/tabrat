import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, captureView, EveryoneReceiptContent, everyoneReceiptText, PersonReceiptContent, personReceiptText, ReceiptFrame, shareImage } from '@/components/design';
import { Text } from '@/components/design/Text';
import { SendIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { personReceipt, type PersonReceipt } from '@/utils/calculator';
import { fmtDateRange } from '@/utils/date';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import { sortWithMeFirst, useMyName } from '@/utils/sortPeople';
import { useHomeSettleUp, useTripSettleUp } from '@/utils/useSettleUp';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EVERYONE = '';

/**
 * Receipts for a trip, or one month of a home: an Everyone summary plus one receipt per person —
 * their share of each expense, what they paid, and exactly who to Zelle. Shown as a real page you
 * scroll; Share image sends a picture of whichever receipt is open.
 */
export default function ReceiptsScreen() {
  const params = useLocalSearchParams<{ tripId?: string; homeId?: string; year?: string; month?: string; person?: string }>();
  const now = new Date();
  const year = params.year ? Number(params.year) : now.getFullYear();
  const month = params.month ? Number(params.month) : now.getMonth();
  // Both hooks always run (hooks can't be conditional); only the one for this page's group is used.
  const trip = useTripSettleUp(params.tripId);
  const home = useHomeSettleUp(params.homeId, year, month);
  const myName = useMyName();

  const isTrip = !!params.tripId;
  const title = (isTrip ? trip.trip?.name : home.home?.name) ?? '';
  const subtitle = isTrip
    ? (trip.trip ? fmtDateRange(trip.trip.startDate, trip.trip.endDate) || undefined : undefined)
    : `${MONTH_NAMES[month]} ${year}`;
  const currency = isTrip ? trip.currency : undefined;
  const records = useMemo(() => [...(isTrip ? trip.convertedTabs : home.monthExpenses)].reverse(), [isTrip, trip.convertedTabs, home.monthExpenses]);
  const payments = isTrip ? trip.payments : home.payments;
  const settlement = isTrip ? trip.settlement : home.settlement;
  const mode = isTrip ? trip.settleMode : home.settleMode;
  const people = useMemo(
    () => sortWithMeFirst((isTrip ? trip.trip?.people : home.home?.members) ?? [], myName),
    [isTrip, trip.trip?.people, home.home?.members, myName],
  );

  const receipts = useMemo(() => {
    const out: Record<string, PersonReceipt> = {};
    for (const p of people) out[p] = personReceipt(records, payments, settlement, p);
    return out;
  }, [people, records, payments, settlement]);

  const [selected, setSelected] = useState(params.person ?? EVERYONE);
  const [sharing, setSharing] = useState(false);
  const cardRef = useRef<View>(null);

  const text = selected === EVERYONE
    ? everyoneReceiptText(people, receipts, settlement, currency, title, subtitle)
    : receipts[selected] ? personReceiptText(selected, receipts[selected], currency, title, subtitle) : '';

  const handleShare = async () => {
    if (!cardRef.current || sharing) return;
    mediumHaptic();
    setSharing(true);
    let uri: string | null = null;
    try { uri = await captureView(cardRef.current); } catch (e) { console.log('[receipts] capture failed:', e); }
    await shareImage(uri, `${selected || 'everyone'}-receipt.png`, text);
    setSharing(false);
  };

  const tabs = [{ key: EVERYONE, label: 'Everyone' }, ...people.map((p) => ({ key: p, label: p }))];

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Receipts', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabsScroll} contentContainerStyle={s.tabs}>
        {tabs.map((t) => (
          <Button key={t.key || 'everyone'} variant="filter" size="small" active={selected === t.key} label={t.label}
            onPress={() => { lightHaptic(); setSelected(t.key); }} />
        ))}
      </ScrollView>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.content}>
        {records.length === 0 ? (
          <Text style={s.empty}>No expenses yet.</Text>
        ) : (
          // This exact view is what Share image captures, so the picture matches the page.
          <View ref={cardRef} collapsable={false} style={{ backgroundColor: C.bg }}>
            <ReceiptFrame>
              {selected === EVERYONE ? (
                <EveryoneReceiptContent people={people} receipts={receipts} settlements={settlement} currency={currency} title={title} subtitle={subtitle} mode={mode} />
              ) : receipts[selected] ? (
                <PersonReceiptContent person={selected} index={Math.max(0, people.indexOf(selected))} receipt={receipts[selected]} currency={currency} title={title} subtitle={subtitle} />
              ) : null}
            </ReceiptFrame>
          </View>
        )}
      </ScrollView>

      {records.length > 0 && (
        <View style={s.footer}>
          <Button variant="primary" size="big" label={sharing ? 'Making image…' : 'Share image'} icon={<SendIcon color={C.text} size={18} />}
            onPress={handleShare} disabled={sharing} />
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  tabsScroll: { flexGrow: 0 },
  tabs: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  content: { paddingVertical: 8, paddingBottom: 24 },
  empty: { ...Type.cardDesc, color: C.textSub, textAlign: 'center', marginTop: 40 },
  footer: { padding: 16, paddingTop: 8 },
});
