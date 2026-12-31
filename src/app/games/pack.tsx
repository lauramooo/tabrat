import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheeseIcon, RatIcon } from '@/components/FigmaIcons';
import { overlayIn, PeekCard, StatTile } from '@/components/GameParts';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { getBest, recordScore } from '@/lib/games';
import { errorHaptic, lightHaptic, selectionHaptic } from '@/utils/haptics';
import { advance, newPack, queueTurn, START_RATS, stepMs, type Pack, type Way } from '@/utils/ratPack';
import { swipeWay } from '@/utils/swipe';

type Phase = 'ready' | 'playing' | 'paused' | 'over';
const COLS = 12;
const BORDER = 2;
// A drag this far (from where it last turned) is a swipe that way.
const SWIPE = 14;
const RESTART_AFTER_MS = 700;
const msSince = (from: number) => Date.now() - from;
const stamp = () => Date.now();
// Which way the rat drawing (facing right) is turned for each heading.
const TURN: Record<Way, string> = { right: '0deg', down: '90deg', left: '0deg', up: '-90deg' };

/**
 * Rat conga, behind Home's cheese: a line of rats following their leader round the kitchen floor. Swipe to turn the
 * leader (a quick swipe-swipe is two turns, taken one a step); every cheese picked up brings another rat to the
 * back, and the line speeds up as it grows. The edge, or a rat of your own, ends it. The score is the rats in line.
 */
