import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { FriendsIcon, HomeTypeIcon, MoneyIcon, ReceiptIcon, TripTypeIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { Button, IconBadge, SectionHeading } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Badge, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { fmtMonthDay } from '@/utils/date';
import { selectionHaptic } from '@/utils/haptics';
import { sameName, useMyName } from '@/utils/sortPeople';
import { useActivity } from '@/utils/useActivity';
import type { ActivityItem, ActivityKind } from '@/types';

// What a row is about picks its badge when no one's bubble leads it.
const BADGE: Record<ActivityKind, { bg: string; fg: string; Icon: typeof ReceiptIcon }> = {
  bill: { bg: C.yellow, fg: C.text, Icon: ReceiptIcon },
  expense: { bg: C.yellow, fg: C.text, Icon: ReceiptIcon },
  rat: { bg: C.tripBg, fg: C.text, Icon: FriendsIcon },
  payment: { bg: C.billBg, fg: C.text, Icon: MoneyIcon },
  trip: { bg: C.tripBg, fg: C.text, Icon: TripTypeIcon },
  home: { bg: C.homeBg, fg: C.text, Icon: HomeTypeIcon },
};

const DAY = 24 * 60 * 60 * 1000;

// Midnight on this week's Monday.
function weekStart(now: Date) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

// The heading an older row goes under: this week, last week, then its month.
function periodOf(at: number, now: Date) {
  const thisWeek = weekStart(now);
  if (at >= thisWeek) return 'This week';
  if (at >= thisWeek - 7 * DAY) return 'Last week';
  const d = new Date(at);
  const month = d.toLocaleDateString(undefined, { month: 'long' });
  return d.getFullYear() === now.getFullYear() ? month : `${month} ${d.getFullYear()}`;
}

// "Just now", "5 minutes ago", "1 hour ago", "2 days ago" — for what's new.
function ago(at: number) {
  const mins = Math.floor((Date.now() - at) / 60000);
  if (mins < 1) return 'Just now';
  const [n, unit] = mins < 60 ? [mins, 'minute'] : mins < 60 * 24 ? [Math.floor(mins / 60), 'hour'] : [Math.floor(mins / (60 * 24)), 'day'];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}

/**
 * The Activity tab's list, shared with a rat's page (what's happened between you): what's new on top, then the rest by
 * week and month, each row tapping through to the trip or home it's about. `onMarkRead` puts "Mark all read" on New.
 * `flat`: one list with no headings, every row dated (a rat's page, under its own Activity heading).
 */
export function ActivityFeed({ items, onMarkRead, flat, onPressItem }: {
  items: ActivityItem[]; onMarkRead?: () => void; flat?: boolean;
  /** A row the page opens itself (a payment notice opens its sheet); true when it did, else the row goes to its target. */
  onPressItem?: (a: ActivityItem) => boolean;
}) {
  const router = useRouter();
  const { isNew, isUnseen } = useActivity();
  const trips = useSplitStore((s) => s.trips);
  const homes = useSplitStore((s) => s.homes);
  const friends = useSplitStore((s) => s.friends);
  const myName = useMyName();

  const open = (target?: ActivityItem['target']) => {
    if (!target) return;
    if (target.type === 'trip' && target.id) router.push({ pathname: '/trip/[id]', params: { id: target.id } });
    else if (target.type === 'home' && target.id) router.push({ pathname: '/home/[id]', params: { id: target.id } });
    else if (target.type === 'rats') router.navigate('/rats' as any);
    else if (target.type === 'payApps') router.push('/settings/money' as any);
  };

  const now = new Date();
  const fresh = flat ? [] : items.filter(isNew);
  const sections: { title: string; rows: ActivityItem[] }[] = flat ? [{ title: '', rows: items }] : fresh.length ? [{ title: 'New', rows: fresh }] : [];
  for (const a of flat ? [] : items.filter((x) => !isNew(x))) {
    const title = periodOf(a.at, now);
    const last = sections[sections.length - 1];
    if (last?.title === title) last.rows.push(a);
    else sections.push({ title, rows: [a] });
  }

  // A rat's bubble takes its colour from where they sit in the group it's about.
  const indexOf = (name: string, target?: ActivityItem['target']) => {
    const order = target?.type === 'trip' ? trips.find((x) => x.id === target.id)?.people ?? []
      : target?.type === 'home' ? homes.find((x) => x.id === target.id)?.members ?? []
      : friends.map((f) => f.name);
    return Math.max(order.findIndex((n) => sameName(n, name)), 0);
  };

  const lead = (a: ActivityItem) => {
    if (a.who && !(myName && sameName(a.who, myName))) return <Avatar name={a.who} index={indexOf(a.who, a.target)} size={Badge.size} />;
    const { bg, fg, Icon } = BADGE[a.kind] ?? BADGE.bill;
    const photoUri = a.target?.type === 'trip' ? trips.find((t) => t.id === a.target!.id)?.photoUri : undefined;
    return <IconBadge size={Badge.size} bg={bg} photoUri={photoUri}><Icon color={fg} size={16} /></IconBadge>;
  };

  const row = (a: ActivityItem, inNew: boolean) => {
    // New rows say how long ago when there's nothing else to say; older ones carry their date.
    const when = inNew ? (a.sub ? '' : ago(a.at)) : fmtMonthDay(new Date(a.at));
    const subLine = [a.sub, when].filter(Boolean).join(' · ');
    const body = (
      <>
        {lead(a)}
        <View style={s.words}>
          <Text style={s.title} numberOfLines={a.title ? 1 : 2}>{a.title ?? a.text}</Text>
          {!!subLine && <Text style={s.sub} numberOfLines={1}>{subLine}</Text>}
        </View>
        {a.settle
          ? <Button variant="black" size="small" label="Settle up" style={{ alignSelf: 'center' }} onPress={() => open(a.target)} />
          : a.amount != null && <Text style={s.amount}>{a.incoming ? '+' : ''}{fmt(a.amount, a.currency)}</Text>}
        {isUnseen(a) && <View style={s.unseen} />}
      </>
    );
    return a.target ? (
      <PressBtn key={a.id} style={s.row} activeOpacity={0.6} noShadow onPress={() => { selectionHaptic(); if (!onPressItem?.(a)) open(a.target); }}>{body}</PressBtn>
    ) : (
      <View key={a.id} style={s.row}>{body}</View>
    );
  };

  return (
    <>
      {sections.map((sec, i) => (
        <View key={sec.title} style={i > 0 && s.section}>
          {!flat && <View style={s.sectionHead}>
            <SectionHeading>{sec.title}</SectionHeading>
            {onMarkRead && sec.title === 'New' && fresh.some(isUnseen) && (
              <PressBtn noShadow activeOpacity={0.6} hitSlop={8} onPress={() => { selectionHaptic(); onMarkRead(); }}>
                <Text style={s.markRead}>Mark all read</Text>
              </PressBtn>
            )}
          </View>}
          {sec.rows.map((a) => row(a, sec.title === 'New'))}
        </View>
      ))}
    </>
  );
}

const s = StyleSheet.create({
  section: { marginTop: Spacing.section },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.xs },
  markRead: { ...Type.lineItem, color: C.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  words: { flex: 1 },
  title: { ...Type.lineItem, color: C.text },
  sub: { ...Type.cardDesc, color: C.textSub },
  amount: { ...Type.lineItem, color: C.text },
  // Marks something new that somebody else did.
  unseen: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.tripFg },
});
