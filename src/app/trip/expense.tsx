import { PressBtn } from '@/components/PressBtn';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CircleIconButton, IconBadge } from '@/components/design';
import { CameraIcon, PencilIcon, ReceiptIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { fmtDate } from '@/utils/date';
import { convertToBase, getExchangeRates } from '@/utils/currency';
import { billFitsGroup } from '@/utils/sortPeople';
import type { SplitRecord } from '@/types';
import { mediumHaptic, selectionHaptic, lightHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

export default function ExpenseScreen() {
  const { tripId, showImport: showImportParam } = useLocalSearchParams<{ tripId: string; showImport?: string }>();
  const router = useRouter();
  const { startTripEntry, history, trips, linkTabToTrip } = useSplitStore();
  const [showImport, setShowImport] = useState(showImportParam === 'true');
  const trip = trips.find((t) => t.id === tripId);

  // Only standalone bills where everyone on the bill is on this trip — anyone else would show up
  // in who owes who as a stranger to the trip.
  const importableTabs = useMemo(
    () => history
      .filter((r) => billFitsGroup(r, trip?.people ?? []))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [history, trip?.people],
  );

  const handleUploadReceipt = () => {
    mediumHaptic();
    startTripEntry(tripId!);
    router.push('/upload');
  };

  const handleManual = () => {
    mediumHaptic();
    router.push({ pathname: '/trip/manual-entry' as any, params: { tripId: tripId! } });
  };

  const handleImport = async (tab: SplitRecord) => {
    lightHaptic();
    const from = tab.currency ?? 'USD';
    const base = trip?.currency ?? 'USD';
    const rates = from !== base ? await getExchangeRates(base) : null;
    linkTabToTrip(tab.id, tripId!, (amount) => convertToBase(amount, from, base, rates));
    router.back();
  };

  if (showImport) {
    return (
      <SafeAreaView style={s.safe} edges={['bottom']}>
        <CircleIconButton variant="back" size={20} color={C.primary} label="Back" labelStyle={s.backText}
          onPress={() => setShowImport(false)} style={s.backRow} />
        <Text style={s.importTitle}>Link a bill</Text>
        <Text style={s.importHint}>Bills where everyone is on this trip. Anyone already marked paid stays paid.</Text>
        <ScrollView contentContainerStyle={s.importList}>
          {importableTabs.length === 0 ? (
            <View style={s.emptyWrap}>
              <ReceiptIcon size={40} color={C.textDim} />
              <Text style={s.emptyText}>No bills with only this trip&apos;s people</Text>
            </View>
          ) : (
            importableTabs.map((tab) => (
              <PressBtn
                key={tab.id}
                style={s.importCard}
                onPress={() => handleImport(tab)}
                activeOpacity={0.75}
              >
                <IconBadge size={38} bg={C.primaryDim}>
                  <ReceiptIcon size={20} color={C.primary} />
                </IconBadge>
                <View style={{ flex: 1 }}>
                  <Text style={s.importName} numberOfLines={1}>{tab.restaurantName || 'Receipt'}</Text>
                  <Text style={s.importMeta} numberOfLines={1}>
                    {[tab.receiptDate ? fmtDate(tab.receiptDate) || tab.receiptDate : '', tab.people.join(', ')].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={s.importTotal}>{fmt(tab.total, tab.currency)}</Text>
              </PressBtn>
            ))
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <ScrollView contentContainerStyle={s.content}>
        <OptionCard
          iconNode={<CameraIcon color={C.primary} size={22} />}
          title="Upload receipt"
          desc="Scan or upload a photo to auto-fill items"
          onPress={handleUploadReceipt}
        />
        <OptionCard
          iconNode={<PencilIcon color={C.primary} size={22} />}
          title="Enter manually"
          desc="Type in items and amounts yourself"
          onPress={handleManual}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function OptionCard({
  iconNode, title, desc, onPress,
}: {
  iconNode: React.ReactNode; title: string; desc: string; onPress: () => void;
}) {
  return (
    <PressBtn style={s.optionCard} onPress={onPress} activeOpacity={0.8}>
      <IconBadge size={48} bg={C.primaryDim}>
        {iconNode}
      </IconBadge>
      <View style={{ flex: 1 }}>
        <Text style={s.optionTitle}>{title}</Text>
        <Text style={s.optionDesc}>{desc}</Text>
      </View>
    </PressBtn>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { padding: 16, gap: 12, paddingTop: 20 },

  optionCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: C.card, borderRadius: 14,
    padding: 16,
  },
  optionTitle: { ...Type.button, color: C.text },
  optionDesc: { ...Type.cardDesc, color: C.textSub, marginTop: 2 },

  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  backText: { ...Type.labelMedium, color: C.primary },
  importTitle: { ...Type.h2, color: C.text, paddingHorizontal: 16, paddingBottom: 4 },
  importHint: { ...Type.cardDesc, color: C.textSub, paddingHorizontal: 16, paddingBottom: 8 },
  importList: { padding: 16, gap: 10 },

  importCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: C.card, borderRadius: 12, padding: 12,
  },
  importName: { ...Type.pillLabel, color: C.text },
  importMeta: { ...Type.cardDesc, color: C.textSub, marginTop: 1 },
  importTotal: { fontFamily: 'Poppins_900Black', fontSize: 18, color: C.text },

  emptyWrap: { alignItems: 'center', paddingTop: 60, gap: 12 },
  emptyText: { ...Type.cardDesc, color: C.textSub },
});
