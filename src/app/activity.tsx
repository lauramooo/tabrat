import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BillTypeIcon, EmptyStateIcon, HomeTypeIcon, RatIcon, TripTypeIcon } from '@/components/FigmaIcons';
import { Divider, IconBadge, ItemCard, ItemCaption, SectionLabel } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmtDate } from '@/utils/date';
import { selectionHaptic } from '@/utils/haptics';
import { useActivity } from '@/utils/useActivity';
import type { ActivityItem } from '@/types';

// What a row is about, which picks its badge — the same pairings the rest of the app uses.
const BADGE = {
  rats: { bg: C.yellow, fg: C.text, Icon: RatIcon },
  trip: { bg: C.tripBg, fg: C.tripFg, Icon: TripTypeIcon },
  home: { bg: C.homeBg, fg: C.homeFg, Icon: HomeTypeIcon },
  bill: { bg: C.billBg, fg: C.billFg, Icon: BillTypeIcon },
};

// Everything behind Home's bell: what needs you pinned on top, then a dated history of the rest.
export default function ActivityScreen() {
  const router = useRouter();
  const { needsYou, items, isNew, isUnseen } = useActivity();
  const trips = useSplitStore((s) => s.trips);
  const markActivitySeen = useSplitStore((s) => s.markActivitySeen);

  // Opening the page doesn't clear its dots while you're looking at it; leaving does.
  useFocusEffect(useCallback(() => () => markActivitySeen(), [markActivitySeen]));

  const open = (target?: ActivityItem['target']) => {
    if (!target) return;
    selectionHaptic();
    if (target.type === 'trip' && target.id) router.push({ pathname: '/trip/[id]', params: { id: target.id } });
    else if (target.type === 'home' && target.id) router.push({ pathname: '/home/[id]', params: { id: target.id } });
    else if (target.type === 'rats') router.navigate('/rats' as any);
  };

  const empty = needsYou.length === 0 && items.length === 0;
  const fresh = items.filter(isNew);
  const earlier = items.filter((a) => !isNew(a));

  // Anything from a group wears the group's photo (or its type's icon); the rest is a bill or a rat.
  const badge = (target?: ActivityItem['target']) => {
    const { bg, fg, Icon } = BADGE[target?.type ?? 'bill'];
    const photoUri = target?.type === 'trip' ? trips.find((t) => t.id === target.id)?.photoUri : undefined;
    return { bg, node: <IconBadge bg={bg} photoUri={photoUri}><Icon color={fg} size={16} /></IconBadge> };
  };

  const renderRow = (a: ActivityItem) => {
    const { bg, node } = badge(a.target);
    return (
      <ItemCard
        key={a.id}
        badge={node}
        meta={fmtDate(new Date(a.at))}
        title={a.text}
        titleLines={2}
        plain={!isNew(a)}
        right={isUnseen(a) ? <View style={s.unseen} /> : null}
        pressBorderColor={bg}
        onPress={a.target ? () => open(a.target) : undefined}
      />
    );
  };

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Activity', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />

      {empty ? (
        <View style={s.empty}>
          <EmptyStateIcon size={52} />
          <Text style={s.emptyTitle}>All quiet</Text>
          <Text style={s.emptyDesc}>Payments to confirm and what happens in your trips and homes show up here.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          {needsYou.length > 0 && (
            <View style={s.section}>
              <SectionLabel style={s.label}>NEEDS YOU</SectionLabel>
              <View style={s.list}>
                {needsYou.map((n) => {
                  const { bg, node } = badge(n.target);
                  return (
                    <ItemCard
                      key={n.id}
                      badge={node}
                      meta={fmtDate(n.date)}
                      title={n.text}
                      titleLines={2}
                      sub={<ItemCaption>{`${n.group} · tap to confirm`}</ItemCaption>}
                      right={null}
                      pressBorderColor={bg}
                      onPress={() => open(n.target)}
                    />
                  );
                })}
              </View>
            </View>
          )}

          {fresh.length > 0 && (
            <View style={s.section}>
              <SectionLabel style={s.label}>NEW</SectionLabel>
              <View style={s.list}>{fresh.map(renderRow)}</View>
            </View>
          )}

          {earlier.length > 0 && (
            <View style={s.section}>
              {/* The line and label only earn their place when there's something above to tell this apart from. */}
              {(needsYou.length > 0 || fresh.length > 0) && (
                <>
                  <Divider style={s.divider} />
                  <SectionLabel style={s.label}>EARLIER</SectionLabel>
                </>
              )}
              <View style={s.list}>{earlier.map(renderRow)}</View>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { paddingTop: 12, paddingBottom: Spacing.xxxl },
  section: { marginBottom: Spacing.xxxl },
  label: { marginHorizontal: Spacing.screen, marginBottom: Spacing.sm },
  list: { gap: 8, paddingHorizontal: Spacing.screen },
  divider: { marginHorizontal: Spacing.screen, marginBottom: Spacing.xxxl },
  // Marks something new that somebody else did.
  unseen: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.yellow, borderWidth: 2, borderColor: C.text },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 32 },
  emptyTitle: { ...Type.emptyTitle, color: C.text, textAlign: 'center' },
  emptyDesc: { ...Type.cardDesc, color: C.textSub, textAlign: 'center' },
});
