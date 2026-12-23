import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BorderlessButton } from 'react-native-gesture-handler';
import Animated, {
  interpolate, Extrapolation, LinearTransition, runOnJS, useAnimatedReaction, useAnimatedScrollHandler,
  useAnimatedStyle, useSharedValue, type SharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CHEESE, CHEESE_RATIO } from '@/components/AppTitle';
import { AvatarStrip } from '@/components/AvatarStrip';
import { BalanceCard } from '@/components/BalanceCard';
import { PressBtn } from '@/components/PressBtn';
import { BillCard } from '@/components/BillCard';
import { BellButton } from '@/components/BellButton';
import { RemindModal } from '@/components/RemindModal';
import { SettleDebtsModal } from '@/components/SettleDebtsModal';
import { EmptyStateIcon, HomePartyRatArt, HomeTypeIcon, PinIcon, SortIcon, TripTypeIcon } from '@/components/FigmaIcons';
import { Card, PlusButton, SectionLabel } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { pullReminders } from '@/lib/reminders';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { useActivity } from '@/utils/useActivity';
import { usePinnedFirst } from '@/utils/usePinnedFirst';
import { useMyName } from '@/utils/sortPeople';
import { useMyDebts, type MyDebt } from '@/utils/useMyDebts';
import { balanceText, useMyBalances, type Balance, type ItemBalance } from '@/utils/useMyBalances';

// The cover on top, and under it just enough for the amount over the bubbles.
const COVER_HEIGHT = 92;
const COVER_BODY_HEIGHT = 74;
// Bills are list rows rather than a carousel; this many show before "see all".
const BILLS_SHOWN = 3;
// Negative: a card shrinks toward its centre when it isn't in focus, which leaves a gap on each side of it,
// so the cards are pulled together by that much to sit a few pixels apart.
const CAROUSEL_GAP = -12;
// The card in focus sits this far in from the left edge, so the one just swiped past still peeks out
// behind it; the others shrink to this fraction of its size.
const CAROUSEL_LEAD = Spacing.screen * 2;
const CAROUSEL_SIDE_SCALE = 0.8;
// Bubbles a trip card shows before the last becomes "+N" — keeps them clear of the balance label.
const COVER_MAX_BUBBLES = 5;
// The cheese before the greeting, about as tall as its capitals.
const CHEESE_SIZE = 30;
// How a card slides into its new spot when pinning reorders a section.
const REORDER = LinearTransition.duration(300);

/** How many different people are on the other end of these debts. */
function ratCount(debts: MyDebt[], side: 'from' | 'to') {
  return new Set(debts.map((d) => d.debt[side].toLowerCase())).size;
}

// The tinted cards up top: everything the user is owed, then everything they owe, across their open
// trips, homes and bills. A side that's zero is left out. Tapping one opens the reminder or the
// settle-up pop-up.
function BalanceCards({ owe, owed, currency, owedRats, oweRats, onRemind, onSettle }: Balance & {
  owedRats: number; oweRats: number; onRemind: () => void; onSettle: () => void;
}) {
  const sides = [
    { side: 'owed' as const, amount: owed, rats: owedRats, onPress: onRemind },
    { side: 'owe' as const, amount: owe, rats: oweRats, onPress: onSettle },
  ].filter((x) => x.amount > 0.005);
  return (
    <View style={s.balanceCards}>
      {sides.map((x) => <BalanceCard key={x.side} {...x} currency={currency} />)}
    </View>
  );
}

// A gesture-handler button, so tapping the pin doesn't also open the card it sits on.
function PinButton({ color, pinned, onToggle, style }: {
  color: string; pinned: boolean; onToggle: () => void; style?: React.ComponentProps<typeof BorderlessButton>['style'];
}) {
  return (
    <BorderlessButton style={style} hitSlop={10} onPress={() => { selectionHaptic(); onToggle(); }}>
      <PinIcon color={color} size={15} filled={pinned} />
    </BorderlessButton>
  );
}

