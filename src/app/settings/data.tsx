import { Stack } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SaveIcon } from '@/components/FigmaIcons';
import { Chevron, IconBadge, ListCard } from '@/components/design';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import type { SplitRecord } from '@/types';
import { everythingCsv, shareCsv } from '@/utils/exportCsv';
import { selectionHaptic } from '@/utils/haptics';

// Settings → Your data. Your ledger is yours: everything, as a spreadsheet, any time, free.
export default function DataSettingsScreen() {
  const exportEverything = () => {
    selectionHaptic();
    const { history, trips, homes } = useSplitStore.getState();
    const where = (r: SplitRecord) => (r.tripId ? trips.find((t) => t.id === r.tripId)?.name ?? 'Trip'
      : r.homeId ? homes.find((h) => h.id === r.homeId)?.name ?? 'Home' : 'Tab');
    void shareCsv('tab-rat-everything.csv', everythingCsv(history, where));
  };

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Your data', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <ListCard onPress={exportEverything} pressBorderColor={C.billBg}
          badge={<IconBadge bg={C.billBg}><SaveIcon color={C.billFg} size={16} /></IconBadge>}
          title="Export everything" sub="Every tab, trip and home as a CSV"
          right={<Chevron direction="right" />} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: Spacing.screen, paddingTop: 16, paddingBottom: 24 },
});
