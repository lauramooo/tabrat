import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheeseIcon, RatIcon } from '@/components/FigmaIcons';
import { MouseTrap, overlayIn, PeekCard, StatTile } from '@/components/GameParts';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { getBest, recordScore } from '@/lib/games';
import { errorHaptic, lightHaptic, selectionHaptic, successHaptic } from '@/utils/haptics';
import { CHEESE_POINTS, makeWave, REST_MS, SIDE, type Wave } from '@/utils/trapDodge';

type Phase = 'ready' | 'playing' | 'paused' | 'over';
// The rat starts in the middle tile.
const MIDDLE = 4;
const HOP_MS = 110;
// After a snap catches you, taps are ignored this long, so one meant as a hop doesn't start the next go.
const RESTART_AFTER_MS = 700;
const msSince = (from: number) => Date.now() - from;
const stamp = () => Date.now();

/**
 * Trap dodge, behind Home's cheese: the rat on a kitchen floor of nine tiles. Traps are set on some of them and
 * wobble — then snap. Tap a tile to hop there before they go. A trap that's snapped on the rat ends it. Each wave
 * dodged is a point, a cheese hopped onto is three, and the waves come with more traps and less warning.
 */
export default function TrapDodgeScreen() {
  const { width } = useWindowDimensions();
  const board = Math.min(width - Spacing.screen * 2, 400);
  const tile = (board - Spacing.sm * (SIDE - 1)) / SIDE;
  const [phase, setPhase] = useState<Phase>('ready');
  const [wave, setWave] = useState<Wave | null>(null);
  const [snapped, setSnapped] = useState(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [facingLeft, setFacingLeft] = useState(false);
  // What the timers read: the rat's tile, the score, the wave number and the wave as it is now.
  const live = useRef({ rat: MIDDLE, score: 0, n: 0, wave: null as Wave | null, phase: 'ready' as Phase, overAt: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rx = useSharedValue(0), ry = useSharedValue(0), squash = useSharedValue(1);
  const place = useCallback((i: number, ms: number) => {
    const x = (i % SIDE) * (tile + Spacing.sm), y = Math.floor(i / SIDE) * (tile + Spacing.sm);
    rx.set(withTiming(x, { duration: ms })); ry.set(withTiming(y, { duration: ms }));
  }, [tile, rx, ry]);
  useEffect(() => { place(live.current.rat, 0); }, [place]);

  useEffect(() => { void getBest('traps').then(setBest); }, []);

  const setPhaseBoth = (p: Phase) => { live.current.phase = p; setPhase(p); };
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };

  // A wave: its traps wobble for the warning, then snap; the rat had better be clear by then.
  const nextWave = () => {
    const g = live.current;
    g.n += 1;
    const w = makeWave(g.n, g.rat, Math.random);
    g.wave = w;
    setWave(w); setSnapped(false);
    timer.current = setTimeout(snap, w.warnMs);
  };
  const snap = () => {
    const g = live.current, w = g.wave;
    if (!w || g.phase !== 'playing') return;
    setSnapped(true);
    if (w.traps.includes(g.rat)) {
      errorHaptic();
      squash.set(withSpring(0.45));
      g.overAt = stamp();
      setPhaseBoth('over');
      const final = g.score;
      void getBest('traps').then((b) => {
        setNewBest(final > b);
        setBest(Math.max(b, final));
        if (final > b) void recordScore('traps', final);
      });
      return;
    }
    lightHaptic();
    g.score += 1; setScore(g.score);
    timer.current = setTimeout(nextWave, REST_MS + 140);
  };

  const start = () => {
    selectionHaptic();
    clear();
    live.current = { rat: MIDDLE, score: 0, n: 0, wave: null, phase: 'playing', overAt: 0 };
    place(MIDDLE, 0); squash.set(1);
    setScore(0); setNewBest(false); setWave(null); setSnapped(false);
    setPhaseBoth('playing');
    timer.current = setTimeout(nextWave, 500);
  };

  const hop = (i: number) => {
    const g = live.current;
    if (g.phase !== 'playing' || i === g.rat) return;
    selectionHaptic();
    const from = g.rat;
    g.rat = i; place(i, HOP_MS);
    if (i % SIDE !== from % SIDE) setFacingLeft(i % SIDE < from % SIDE);
    // A cheese is taken the moment the rat lands on it (before the snap, while it's still there).
    if (g.wave && g.wave.cheese === i && !snapped) {
      successHaptic();
      g.wave = { ...g.wave, cheese: null }; setWave(g.wave);
      g.score += CHEESE_POINTS; setScore(g.score);
    }
  };

  const tapWhenStopped = () => {
    const g = live.current;
    if (g.phase === 'ready') start();
    else if (g.phase === 'paused') { setPhaseBoth('playing'); timer.current = setTimeout(nextWave, 500); }
    else if (g.phase === 'over' && msSince(g.overAt) > RESTART_AFTER_MS) start();
  };

  // Paused when you leave the page or the app: the wave on is called off, and a fresh one comes when you're back.
  const pause = useCallback(() => {
    if (live.current.phase !== 'playing') return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    live.current.n = Math.max(0, live.current.n - 1);
    live.current.wave = null;
    setWave(null);
    live.current.phase = 'paused'; setPhase('paused');
  }, []);
  useFocusEffect(useCallback(() => () => pause(), [pause]));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'active') pause(); });
    return () => { sub.remove(); if (timer.current) clearTimeout(timer.current); };
  }, [pause]);

  const ratStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: rx.get() }, { translateY: ry.get() }, { scaleY: squash.get() }],
  }));

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Trap dodge', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />

      <View style={s.scores}>
        <Text style={s.score}>{score.toLocaleString()}</Text>
        <Text style={s.best}>Best {best.toLocaleString()}</Text>
      </View>

      <View style={s.area}>
        <View style={{ width: board, height: board }}>
          {Array.from({ length: SIDE * SIDE }, (_, i) => (
            <TrapTile key={i} index={i} size={tile} onPress={() => hop(i)}
              armed={!!wave?.traps.includes(i)} snapped={snapped && !!wave?.traps.includes(i)}
              cheese={wave?.cheese === i && !snapped} />
          ))}
          <Animated.View pointerEvents="none" style={[s.rat, { width: tile, height: tile }, ratStyle]}>
            <View style={facingLeft && s.flip}><RatIcon size={tile * 0.5} color={C.text} weight={2} /></View>
          </Animated.View>
        </View>

        {phase !== 'playing' && (
          <Pressable style={s.overlay} onPress={tapWhenStopped} accessibilityRole="button">
            <Animated.View entering={overlayIn} style={s.panel}>
              <PeekCard bg={phase === 'over' && !newBest ? C.purpleBg : C.yellow} ratWidth={110} cardStyle={s.panelCard}>
                <Text style={s.panelTitle}>{phase === 'ready' ? 'Ready?' : phase === 'paused' ? 'Paused' : newBest ? 'New best!' : 'Snap!'}</Text>
                {phase === 'over' && (
                  <View style={s.tiles}>
                    <StatTile bg={newBest ? C.yellowSoft : C.purpleSoft} value={score.toLocaleString()} label="points" />
                    <StatTile bg={newBest ? C.yellowSoft : C.purpleSoft} value={best.toLocaleString()} label="your best" />
                  </View>
                )}
                <Text style={s.panelText}>{phase === 'over' ? 'Tap to go again' : phase === 'paused' ? 'Tap to keep going' : 'Tap to start'}</Text>
              </PeekCard>
            </Animated.View>
          </Pressable>
        )}

        <Text style={s.hint}>Tap a tile to hop · wobbling traps are about to snap</Text>
      </View>
    </SafeAreaView>
  );
}