// A group carousel card (a trip or a home): cover photo, or the type's color, across the top half with
// a trip/home chip and a pin in its corners (a home without a photo shows its party rat) and the icon and name over it; then who's in it and where the user stands.
function CoverCard({ title, kind, photoUri, bg, fg, Icon, names, balance, width, pinned, onTogglePin, onPress }: {
  title: string;
  /** Trip or home — shown in a chip in the cover's corner, since both share one carousel. */
  kind: string;
  photoUri?: string | null; bg: string; fg: string;
  Icon: (p: { color?: string; size?: number }) => React.ReactNode;
  names: string[]; balance: ItemBalance; width: number;
  pinned: boolean; onTogglePin: () => void; onPress: () => void;
}) {
  // Remembers a photo that failed to load (a stale web blob: URI after reload) — falls back to the color.
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const showPhoto = !!photoUri && photoUri !== failedPhoto;
  const { label, amount } = balanceText(balance);
  const ink = showPhoto ? C.bg : fg;

  return (
    // The pin is a sibling of the card, not a child: on web both render as <button>, and buttons can't nest.
    <View style={{ width }}>
    <Card row={false} padding={0} radius={Radius.lg} strokeOver style={s.coverCard} onPress={onPress} pressBorderColor={bg}>
      <View style={[s.cover, { backgroundColor: bg }]}>
        {!showPhoto && kind === 'Home' && (
          <View style={s.coverArt} pointerEvents="none"><HomePartyRatArt width={width} height={COVER_HEIGHT} color={fg} /></View>
        )}
        {showPhoto ? (
          <>
            <Image source={{ uri: photoUri! }} style={StyleSheet.absoluteFill} onError={() => setFailedPhoto(photoUri!)} />
            <LinearGradient colors={['transparent', C.scrim]} style={StyleSheet.absoluteFill} />
          </>
        ) : null}
        <View style={[s.chip, s.kindChip]}><Text style={[s.meta, { color: fg }]}>{kind}</Text></View>
        <View style={s.titleRow}>
          {!showPhoto && <Icon color={fg} size={16} />}
          <Text style={[s.name, { color: ink }]} numberOfLines={1}>{title}</Text>
        </View>
      </View>
      <View style={s.coverBody}>
        {amount != null && <Text style={[s.coverAmount, s.alignEnd]} numberOfLines={1}>{fmt(amount, balance.currency)}</Text>}
        {/* The bubbles share a line with the label — capped so they never run into it. */}
        <View style={s.coverBalanceRow}>
          <AvatarStrip names={names} size={22} align="left" ringColor={C.card} max={COVER_MAX_BUBBLES} style={s.inlineBubbles} />
          <Text style={s.meta}>{label}</Text>
        </View>
      </View>
    </Card>
    <PinButton color={ink} pinned={pinned} onToggle={onTogglePin} style={s.pin} />
    </View>
  );
}

// A section's label with "see all" on the right, which opens that section's own tab.
function SectionHeader({ label, onSeeMore }: { label: string; onSeeMore: () => void }) {
  return (
    <View style={s.sectionHeader}>
      <SectionLabel style={s.sectionTitle}>{label}</SectionLabel>
      <PressBtn onPress={() => { selectionHaptic(); onSeeMore(); }} hitSlop={8} activeOpacity={0.7} style={s.seeMore}>
        <Text style={s.seeMoreText}>see all</Text>
        {/* The who-pays-who arrow: SortIcon turned to point right. */}
        <View style={{ transform: [{ rotate: '90deg' }] }}>
          <SortIcon size={12} color={C.textDim} />
        </View>
      </PressBtn>
    </View>
  );
}

// A card in the carousel: full size while it's the one in focus, shrinking as it's swiped away from it.
function CarouselItem({ index, interval, scrollX, children }: {
  index: number; interval: number; scrollX: SharedValue<number>; children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const at = scrollX.value / interval - index;
    return { transform: [{ scale: interpolate(at, [-1, 0, 1], [CAROUSEL_SIDE_SCALE, 1, CAROUSEL_SIDE_SCALE], Extrapolation.CLAMP) }] };
  });
  return <Animated.View style={[style, { marginRight: CAROUSEL_GAP }]}>{children}</Animated.View>;
}

// Cards keep a fixed width and snap one at a time; the one in focus is the biggest and sits a little in
// from the left edge, with the next peeking in on the right and the last one swiped past on the left.
// A tick of haptics each time focus moves to another card.
function Carousel({ label, count, frontKey, onSeeMore, children }: {
  label: string; count: number;
  /** The first card's id — when pinning brings a different card to the front, scroll back to show it. */
  frontKey?: string;
  onSeeMore: () => void; children: (card: { width: number; item: (index: number, node: React.ReactNode) => React.ReactNode }) => React.ReactNode;
}) {
  const { width: screenWidth } = useWindowDimensions();
  const scrollRef = useRef<Animated.ScrollView>(null);
  const scrollX = useSharedValue(0);
  useEffect(() => { scrollRef.current?.scrollTo({ x: 0, animated: true }); }, [frontKey]);
  const cardWidth = Math.round(screenWidth * 0.5);
  const interval = cardWidth + CAROUSEL_GAP;
  const onScroll = useAnimatedScrollHandler((e) => { scrollX.value = e.contentOffset.x; });
  useAnimatedReaction(
    () => Math.round(scrollX.value / interval),
    (now, before) => { if (before != null && now !== before) runOnJS(selectionHaptic)(); },
  );
  return (
    <View style={s.section}>
      <SectionHeader label={label} onSeeMore={onSeeMore} />
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        scrollEnabled={count > 1}
        showsHorizontalScrollIndicator={false}
        // Room after the last card, so it too can be swiped into focus.
        contentContainerStyle={[s.carousel, { paddingRight: Math.max(Spacing.screen, screenWidth - CAROUSEL_LEAD - cardWidth) }]}
        snapToInterval={interval}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        {children({
          width: cardWidth,
          item: (index, node) => <CarouselItem key={index} index={index} interval={interval} scrollX={scrollX}>{node}</CarouselItem>,
        })}
      </Animated.ScrollView>
    </View>
  );
}

