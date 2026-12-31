import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CONTROLLER_HANDS, ControllerHandsArt, TrophyIcon } from '@/components/FigmaIcons';
import { GameArt } from '@/components/GameParts';
import { PressBtn } from '@/components/PressBtn';
import { Button } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { bestLabel, GAME_IDS, getBest, sendBest, type GameId } from '@/lib/games';
import { selectionHaptic } from '@/utils/haptics';
import { LEVEL_COUNT } from '@/utils/mathLevels';

// The rat's hands hold a controller up from behind the first card, beside the title.
const HANDS_W = 150;
// Sunk this far behind the card, so it's mostly the controller that shows, not the arms.
const HANDS_DOWN = 28;
const HANDS_ABOVE = (HANDS_W * CONTROLLER_HANDS.edge) / CONTROLLER_HANDS.w - HANDS_DOWN;
const HANDS_TOP = 5;
const CARD_HEIGHT = 128;

type Bests = Record<GameId, number>;
const NO_BESTS: Bests = { math: 0, sewer: 0, pack: 0, traps: 0 };

/**
 * The surprise behind the cheese on Home: four game cards, one on another, and the way to the leaderboard
 * (`leaderboard.tsx`) in the header.
 */
export default function GamesScreen() {
  const router = useRouter();
  const [best, setBest] = useState<Bests>(NO_BESTS);

  // Each time the page shows (back from a game too): your bests, sent up again in case one was made offline.
  useFocusEffect(useCallback(() => {
    let live = true;
    const loadBests = async () => {
      const scores = await Promise.all(GAME_IDS.map(getBest));
      const next = Object.fromEntries(GAME_IDS.map((g, i) => [g, scores[i]])) as Bests;
      if (live) setBest(next);
    };
    void (async () => {
      await loadBests();
      await Promise.all(GAME_IDS.map(sendBest));
      // A best taken down from the server (played on another phone) shows too.
      await loadBests();
    })();
    return () => { live = false; };
  }, []));

  const open = (route: string) => { selectionHaptic(); router.push(route as any); };

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{
        title: 'Games', headerTransparent: false, headerStyle: { backgroundColor: C.bg },
        headerRight: () => (
          <Button variant="secondary" size="small" label="Leaderboard" icon={<TrophyIcon size={16} color={C.text} />}
            onPress={() => open('/games/leaderboard')} style={s.boardButton} />
        ),
      }} />
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        {/* The title, and the hands coming up from behind the top card, the arms cut off at its edge. */}
        {/* Cut, not just covered: the card can turn see-through (as the page changes), and they'd show in it. */}
        <View style={s.titleRow}>
          <Text style={s.title}>{'You found\nthe cheese!'}</Text>
          <View pointerEvents="none" style={s.hands}><ControllerHandsArt width={HANDS_W} color={C.text} /></View>
        </View>

        <View style={s.cards}>
          <GameCard bg={C.purpleBg} title="Rat math" sub={`Level ${Math.min(best.math + 1, LEVEL_COUNT)} of ${LEVEL_COUNT}`}
            game="math" onPress={() => open('/games/math')} />
          <GameCard bg={C.homeBg} title="Sewer surfer" sub={best.sewer > 0 ? `Best: ${bestLabel('sewer', best.sewer)}` : 'Run, jump and slide the sewer'}
            game="sewer" onPress={() => open('/games/sewer')} />
          <GameCard bg={C.tripBg} title="Rat conga" sub={best.pack > 0 ? `Best: ${bestLabel('pack', best.pack)}` : 'Grow the line of rats'}
            game="pack" onPress={() => open('/games/pack')} />
          <GameCard bg={C.successBg} title="Trap dodge" sub={best.traps > 0 ? `Best: ${bestLabel('traps', best.traps)}` : 'Hop before they snap'}
            game="traps" onPress={() => open('/games/traps')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// A game's card: its name and a line over it, its picture (`GameArt`) standing on the
// bottom edge, and Play bottom right. The whole card opens the game too.
function GameCard({ bg, title, sub, game, onPress }: {
  bg: string; title: string; sub: string; game: GameId; onPress: () => void;
}) {
  return (
    <PressBtn activeOpacity={1} onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
      style={[s.card, { backgroundColor: bg }]}>
      <GameArt game={game} />
      <View>
        <Text style={s.cardTitle} numberOfLines={1}>{title}</Text>
        <Text style={s.cardSub} numberOfLines={1}>{sub}</Text>
      </View>
      <Button variant="primary" size="small" label="Play" onPress={onPress} />
    </PressBtn>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.lg, paddingBottom: 32 },

  titleRow: { height: HANDS_ABOVE, justifyContent: 'flex-end' },
  title: { ...Type.h1, color: C.text, lineHeight: 32, paddingBottom: Spacing.md },
  // In from the card's rounded corner, so the arm meets its straight edge.
  hands: { position: 'absolute', right: Radius.xl, top: HANDS_TOP, height: HANDS_ABOVE - HANDS_TOP, overflow: 'hidden' },

  // One card on top of the next, each the page's width.
  cards: { gap: Spacing.md },
  card: { height: CARD_HEIGHT, borderRadius: Radius.xl, padding: Spacing.lg, justifyContent: 'space-between', overflow: 'hidden' },
  cardTitle: { ...Type.h3, color: C.text },
  cardSub: { ...Type.caption, color: C.text },

  boardButton: { alignSelf: 'center' },
});