export default function RatPackScreen() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  // The floor's cells, fitted to the space inside its border.
  const cell = size.w ? Math.floor((size.w - BORDER * 2) / COLS) : 0;
  const rows = cell ? Math.max(10, Math.min(18, Math.floor((size.h - BORDER * 2) / cell))) : 0;
  const [phase, setPhase] = useState<Phase>('ready');
  const [pack, setPack] = useState<Pack | null>(null);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  // What the timer and the swipes read: the pack, the turns waiting, the phase and when it ended; the step's timer;
  // and where the drag last turned. Plain refs: a shared value written from here lands later, so reading one straight
  // back could give the old pack or lose a turn.
  const live = useRef({ pack: null as Pack | null, turns: [] as Way[], phase: 'ready' as Phase, overAt: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drag = useRef({ x: 0, y: 0, swiped: false });

  useEffect(() => { void getBest('pack').then(setBest); }, []);
  // A fresh pack to look at before the first go, once the floor's size is known.
  useEffect(() => {
    if (!rows || live.current.phase !== 'ready') return;
    const p = newPack(COLS, rows, Math.random);
    live.current.pack = p;
    const show = setTimeout(() => setPack(p), 0);
    return () => clearTimeout(show);
  }, [rows]);

  const setPhaseBoth = (p: Phase) => { live.current.phase = p; setPhase(p); };
  const later = (ms: number) => { timer.current = setTimeout(tick, ms); };

  const tick = () => {
    const g = live.current;
    if (g.phase !== 'playing' || !g.pack) return;
    const [turn, ...rest] = g.turns;
    g.turns = rest;
    const { pack: next, ate, crashed } = advance(g.pack, turn ?? g.pack.heading, Math.random);
    if (crashed) {
      errorHaptic();
      g.overAt = stamp();
      setPhaseBoth('over');
      const final = g.pack.rats.length;
      void getBest('pack').then((b) => {
        setNewBest(final > b);
        setBest(Math.max(b, final));
        if (final > b) void recordScore('pack', final);
      });
      return;
    }
    if (ate) lightHaptic();
    g.pack = next; setPack(next);
    later(stepMs(next.rats.length));
  };

  const start = () => {
    if (!rows) return;
    selectionHaptic();
    const p = newPack(COLS, rows, Math.random);
    live.current = { pack: p, turns: [], phase: 'playing', overAt: 0 };
    setPack(p); setNewBest(false);
    setPhaseBoth('playing');
    later(400);
  };

  const tapWhenStopped = () => {
    const g = live.current;
    if (g.phase === 'ready') start();
    else if (g.phase === 'paused') { setPhaseBoth('playing'); later(400); }
    else if (g.phase === 'over' && msSince(g.overAt) > RESTART_AFTER_MS) start();
  };
  const turn = (way: Way) => {
    const g = live.current;
    if (g.phase !== 'playing' || !g.pack) return;
    const turns = queueTurn(g.turns, g.pack.heading, way);
    if (turns !== g.turns) { selectionHaptic(); g.turns = turns; }
  };

  // Anywhere on the screen: a drag one way turns that way; keep dragging another way to turn again. A touch that
  // never became a swipe is a tap (start, carry on, go again) — read when it finishes, as a still tap never
  // activates a pan. The handlers only run on a touch, never during render, so the refs they use are safe to read.
  /* eslint-disable react-hooks/refs */
  const touch = Gesture.Pan().runOnJS(true).minDistance(0)
    .onBegin(() => { drag.current = { x: 0, y: 0, swiped: false }; })
    .onUpdate((e) => {
      const from = drag.current;
      const way = swipeWay(e.translationX - from.x, e.translationY - from.y, SWIPE);
      if (!way) return;
      drag.current = { x: e.translationX, y: e.translationY, swiped: true };
      turn(way);
    })
    .onFinalize(() => { if (!drag.current.swiped) tapWhenStopped(); });
  /* eslint-enable react-hooks/refs */

  // Paused when you leave the page or the app.
  const pause = useCallback(() => {
    if (live.current.phase !== 'playing') return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    live.current.phase = 'paused'; setPhase('paused');
  }, []);
  useFocusEffect(useCallback(() => () => pause(), [pause]));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'active') pause(); });
    return () => { sub.remove(); if (timer.current) clearTimeout(timer.current); };
  }, [pause]);

  // Arrow keys, on the web (through a ref, so the listener is added once).
  const keysRef = useRef({ turn, tapWhenStopped });
  useEffect(() => { keysRef.current = { turn, tapWhenStopped }; });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const keys: Record<string, Way> = { ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left' };
    const down = (e: KeyboardEvent) => {
      const way = keys[e.code];
      if (way) { e.preventDefault(); keysRef.current.turn(way); }
      else if (e.code === 'Space') { e.preventDefault(); keysRef.current.tapWhenStopped(); }
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  const rats = pack?.rats.length ?? START_RATS;
  const step = pack ? stepMs(pack.rats.length) : 200;

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Rat conga', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />

      <View style={s.scores}>
        <Text style={s.score}>{rats} rats</Text>
        <Text style={s.best}>Best {best}</Text>
      </View>

      <GestureDetector gesture={touch}>
        <View style={s.area}>
          <View style={s.fit} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            {pack && cell > 0 && (
              <View style={[s.floor, { width: cell * COLS + BORDER * 2, height: cell * pack.rows + BORDER * 2 }]}>
                {pack.cheese >= 0 && (
                  <Animated.View key={`c${pack.cheese}`} entering={ZoomIn.springify()}
                    style={[s.at, { left: (pack.cheese % COLS) * cell, top: Math.floor(pack.cheese / COLS) * cell, width: cell, height: cell }]}>
                    <CheeseIcon size={cell * 0.72} filled fillColor={C.yellow} color={C.text} />
                  </Animated.View>
                )}
                {/* Each rat keeps its place in the line (its key), so it slides into the cell the one ahead left. */}
                {pack.rats.map((c, i) => {
                  const ahead = i === 0 ? null : pack.rats[i - 1];
                  const way: Way = ahead == null ? pack.heading
                    : ahead === c + 1 ? 'right' : ahead === c - 1 ? 'left' : ahead > c ? 'down' : 'up';
                  return (
                    <Animated.View key={i} layout={LinearTransition.duration(step).easing(Easing.linear)}
                      entering={i >= START_RATS ? ZoomIn.springify() : undefined}
                      style={[s.at, { left: (c % COLS) * cell, top: Math.floor(c / COLS) * cell, width: cell, height: cell }]}>
                      <View style={{ transform: [{ rotate: TURN[way] }, { scaleX: way === 'left' ? -1 : 1 }] }}>
                        <RatIcon size={cell * (i === 0 ? 0.92 : 0.78)} color={C.text} weight={2} />
                      </View>
                    </Animated.View>
                  );
                })}
              </View>
            )}
          </View>

          {phase !== 'playing' && (
            <Animated.View entering={overlayIn} style={s.overlay} pointerEvents="none">
              <PeekCard bg={phase === 'over' && !newBest ? C.purpleBg : C.yellow} ratWidth={110} style={s.panel} cardStyle={s.panelCard}>
                <Text style={s.panelTitle}>{phase === 'ready' ? 'Ready?' : phase === 'paused' ? 'Paused' : newBest ? 'New best!' : 'Squeak!'}</Text>
                {phase === 'over' && (
                  <View style={s.tiles}>
                    <StatTile bg={newBest ? C.yellowSoft : C.purpleSoft} value={String(rats)} label="rats" />
                    <StatTile bg={newBest ? C.yellowSoft : C.purpleSoft} value={String(best)} label="your best" />
                  </View>
                )}
                <Text style={s.panelText}>{phase === 'over' ? 'Tap to go again' : phase === 'paused' ? 'Tap to keep going' : 'Tap to start'}</Text>
              </PeekCard>
            </Animated.View>
          )}

          <Text style={s.hint}>Swipe to turn · grab the cheese · don’t hit the edge or your pack</Text>
        </View>
      </GestureDetector>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scores: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: Spacing.screen, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  score: { ...Type.h1, color: C.text },
  best: { ...Type.pillLabel, color: C.textDim },

  area: { flex: 1, paddingHorizontal: Spacing.screen, paddingBottom: Spacing.lg },
  fit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  floor: { backgroundColor: C.card, borderRadius: Radius.xl, borderWidth: BORDER, borderColor: C.text, overflow: 'hidden' },
  at: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },

  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.screen * 2 },
  panel: { alignSelf: 'stretch' },
  panelCard: { alignItems: 'center', gap: Spacing.sm },
  panelTitle: { ...Type.h1, color: C.text },
  panelText: { ...Type.caption, color: C.text },
  tiles: { flexDirection: 'row', gap: Spacing.md, alignSelf: 'stretch' },
  hint: { ...Type.caption, color: C.textDim, textAlign: 'center', marginTop: Spacing.md },
});