// The last card of the groups carousel: the same size as a group's, dashed and empty, to start one —
// the home's party rat peeking up from the bottom, a plus, and a line on what a group is.
function NewGroupCard({ width, onPress }: { width: number; onPress: () => void }) {
  return (
    <PressBtn onPress={onPress} activeOpacity={0.7} noShadow style={[s.newGroup, { width }]} accessibilityLabel="Create a group">
      <View style={s.newGroupArt} pointerEvents="none"><HomePartyRatArt width={width} height={COVER_HEIGHT + COVER_BODY_HEIGHT} color={C.yellowPressed} /></View>
      <PlusButton />
      <Text style={s.newGroupTitle}>Create a group</Text>
    </PressBtn>
  );
}

// The Home tab — the app opens here: where the user stands overall, then their open trips, bills and homes.
export default function HomeTab() {
  const router = useRouter();
  const { loadSplit, togglePin } = useSplitStore();
  // Opens the Tabs tab already filtered; `t` makes every link a fresh arrival so the filter re-applies.
  const seeAll = (filter: 'bills' | 'groups') => router.navigate({ pathname: '/tabs', params: { filter, t: String(Date.now()) } } as any);
  const pinned = useSplitStore((st) => st.pinned) ?? {};
  const pinnedFirst = usePinnedFirst();
  const { badge, dot } = useActivity();
  const balances = useMyBalances();
  const { trips, bills, homes, total } = balances;
  const { owedToMe, iOwe } = useMyDebts(balances);
  const [sheet, setSheet] = useState<'remind' | 'settle' | null>(null);
  // Reminders other people sent show up on the bell without waiting for a restart.
  useFocusEffect(useCallback(() => { pullReminders(); }, []));
  const myName = useMyName();
  const hasBalance = total.owe > 0.005 || total.owed > 0.005;
  const isEmpty = trips.length === 0 && bills.length === 0 && homes.length === 0;
  // Homes and trips share the Groups carousel — homes first, as before, until pinning reorders them.
  const groups = pinnedFirst([
    ...homes.map(({ home, ...balance }) => ({
      id: home.id, kind: 'Home', title: home.name, photoUri: home.photoUri, names: home.members, balance,
      bg: C.homeBg, fg: C.homeFg, Icon: HomeTypeIcon,
      onPress: () => router.push({ pathname: '/home/[id]', params: { id: home.id } } as any),
    })),
    ...trips.map(({ trip, ...balance }) => ({
      id: trip.id, kind: 'Trip', title: trip.name, photoUri: trip.photoUri, names: trip.people ?? [], balance,
      bg: C.tripBg, fg: C.tripFg, Icon: TripTypeIcon,
      onPress: () => router.push({ pathname: '/trip/[id]', params: { id: trip.id } }),
    })),
  ], (g) => g.id);

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <View style={s.headerRow}>
          <View style={s.greeting}>
            {/* The app icon's cheese. Not tappable yet — it'll open a little game later. */}
            <Image source={CHEESE} resizeMode="contain" style={s.cheese} accessibilityIgnoresInvertColors />
            <Text style={s.headerTitle} numberOfLines={1}>{myName ? `Hi ${myName}` : 'Hi'}</Text>
          </View>
          <View style={s.headerIcons}>
            <BellButton count={badge} dot={dot} onPress={() => { selectionHaptic(); router.push('/activity' as any); }} />
          </View>
        </View>
      </View>

      {isEmpty ? (
        <View style={s.empty}>
          <EmptyStateIcon size={52} />
          <Text style={s.emptyTitle}>Nothing open</Text>
          <Text style={s.emptyDesc}>Split a bill, start a trip, or set up a home to see it here.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          {hasBalance && <View style={s.balanceWrap}><BalanceCards {...total} owedRats={ratCount(owedToMe, 'from')} oweRats={ratCount(iOwe, 'to')} onRemind={() => setSheet('remind')} onSettle={() => setSheet('settle')} /></View>}

          <Carousel label="GROUPS" count={groups.length + 1} frontKey={groups[0]?.id} onSeeMore={() => seeAll('groups')}>
            {({ width, item }) => [
              ...groups.map(({ id, onPress, ...group }, i) => item(i, (
                <Animated.View key={id} layout={REORDER}>
                  <CoverCard
                    {...group}
                    width={width}
                    pinned={!!pinned[id]}
                    onTogglePin={() => togglePin(id)}
                    onPress={() => { selectionHaptic(); onPress(); }}
                  />
                </Animated.View>
              ))),
              item(groups.length, <NewGroupCard width={width} onPress={() => { selectionHaptic(); router.push('/trip/new' as any); }} />),
            ]}
          </Carousel>

          {bills.length > 0 && (
            <View style={s.section}>
              <SectionHeader label="BILLS" onSeeMore={() => seeAll('bills')} />
              <View style={s.list}>
                {bills.slice(0, BILLS_SHOWN).map(({ bill, ...balance }) => (
                  <BillCard
                    key={bill.id}
                    bill={bill}
                    balance={balance}
                    onPress={() => {
                      if (!bill.items || !bill.fullPeople) return;
                      mediumHaptic(); loadSplit(bill, true); router.push('/summary');
                    }}
                  />
                ))}
              </View>
            </View>
          )}

        </ScrollView>
      )}

      {sheet === 'remind' && <RemindModal debts={owedToMe} onClose={() => setSheet(null)} />}
      {sheet === 'settle' && <SettleDebtsModal debts={iOwe} onClose={() => setSheet(null)} />}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg, paddingBottom: 90 },
  header: { paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerIcons: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  greeting: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexShrink: 1, marginRight: Spacing.md },
  cheese: { height: CHEESE_SIZE, width: CHEESE_SIZE * CHEESE_RATIO },
  headerTitle: { ...Type.display, color: C.text, flexShrink: 1 },

  content: { paddingTop: 12, paddingBottom: 16 },

  balanceWrap: { paddingHorizontal: Spacing.screen, marginBottom: Spacing.xxxl },
  balanceCards: { gap: Spacing.md },

  section: { marginBottom: Spacing.xxxl + Spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, marginHorizontal: Spacing.screen },
  // Home's section headings are the one bold, black exception.
  sectionTitle: { ...Type.h3, fontSize: 17, color: C.text, letterSpacing: 0 },
  seeMore: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  seeMoreText: { ...Type.pillLabel, color: C.textDim },
  carousel: { paddingLeft: CAROUSEL_LEAD, alignItems: 'center' },
  newGroup: {
    height: COVER_HEIGHT + COVER_BODY_HEIGHT, borderRadius: Radius.lg, borderWidth: 1.5, borderColor: C.yellowPressed,
    borderStyle: 'dashed', backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, overflow: 'hidden',
  },
  // The rat fills the whole card, behind the plus and the words.
  newGroupArt: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.45 },
  newGroupTitle: { ...Type.pillLabel, color: C.text },

  list: { gap: 8, paddingHorizontal: Spacing.screen },

  coverCard: { height: COVER_HEIGHT + COVER_BODY_HEIGHT, overflow: 'hidden' },
  pin: { position: 'absolute', top: Spacing.md, right: Spacing.md, zIndex: 1 },
  kindChip: { position: 'absolute', top: Spacing.sm, left: Spacing.md },
  chip: { backgroundColor: C.bg, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 2 },
  // The home's placeholder drawing (its rat, close up), filling the cover.
  coverArt: { position: 'absolute', left: 0, right: 0, bottom: 0, opacity: 0.3 },
  cover: { height: COVER_HEIGHT, justifyContent: 'flex-end', paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  // The amount and the balance line sit as one block in the middle of the card's lower half,
  // rather than pushed down against its bottom edge.
  coverBody: { flex: 1, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, justifyContent: 'center', gap: 2 },
  coverBalanceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  // Tight lineHeight: Poppins' default line box leaves a big gap above the label under it.
  coverAmount: { ...Type.h3, color: C.text, lineHeight: 24 },
  alignEnd: { alignSelf: 'flex-end' },
  // The bubble strip's own top margin would push it off-center next to a line of text.
  inlineBubbles: { marginTop: 0 },

  // Shared by every card on this page so they read as one set: names (colored per card) …
  name: { ...Type.pillLabel, flexShrink: 1 },
  // … and the small print — balance labels, bill dates, the trip/home chip.
  meta: { ...Type.caption, color: C.textDim },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: 12 },
  emptyTitle: { ...Type.emptyTitle, color: C.text },
  emptyDesc: { ...Type.bodySmall, color: C.textSub, textAlign: 'center', lineHeight: 24, minHeight: 66 },
});
