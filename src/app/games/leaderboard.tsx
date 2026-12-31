import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { Crown } from '@/components/GameParts';
import { SegmentedToggle } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fetchLeaderboard, GAME_IDS, sendBest, type GameId, type LeaderRow } from '@/lib/games';

const TOP_BUBBLE = 56;
const CROWN_W = 30;

/**
 * The games' leaderboard, from the games page's header: everyone who's played, by first name and photo
 * (`game_leaderboard`), never a username, a board per game. The top rat wears a crown.
 */
export default function LeaderboardScreen() {
  const [board, setBoard] = useState<GameId>('math');
  const [rows, setRows] = useState<Record<GameId, LeaderRow[] | null>>({ math: null, sewer: null, pack: null, traps: null });
  const [failed, setFailed] = useState(false);

  // Your bests go up first, so a score just made is on the board.
  useFocusEffect(useCallback(() => {
    let live = true;
    void (async () => {
      try {
        await Promise.all(GAME_IDS.map(sendBest));
        const boards = await Promise.all(GAME_IDS.map(fetchLeaderboard));
        if (live) { setRows(Object.fromEntries(GAME_IDS.map((g, i) => [g, boards[i]])) as Record<GameId, LeaderRow[]>); setFailed(false); }
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => { live = false; };
  }, []));

  const shown = rows[board];
  const [top, ...rest] = shown ?? [];

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Leaderboard', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <SegmentedToggle value={board} onChange={setBoard}
          options={[{ key: 'math', label: 'Math' }, { key: 'sewer', label: 'Surf' }, { key: 'pack', label: 'Conga' }, { key: 'traps', label: 'Traps' }]} />

        {shown == null ? (
          failed ? <Text style={s.note}>Couldn’t load the leaderboard. Check your connection.</Text>
            : <ActivityIndicator color={C.textDim} style={s.loading} />
        ) : !top ? (
          <Text style={s.note}>No one’s played yet. Be the first.</Text>
        ) : (
          <>
            {/* The top rat: straight on the page like everyone else, a bit bigger, with a crown on their bubble. */}
            <View style={s.top}>
              <View>
                <Avatar name={top.name} index={0} photoUri={top.photoUrl} size={TOP_BUBBLE} />
                <View pointerEvents="none" style={s.crown}><Crown width={CROWN_W} /></View>
              </View>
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

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.lg, paddingBottom: 32 },

  top: { marginTop: Spacing.xl, marginBottom: Spacing.sm, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.xs },
  // Sat on the top of their head, tipped a little to one side.
  crown: { position: 'absolute', top: -13, right: -5, transform: [{ rotate: '18deg' }] },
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
