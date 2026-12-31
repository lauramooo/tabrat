import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityFeed } from '@/components/ActivityFeed';
import { EmptyStateIcon, SettingsIcon } from '@/components/FigmaIcons';
import { BalanceDetailsModal, type SettleUpStep } from '@/components/BalanceDetailsModal';
import { Button, CopiedToastHost } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { useActivity, usePaymentNotices, type PaymentNotice } from '@/utils/useActivity';
import type { ActivityItem } from '@/types';
import { usePullToRefresh } from '@/utils/usePullToRefresh';

// The Activity tab: what's new on top, then the rest by week and month.
export default function ActivityScreen() {
  const router = useRouter();
  const { items } = useActivity();
  const notices = usePaymentNotices();
  const refreshControl = usePullToRefresh();
  const { markActivitySeen, setActivityHidden, dismissPaymentNotices, restorePaymentNotice } = useSplitStore();
  // A payment someone else recorded to you is a row like the rest, until answered; tapping it opens the yellow sheet.
  const [sheet, setSheet] = useState<SettleUpStep | null>(null);
  const rows = useMemo(() => [...notices.map(noticeRow), ...items].sort((a, b) => b.at - a.at), [notices, items]);
  const openNotice = (a: ActivityItem) => {
    if (!a.id.startsWith(NOTICE)) return false;
    setSheet({ to: 'notice', ids: [a.id.slice(NOTICE.length)] });
    return true;
  };

  // Swiped away: a payment notice is closed (the payment still counts), any other row leaves the list. Gives back its undo.
  const deleteRow = (a: ActivityItem) => {
    if (a.id.startsWith(NOTICE)) {
      const id = a.id.slice(NOTICE.length);
      dismissPaymentNotices([id]);
      return () => restorePaymentNotice(id);
    }
    setActivityHidden(a.id, true);
    return () => setActivityHidden(a.id, false);
  };

  // Opening the page doesn't clear its dots while you're looking at it; leaving (or Mark all read) does.
  useFocusEffect(useCallback(() => () => markActivitySeen(), [markActivitySeen]));

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      {/* Clear of the tab bar. */}
      <CopiedToastHost bottom={TOAST_ABOVE_TABS}>
      <View style={s.header}>
        <Text style={s.headerTitle}>Activity</Text>
        {/* Straight to which notifications you get. */}
        <Button variant="secondary" size="small" label="" style={{ alignSelf: 'center' }} icon={<SettingsIcon />} onPress={() => router.push('/settings/notifications' as any)} />
      </View>

      {rows.length === 0 ? (
        <ScrollView refreshControl={refreshControl} contentContainerStyle={s.empty} showsVerticalScrollIndicator={false}>
          <EmptyStateIcon size={52} />
          <Text style={s.emptyTitle}>All quiet</Text>
          <Text style={s.emptyDesc}>Payments, nudges and what happens in your trips and homes show up here.</Text>
        </ScrollView>
      ) : (
        <ScrollView refreshControl={refreshControl} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <ActivityFeed items={rows} onMarkRead={markActivitySeen} onPressItem={openNotice} onDelete={deleteRow} />
        </ScrollView>
      )}
      </CopiedToastHost>
      {sheet && <BalanceDetailsModal owedToMe={[]} iOwe={[]} initialStep={sheet} onOpen={() => {}}
        onOpenGroup={(g) => router.push(g.type === 'trip' ? { pathname: '/trip/[id]', params: { id: g.id } } : { pathname: '/home/[id]', params: { id: g.id } })}
        onClose={() => setSheet(null)} />}
    </SafeAreaView>
  );
}

const NOTICE = 'notice:';

/** A payment notice as an Activity row: their bubble, what they say, the group, the amount coming in. */
function noticeRow(n: PaymentNotice): ActivityItem {
  return {
    id: NOTICE + n.id, at: Date.parse(n.date) || 0, kind: 'payment', tier: 'involves', who: n.from,
    title: `${n.from} says they paid you`, text: `${n.from} says they paid you`, sub: `On ${n.group.name}`,
    amount: n.amount, currency: n.currency, incoming: true, target: { type: n.group.type, id: n.group.id },
  };
}

// The toast's lift on a tab's page, above the tab bar (the page keeps 90 clear for it).
const TOAST_ABOVE_TABS = 110;

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg, paddingBottom: 90 },
  // The same big title as the other tabs (Tabs, Rats), with Settings at its right.
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 10 },
  headerTitle: { ...Type.display, color: C.text },
  content: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.sm, paddingBottom: Spacing.xxxl },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 32 },
  emptyTitle: { ...Type.emptyTitle, color: C.text, textAlign: 'center' },
  emptyDesc: { ...Type.cardDesc, color: C.textSub, textAlign: 'center' },
});
