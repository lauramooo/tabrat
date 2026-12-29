import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { CheeseIcon, RatIcon } from '@/components/FigmaIcons';
import { MouseTrap, PeekingRat, PlayChevron, peekSize } from '@/components/GameParts';
import { PressBtn } from '@/components/PressBtn';
import { SectionHeading, SegmentedToggle } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { bestLabel, fetchLeaderboard, GAME_IDS, getBest, sendBest, type GameId, type LeaderRow } from '@/lib/games';
import { selectionHaptic } from '@/utils/haptics';
import { LEVEL_COUNT, makeSet } from '@/utils/mathLevels';

// The rat grips the top of the first card, beside the title.
const RAT_W = 150;
const RAT = peekSize(RAT_W);
const CARD_HEIGHT = 128;

type Bests = Record<GameId, number>;
const NO_BESTS: Bests = { math: 0, sewer: 0, pack: 0, traps: 0 };

/**
 * The surprise behind the cheese on Home: four game cards, one on another, then the leaderboard — everyone who's
 * played, by first name and photo (`game_leaderboard`), never a username, a board per game. The top rat gets a
 * card of their own.
 */
export default function GamesScreen() {
  const router = useRouter();
  const [best, setBest] = useState<Bests>(NO_BESTS);
  const [board, setBoard] = useState<GameId>('math');
  const [rows, setRows] = useState<Record<GameId, LeaderRow[] | null>>({ math: null, sewer: null, pack: null, traps: null });
  const [failed, setFailed] = useState(false);
  // A problem from your Rat math level, on its card.
  const [sample, setSample] = useState('3 + 7');

  // Each time the page shows (back from a game too): your bests, sent up again in case one was made offline, then
  // every board.
  useFocusEffect(useCallback(() => {
    let live = true;
    const loadBests = async () => {
      const scores = await Promise.all(GAME_IDS.map(getBest));
      const next = Object.fromEntries(GAME_IDS.map((g, i) => [g, scores[i]])) as Bests;
      if (live) { setBest(next); setSample(makeSet(Math.min(next.math + 1, LEVEL_COUNT))[0]?.text ?? '3 + 7'); }
    };
    void (async () => {
      await loadBests();
      await Promise.all(GAME_IDS.map(sendBest));
      try {
        const boards = await Promise.all(GAME_IDS.map(fetchLeaderboard));
        if (live) { setRows(Object.fromEntries(GAME_IDS.map((g, i) => [g, boards[i]])) as Record<GameId, LeaderRow[]>); setFailed(false); }
      } catch {
        if (live) setFailed(true);
      }
      // A best taken down from the server (played on another phone) shows too.
      await loadBests();
    })();
    return () => { live = false; };
  }, []));

  const open = (route: string) => { selectionHaptic(); router.push(route as any); };
  const shown = rows[board];
  const [top, ...rest] = shown ?? [];

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Games', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        {/* The title, and the rat over the top card, its paws on the card's top edge. */}
        <View style={s.titleRow}>
          <Text style={s.title}>{'You found\nthe cheese'}</Text>
          <PeekingRat width={RAT_W} style={s.rat} />
        </View>

        <View style={s.cards}>
          <GameCard bg={C.purpleBg} title="Rat math" sub={`Level ${Math.min(best.math + 1, LEVEL_COUNT)} of ${LEVEL_COUNT}`}
            art={<Text style={s.sample} numberOfLines={1} adjustsFontSizeToFit>{sample.replace(/ /g, '')}</Text>}
            onPress={() => open('/games/math')} />
          <GameCard bg={C.homeBg} title="Sewer surfer" sub={best.sewer > 0 ? `Best: ${bestLabel('sewer', best.sewer)}` : 'Run, jump and slide the sewer'}
            art={<GrateArt />} onPress={() => open('/games/sewer')} />
          <GameCard bg={C.tripBg} title="Rat pack" sub={best.pack > 0 ? `Best: ${bestLabel('pack', best.pack)}` : 'Grow the line of rats'}
            art={<PackArt />} onPress={() => open('/games/pack')} />
          <GameCard bg={C.successBg} title="Trap dodge" sub={best.traps > 0 ? `Best: ${bestLabel('traps', best.traps)}` : 'Hop before they snap'}
            art={<MouseTrap width={52} />} onPress={() => open('/games/traps')} />
        </View>

        <View style={s.boardHead}>
          <SectionHeading>Leaderboard</SectionHeading>
          <SegmentedToggle value={board} onChange={setBoard}
            options={[{ key: 'math', label: 'Math' }, { key: 'sewer', label: 'Surf' }, { key: 'pack', label: 'Pack' }, { key: 'traps', label: 'Traps' }]} />
        </View>

        {shown == null ? (
          failed ? <Text style={s.note}>Couldn’t load the leaderboard. Check your connection.</Text>
            : <ActivityIndicator color={C.textDim} style={s.loading} />
        ) : !top ? (
          <Text style={s.note}>No one’s played yet. Be the first.</Text>
        ) : (
          <>
            {/* The top rat, on a yellow card. */}
            <View style={s.topCard}>
              <Avatar name={top.name} index={0} photoUri={top.photoUrl} size={56} />
              <View style={s.topText}>
                <Text style={s.topName} numberOfLines={1}>{top.isMe ? 'You' : top.name}</Text>
                <Text style={s.topSub}>Top rat</Text>
              </View>
              <Text style={s.topScore} numberOfLines={1}>{top.score.toLocaleString()}</Text>
            </View>
            <View style={s.rows}>
              {rest.map((row, i) => (
                <View key={row.rank}>
                  {/* Your own row, when you're further down than the top: after a gap in the ranks. */}
                  {row.rank > (i === 0 ? top.rank : rest[i - 1].rank) + 1 && <Text style={s.gap}>…</Text>}
                  <View style={s.row}>
                    <Text style={s.rank}>{row.rank}</Text>
                    <Avatar name={row.name} index={row.rank - 1} photoUri={row.photoUrl} />
                    <Text style={s.rowName} numberOfLines={1}>{row.isMe ? 'You' : row.name}</Text>
                    <Text style={s.rowScore}>{row.score.toLocaleString()}</Text>
                  </View>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// A game's card: its name and a line over it, its picture bottom left and the play chevron bottom right.
function GameCard({ bg, title, sub, art, onPress }: {
  bg: string; title: string; sub: string; art: React.ReactNode; onPress: () => void;
}) {
  return (
    <PressBtn activeOpacity={0.85} onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
      style={[s.card, { backgroundColor: bg }]}>
      <View>
        <Text style={s.cardTitle} numberOfLines={1}>{title}</Text>
        <Text style={s.cardSub} numberOfLines={1}>{sub}</Text>
      </View>
      <View style={s.cardFoot}>
        <View style={s.cardArt}>{art}</View>
        <PlayChevron />
      </View>
    </PressBtn>
  );
}

/** Sewer surfer's picture: a grate across the water, the cheese in its gap. */
function GrateArt() {
  return (
    <View style={s.grateArt}>
      <View style={[s.grateBar, s.grateLeft]} />
      <CheeseIcon size={22} filled fillColor={C.yellow} color={C.text} />
      <View style={[s.grateBar, s.grateRight]} />
    </View>
  );
}

/** Rat pack's picture: three rats in a line, the leader in front. */
function PackArt() {
  return (
    <View style={s.packArt}>
      <RatIcon size={24} color={C.text} weight={2} />
      <RatIcon size={24} color={C.text} weight={2} />
      <RatIcon size={30} color={C.text} weight={2} />
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.sm, paddingBottom: 32 },

  titleRow: { height: RAT.above, justifyContent: 'flex-end', zIndex: 2 },
  title: { ...Type.h1, color: C.text, lineHeight: 32, paddingBottom: Spacing.md },
  // Over the right card, its paws hanging onto it.
  rat: { position: 'absolute', right: Spacing.sm, top: 0 },

  // One card on top of the next, each the page's width.
  cards: { gap: Spacing.md },
  card: { height: CARD_HEIGHT, borderRadius: Radius.xl, padding: Spacing.lg, justifyContent: 'space-between' },
  cardTitle: { ...Type.h3, color: C.text },
  cardSub: { ...Type.caption, color: C.text },
  cardFoot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.sm },
  cardArt: { flexShrink: 1 },
  sample: { ...Type.h2, color: C.text },

  boardHead: { gap: Spacing.md, marginTop: Spacing.section, marginBottom: Spacing.md },

  grateArt: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  grateBar: { width: 34, height: 12, backgroundColor: C.homeFg, borderWidth: 2, borderColor: C.text },
  grateLeft: { borderTopRightRadius: Radius.pill, borderBottomRightRadius: Radius.pill },
  grateRight: { borderTopLeftRadius: Radius.pill, borderBottomLeftRadius: Radius.pill },
  packArt: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.xs },

  topCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: C.yellow, borderRadius: Radius.xl, padding: Spacing.lg },
  topText: { flex: 1 },
  topName: { ...Type.h3, color: C.text },
  topSub: { ...Type.cardDesc, color: C.text },
  topScore: { ...Type.h1, color: C.text },

  rows: { marginTop: Spacing.md, gap: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.xs },
  rank: { ...Type.cardTitle, color: C.text, width: 20 },
  rowName: { ...Type.cardTitle, color: C.text, flex: 1 },
  rowScore: { ...Type.cardTitle, color: C.text },
  gap: { ...Type.cardTitle, color: C.textDim, textAlign: 'center' },
  note: { ...Type.note, color: C.textDim, textAlign: 'center', paddingVertical: Spacing.lg },
  loading: { paddingVertical: Spacing.lg },
});
