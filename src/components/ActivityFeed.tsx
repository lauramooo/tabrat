import { useRouter } from 'expo-router';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { ActionPill } from '@/components/ActionPill';
import { Avatar } from '@/components/Avatar';
import { FriendsIcon, MoneyIcon, TrashIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { GroupBadge } from '@/components/GroupArt';
import { ReceiptBadge } from '@/components/TabRow';
import { Button, ListRow, ListRowFigure, ListRows, ROW_BADGE, RowBadge, SectionHeading, useShowToast } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { fmtMonthDay } from '@/utils/date';
import { groupRat, homeKind, tripKind } from '@/utils/groupKinds';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import { sameName, useMyName } from '@/utils/sortPeople';
import { useActivity } from '@/utils/useActivity';
import { useSwipeGuard } from '@/utils/useSwipeGuard';
import type { ActivityItem } from '@/types';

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
 * week and month, each a `ListRow` as the Rats tab's and All tabs' (no card, the circle big), tapping through to the
 * trip or home it's about. Unread is bold with a dot, read the lighter line-item text. `onMarkRead` puts "Mark all
 * read" on New; `onDelete` lets a row be swiped away.
 * `flat`: one list with no headings, every row dated (a rat's page, under its own Activity heading).
 */
export function ActivityFeed({ items, onMarkRead, flat, onPressItem, onDelete }: {
  items: ActivityItem[]; onMarkRead?: () => void; flat?: boolean;
  /** A row the page opens itself (a payment notice opens its sheet); true when it did, else the row goes to its target. */
  onPressItem?: (a: ActivityItem) => boolean;
  /** Takes the row off, giving back how to undo it (the Undo chip, on the page's `CopiedToastHost`). */
  onDelete?: (a: ActivityItem) => () => void;
}) {
  const router = useRouter();
  const { isNew, isUnseen } = useActivity();
  const trips = useSplitStore((s) => s.trips);
  const homes = useSplitStore((s) => s.homes);
  const friends = useSplitStore((s) => s.friends);
  const myName = useMyName();
  const showToast = useShowToast();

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

  // Who did it, as big as on the Rats tab; else what it's about, as All tabs has it: the group's photo or picture, or an icon.
  const lead = (a: ActivityItem) => {
    if (a.who && !(myName && sameName(a.who, myName))) return <Avatar name={a.who} index={indexOf(a.who, a.target)} size={ROW_BADGE} />;
    const trip = a.target?.type === 'trip' ? trips.find((t) => t.id === a.target!.id) : undefined;
    const home = a.target?.type === 'home' ? homes.find((h) => h.id === a.target!.id) : undefined;
    const photoUri = trip?.photoUri ?? home?.photoUri;
    if (a.kind === 'trip' || a.kind === 'home' || photoUri) {
      const kind = trip ? tripKind(trip) : home ? homeKind(home) : a.kind === 'home' ? 'home' : 'trip';
      return <GroupBadge size={ROW_BADGE} rat={groupRat(kind, trip ?? home)} kind={kind} photoUri={photoUri} />;
    }
    if (a.kind === 'rat') return <RowBadge Icon={FriendsIcon} bg={C.tripBg} fg={C.tripFg} />;
    if (a.kind === 'payment') return <RowBadge Icon={MoneyIcon} bg={C.billBg} fg={C.billFg} />;
    return <ReceiptBadge />;
  };

  const row = (a: ActivityItem, inNew: boolean) => {
    // New rows say how long ago when there's nothing else to say; older ones carry their date.
    const when = inNew ? (a.sub ? '' : ago(a.at)) : fmtMonthDay(new Date(a.at));
    const unread = isUnseen(a);
    const line = (guard: Guard) => (
      <ListRow key={a.id} plain={!unread} lead={lead(a)} title={a.title ?? a.text} titleLines={a.title ? 1 : 2}
        sub={[a.sub, when].filter(Boolean).join(' · ')}
        onPress={a.target && guard(() => { if (!onPressItem?.(a)) open(a.target); })}
        right={(
          <>
            {a.settle
              ? <Button variant="black" size="small" label="Settle up" style={{ alignSelf: 'center' }} onPress={() => open(a.target)} />
              : a.amount != null && <ListRowFigure plain={!unread} amount={`${a.incoming ? '+' : ''}${fmt(a.amount, a.currency)}`} />}
            {unread && <View style={s.unseen} />}
          </>
        )} />
    );
    if (!onDelete) return line((fn) => fn);
    return <DeletableRow key={a.id} onDelete={() => { const undo = onDelete(a); showToast({ action: { label: 'Undo', onPress: undo } }); }}>{line}</DeletableRow>;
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
          <View style={s.rows}><ListRows>{sec.rows.map((a) => row(a, sec.title === 'New'))}</ListRows></View>
        </View>
      ))}
    </>
  );
}

type Guard = (fn: () => void) => () => void;

// A row swiped left to its Delete, as a rat's to Remove.
function DeletableRow({ onDelete, children }: { onDelete: () => void; children: (guard: Guard) => React.ReactNode }) {
  const swipeRef = useRef<Swipeable>(null);
  const { swipeProps, guard } = useSwipeGuard(swipeRef);
  return (
    <Swipeable ref={swipeRef} {...swipeProps} overshootRight={false}
      renderRightActions={(p) => (
        <ActionPill progress={p} iconNode={(c) => <TrashIcon color={c} size={15} />} label="Delete" color={C.error}
          onPress={() => { lightHaptic(); swipeRef.current?.close(); onDelete(); }} />
      )}>
      {children(guard)}
    </Swipeable>
  );
}

const s = StyleSheet.create({
  section: { marginTop: Spacing.section },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm },
  markRead: { ...Type.lineItem, color: C.text },
  // The rows keep the page margins themselves (ListRow), so they run out past the page's.
  rows: { marginHorizontal: -Spacing.screen },
  // Marks something new that somebody else did.
  unseen: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.tripFg },
});
