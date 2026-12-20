import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BillTypeIcon, EmptyStateIcon, HomeTypeIcon, RatIcon, TripTypeIcon } from '@/components/FigmaIcons';
import { ActivityLog, type ActivityEntry } from '@/components/ActivityLog';
import { IconBadge } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmtMonthDay } from '@/utils/date';
import { sameName, useMyName } from '@/utils/sortPeople';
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
  const homes = useSplitStore((s) => s.homes);
  const friends = useSplitStore((s) => s.friends);
  const myName = useMyName();
  const markActivitySeen = useSplitStore((s) => s.markActivitySeen);

  // Opening the page doesn't clear its dots while you're looking at it; leaving does.
  useFocusEffect(useCallback(() => () => markActivitySeen(), [markActivitySeen]));

  const open = (target?: ActivityItem['target']) => {
    if (!target) return;
    if (target.type === 'trip' && target.id) router.push({ pathname: '/trip/[id]', params: { id: target.id } });
    else if (target.type === 'home' && target.id) router.push({ pathname: '/home/[id]', params: { id: target.id } });
    else if (target.type === 'rats') router.navigate('/rats' as any);
  };

  const empty = needsYou.length === 0 && items.length === 0;
  const fresh = items.filter(isNew);
  const earlier = items.filter((a) => !isNew(a));

  // Anything from a group wears the group's photo (or its type's icon); the rest is a bill or a rat. Sized
  // as the avatar beside a bill's activity, since the rows are set the same.
  const badge = (target?: ActivityItem['target']) => {
    const { bg, fg, Icon } = BADGE[target?.type ?? 'bill'];
    const photoUri = target?.type === 'trip' ? trips.find((t) => t.id === target.id)?.photoUri : undefined;
    return <IconBadge size={24} bg={bg} photoUri={photoUri}><Icon color={fg} size={12} /></IconBadge>;
  };

  // Each row is a sentence; read it as a bill's activity is set: the bubble of whoever it starts with,
  // and every rat's name (and a leading "You") in bold. A sentence about no one keeps its group's badge.
  const peopleOf = (target?: ActivityItem['target']) =>
    target?.type === 'trip' ? trips.find((x) => x.id === target.id)?.people ?? []
    : target?.type === 'home' ? homes.find((x) => x.id === target.id)?.members ?? []
    : friends.map((f) => f.name);
  const allNames = [...new Set([
    ...(myName ? [myName] : []), ...friends.map((f) => f.name),
    ...trips.flatMap((x) => x.people ?? []), ...homes.flatMap((x) => x.members),
  ].filter((n) => n.trim()))].sort((x, y) => y.length - x.length);
  const escape = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // A name on its own, not inside a longer word: what's before it is captured, since look-behind isn't everywhere.
  const namesRe = allNames.length ? new RegExp(`(^|[^\\w])(${allNames.map(escape).join('|')})(?![\\w])`, 'g') : null;
  const read = (text: string, target?: ActivityItem['target']): Pick<ActivityEntry, 'who' | 'lead' | 'parts'> => {
    const parts: ActivityEntry['parts'] = [];
    let rest = text;
    let who: string | undefined;
    if (/^You\b/.test(rest)) { who = myName ?? undefined; parts.push({ t: 'You', bold: true }); rest = rest.slice(3); }
    const startsWithName = parts.length === 0;
    let last = 0;
    for (const m of namesRe ? rest.matchAll(namesRe) : []) {
      const at = m.index! + m[1].length;
      if (at > last) parts.push({ t: rest.slice(last, at) });
      parts.push({ t: m[2], bold: true });
      if (startsWithName && !who && at === 0) who = m[2];
      last = at + m[2].length;
    }
    if (last < rest.length) parts.push({ t: rest.slice(last) });
    if (!who) return { lead: badge(target), parts };
    const order = peopleOf(target);
    return { who: { name: who, index: Math.max(order.findIndex((n) => sameName(n, who!)), 0) }, parts };
  };

  const entry = (a: ActivityItem): ActivityEntry => ({
    key: a.id,
    ...read(a.text, a.target),
    date: fmtMonthDay(new Date(a.at)),
    right: isUnseen(a) ? <View style={s.unseen} /> : undefined,
    onPress: a.target ? () => open(a.target) : undefined,
  });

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
        // Plain rows, as under a bill's receipt: no cards.
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <ActivityLog label="NEEDS YOU" entries={needsYou.map((n) => ({
            key: n.id, ...read(n.text, n.target), sub: `${n.group} · tap to confirm`,
            date: fmtMonthDay(n.date), onPress: () => open(n.target),
          }))} />
          <ActivityLog label="NEW" entries={fresh.map(entry)} />
          {/* The label only earns its place when there's something above to tell this apart from. */}
          <ActivityLog label={needsYou.length > 0 || fresh.length > 0 ? 'EARLIER' : 'ACTIVITY'} entries={earlier.map(entry)} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  // Each section's own top margin spaces them; the first sits just under the header.
  content: { paddingHorizontal: Spacing.screen, paddingBottom: Spacing.xxxl },
  // Marks something new that somebody else did.
  unseen: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.yellow, borderWidth: 2, borderColor: C.text },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 32 },
  emptyTitle: { ...Type.emptyTitle, color: C.text, textAlign: 'center' },
  emptyDesc: { ...Type.cardDesc, color: C.textSub, textAlign: 'center' },
});