/** One tile of the floor: a trap wobbling on it when it's set, snapped over once it's gone, or a cheese. */
function TrapTile({ index, size, armed, snapped, cheese, onPress }: {
  index: number; size: number; armed: boolean; snapped: boolean; cheese: boolean; onPress: () => void;
}) {
  const tilt = useSharedValue(0);
  useEffect(() => {
    if (armed && !snapped) {
      tilt.set(withRepeat(withSequence(withTiming(-7, { duration: 70, easing: Easing.linear }), withTiming(7, { duration: 70, easing: Easing.linear })), -1, true));
    } else {
      cancelAnimation(tilt);
      tilt.set(snapped ? withSequence(withTiming(-12, { duration: 40 }), withSpring(0)) : 0);
    }
  }, [armed, snapped, tilt]);
  const wobble = useAnimatedStyle(() => ({ transform: [{ rotate: `${tilt.get()}deg` }] }));
  const x = (index % SIDE) * (size + Spacing.sm), y = Math.floor(index / SIDE) * (size + Spacing.sm);
  return (
    <Pressable onPressIn={onPress} accessibilityRole="button" accessibilityLabel={`Tile ${index + 1}${armed ? ', trapped' : ''}`}
      style={[s.tile, { left: x, top: y, width: size, height: size }, armed && s.tileArmed]}>
      {armed && <Animated.View style={[s.trapAt, wobble]}><MouseTrap width={size * 0.62} snapped={snapped} /></Animated.View>}
      {cheese && <View style={s.cheeseAt}><CheeseIcon size={size * 0.3} filled fillColor={C.yellow} color={C.text} /></View>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scores: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: Spacing.screen, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  score: { ...Type.h1, color: C.text },
  best: { ...Type.pillLabel, color: C.textDim },

  area: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: Spacing.xxl },
  tile: { position: 'absolute', borderRadius: Radius.lg, backgroundColor: C.card, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: '14%' },
  tileArmed: { backgroundColor: C.errorSoft },
  trapAt: { alignItems: 'center' },
  cheeseAt: { position: 'absolute', top: '14%', right: '14%' },
  rat: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  flip: { transform: [{ scaleX: -1 }] },

  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.screen * 2 },
  panel: { alignSelf: 'stretch' },
  panelCard: { alignItems: 'center', gap: Spacing.sm },
  panelTitle: { ...Type.h1, color: C.text },
  panelText: { ...Type.caption, color: C.text },
  tiles: { flexDirection: 'row', gap: Spacing.md, alignSelf: 'stretch' },
  hint: { ...Type.caption, color: C.textDim, textAlign: 'center', marginTop: Spacing.lg },
});
