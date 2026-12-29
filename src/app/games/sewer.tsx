import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useFrameCallback, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, Ellipse, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { CheeseIcon } from '@/components/FigmaIcons';
import { HeaderChip, overlayIn, PeekCard, StatTile } from '@/components/GameParts';
import {
  BarrelArt, BarricadeArt, BeamArt, BigPipeArt, ConcretePipeArt, DebrisArt, LampArt, OutflowArt, SlimeArt, TankArt, TrapArt, ValveArt,
} from '@/components/SewerArt';
import { Text } from '@/components/design/Text';
import { C, SEWER } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { getBest, recordScore } from '@/lib/games';
import { errorHaptic, lightHaptic, selectionHaptic } from '@/utils/haptics';

// ---- The tunnel, in world units: a lane is 1 wide, and depth `z` counts lanes ahead of the camera. The camera is high
// and well behind the rat, looking down at him about as steeply as his pictures were drawn (30°). Things come out of
// the dark at FAR, fading in as they come, and are gone once they've passed him.
const RAT_Z = 7;
const FAR = RAT_Z + 24;
const FADE_IN = 6;              // lanes over which something comes out of the dark
const FOG_Z = 16;               // past this the tunnel sinks into the dark
const GONE_Z = RAT_Z - 1.2;
const NEAR = 1;                 // the near end of the still drawing, well below the screen
const LANES = [-1, 0, 1];
// Across: the water the three lanes run on, a narrow stone curb each side of it, then the stone walls and their vault.
const WATER = 1.5;
const WALL = 2.05;
const LEDGE_H = 0.25;
// On screen: the vanishing point this far down, the water under the rat this far up from the bottom, and a lane
// this much of the width where he runs. The vault springs from the walls this far below the camera.
const HORIZON = 0.36;
const FLOOR_FROM_BOTTOM = 90;
const LANE_AT_RAT = 0.29;
const SPRING_BELOW_CAMERA = 0.8;
// The pipe along each wall: its height up the wall (of the vault's spring) and its thickness, in lanes.
const PIPE_L = 0.5, PIPE_L_H = 0.22;
const PIPE_R = 0.7, PIPE_R_H = 0.18;
// A lamp: its size, how far under the camera's eye its bottom hangs (so it's in view), and its cone of light.
const LAMP_W = 0.6, LAMP_H = 0.46, LAMP_ABOVE_EYE = 0.55;
const BEAM_W = 1.7, BEAM_DOWN = 1.9;
// Lamps come round this much (of the rat's depth) nearer than other things, and their light is full from
// LIGHT_FULL_Z out and gone by LIGHT_GONE_Z, easing between.
const LAMP_NEARER = 0.42;
const LIGHT_FULL_Z = RAT_Z + 12, LIGHT_GONE_Z = RAT_Z + 1;
// The grate across the far end, the water coming through it: its half-width and height, and its bars' spacing.
const GRATE_HALF = 1, GRATE_H = 1.15, GRATE_BAR = 0.2;
// What passes you, so the speed shows: stone arches, lamps, streaks on the water, litter, things on the walls.
const ARCH_EVERY = 3;
const ARCHES = Math.ceil(FAR / ARCH_EVERY) + 1;
const LAMP_EVERY = 9;
const LAMPS = Math.ceil(FAR / LAMP_EVERY) + 1;
const RIPPLES = 20;
const LITTER = 6;
const WALL_THINGS = 4;
const WALL_EVERY = 8;

// ---- Speed (lanes a second), and the time between one row of obstacles and the next, shrinking as it speeds up.
const START_SPEED = 11;
const SPEED_UP = 0.2;
const MAX_SPEED = 26;
const ROW_GAP_S = 0.95;
const ROW_GAP_MIN_S = 0.55;
const ROW_GAP_TIGHTENS = 0.004;
const EASY_FOR = 110;           // lanes run before a row can hold more than one obstacle, or a pipe across
const ACROSS_CHANCE = 0.18;     // how often a row is a pipe across the whole tunnel
const POINTS_PER_LANE = 0.8;
const CHEESE_POINTS = 10;

// ---- The rat. A lane change glides over in about a sixth of a second, his body turning toward the new lane and
// straightening again as he arrives. A jump and a slide each last this long.
const LANE_FOLLOW = 14;
const TURN_FOLLOW = 16;
const TURN_FULL = 7;            // lanes a second across that turn him all the way (30°)
const JUMP_S = 0.62;
const JUMP_H = 0.75;            // high enough for a trap or a barricade, not for a barrel
const SLIDE_S = 0.65;
const SWIPE = 22;               // points of finger travel before a touch counts as a swipe
const MAX_LEAN = 0.1;
const TIP_OVER = 1.3;
const RESTART_AFTER_MS = 700;

// ---- What comes at him. Jump: a rat trap or a broken barricade, in one lane. Go round: a barrel or a concrete pipe,
// in one lane. Slide: a pipe or a hanging tank across the whole tunnel. Each slot of the pool is always the same
// thing (`SLOTS`), so it's drawn once and only moves.
const JUMP = 1, ROUND = 2, ACROSS = 3;
const SLOTS: { kind: number; look: number }[] = [
  ...Array.from({ length: 5 }, () => ({ kind: JUMP, look: 0 })),
  ...Array.from({ length: 5 }, () => ({ kind: JUMP, look: 1 })),
  ...Array.from({ length: 5 }, () => ({ kind: ROUND, look: 0 })),
  ...Array.from({ length: 4 }, () => ({ kind: ROUND, look: 1 })),
  ...Array.from({ length: 2 }, () => ({ kind: ACROSS, look: 0 })),
  ...Array.from({ length: 2 }, () => ({ kind: ACROSS, look: 1 })),
];
const JUMP_W = 0.95, JUMP_TALL = 0.42;
const BARREL_W = 0.7, BARREL_H = 0.85;
const CONCRETE_W = 0.9, CONCRETE_H = 0.8;
const ACROSS_BOTTOM = 0.62;
const PIPE_THICK = 0.32;
const TANK_W = 3.6, TANK_H = 2.62;  // the tank 0.38, its chains the rest
const HIT_DEPTH = 0.16;         // how near in depth counts as touching
const HIT_SIDE = 0.6;           // how near across, lane to rat
const CHEESES = 15;
const CHEESE_LINE = 5;
const CHEESE_STEP = 1.6;
const CHEESE_H = 0.06;
const CHEESE_W = 0.32;

// The rat, drawn from the 3D model from behind and 30° up, each move one strip of pictures side by side: his run
// straight on (`r`), turned 15° (`a`) and 30° (`b`) to his left (mirrored for a turn right), the leap from his jump,
// and his low crouch for the slide. His front legs are tucked under his chest and his paws kept flat for this view.
// His feet are 75% of the way down each picture.
const STRIPS = {
  run: { src: require('../../../assets/images/sewer-rat/r.png'), frames: 10 },
  turn: { src: require('../../../assets/images/sewer-rat/a.png'), frames: 10 },
  turned: { src: require('../../../assets/images/sewer-rat/b.png'), frames: 10 },
  jump: { src: require('../../../assets/images/sewer-rat/j.png'), frames: 9 },
  slide: { src: require('../../../assets/images/sewer-rat/d.png'), frames: 4 },
} as const;
type Move = keyof typeof STRIPS;
const MOVES = Object.keys(STRIPS) as Move[];
const RUN_FPS = 24;
const SLIDE_FPS = 12;
const PIC_LANES = 1.6;
const FEET_AT = 0.75;

type Thing = { z: number; lane: number; on: boolean };
type Cheese = { z: number; lane: number; on: boolean };
type World = {
  playing: boolean; t: number; speed: number; dist: number; nextRow: number;
  // The lane he's headed for, where he is across (lanes), how far his body is turned (-1 = all the way left, 1 =
  // right), the way he last turned, and how far into a jump or a slide he is (seconds; -1 = not).
  lane: number; x: number; turn: number; face: number; jumpT: number; slideT: number;
  things: Thing[]; cheese: Cheese[]; lastLane: number;
  cheeses: number; score: number; reportAt: number;
};
// The camera, from the game's size: the middle, the vanishing point's height, a lane's width at the rat, the camera's
// height over the water, and the height the vault springs from (both in lanes).
type Cam = { cx: number; hy: number; kr: number; cam: number; spring: number };

const camera = (w: number, h: number): Cam => {
  const hy = h * HORIZON, kr = w * LANE_AT_RAT;
  const cam = (h - FLOOR_FROM_BOTTOM - hy) / kr;
  return { cx: w / 2, hy, kr, cam, spring: Math.max(LEDGE_H + 0.8, cam - SPRING_BELOW_CAMERA) };
};
// How many points a lane is at depth z, and where a point across `x`, `h` up, lands on screen there.
const scaleAt = (v: Cam, z: number) => { 'worklet'; return (v.kr * RAT_Z) / Math.max(z, 0.05); };
const project = (v: Cam, x: number, h: number, z: number) => {
  'worklet';
  const k = scaleAt(v, z);
  return { x: v.cx + x * k, y: v.hy + (v.cam - h) * k };
};
// How much of something shows at depth z: nothing at the far end, all of it once it's out of the dark.
const fadeAt = (z: number) => { 'worklet'; return Math.max(0, Math.min(1, (FAR - z) / FADE_IN)); };
const jumpHeight = (jumpT: number) => { 'worklet'; return jumpT < 0 ? 0 : 4 * JUMP_H * (jumpT / JUMP_S) * (1 - jumpT / JUMP_S); };
// Something that comes round again and again as you run: its depth, `every` lanes apart, starting a little in front
// of the camera.
const cycleZ = (index: number, every: number, count: number, dist: number) => {
  'worklet';
  const span = every * count;
  return ((((index * every - dist) % span) + span) % span) + RAT_Z * 0.6;
};

const freshWorld = (): World => ({
  playing: false, t: 0, speed: START_SPEED, dist: 0, nextRow: 1.2,
  lane: 0, x: 0, turn: 0, face: -1, jumpT: -1, slideT: -1,
  things: SLOTS.map(() => ({ z: 0, lane: 0, on: false })),
  cheese: Array.from({ length: CHEESES }, () => ({ z: 0, lane: 0, on: false })),
  lastLane: 0, cheeses: 0, score: 0, reportAt: 0,
});

// Puts one obstacle of a kind at the far end, in a free slot of that kind (either look). False if none was free.
const place = (things: Thing[], kind: number, lane: number) => {
  'worklet';
  const look = Math.random() < 0.5 ? 0 : 1;
  for (let pass = 0; pass < 2; pass++) {
    for (let s = 0; s < things.length; s++) {
      if (SLOTS[s].kind === kind && (pass === 1 || SLOTS[s].look === look) && !things[s].on) {
        things[s] = { z: FAR, lane, on: true };
        return true;
      }
    }
  }
  return false;
};

// A new row at the far end. Sometimes a pipe or tank across the whole tunnel, to slide under; otherwise one to three
// lanes of traps, barricades, barrels and concrete pipes, always with a way through (a free lane, or something to
// jump). A line of cheese often floats down a lane that's free. Returns that lane.
const spawnRow = (things: Thing[], cheese: Cheese[], dist: number, lastLane: number) => {
  'worklet';
  if (dist > EASY_FOR && Math.random() < ACROSS_CHANCE && place(things, ACROSS, 0)) return lastLane;
  const r = Math.random();
  const count = dist < EASY_FOR ? 1 : r < 0.35 ? 1 : r < 0.85 ? 2 : 3;
  const order = [0, 1, 2];
  for (let i = 2; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const k = order[i]; order[i] = order[j]; order[j] = k; }
  const kinds: number[] = [];
  for (let i = 0; i < count; i++) kinds.push(Math.random() < 0.5 ? JUMP : ROUND);
  if (count === 3 && kinds[0] === ROUND && kinds[1] === ROUND && kinds[2] === ROUND) kinds[0] = JUMP;
  for (let i = 0; i < count; i++) place(things, kinds[i], LANES[order[i]]);
  if (count === 3) return lastLane;
  const free = LANES[order[count + Math.floor(Math.random() * (3 - count))]];
  if (Math.random() < 0.55) {
    let placed = 0;
    for (let s = 0; s < cheese.length && placed < CHEESE_LINE; s++) {
      if (!cheese[s].on) { cheese[s] = { z: FAR + CHEESE_STEP * (placed + 1.5), lane: free, on: true }; placed++; }
    }
  }
  return free;
};

type Phase = 'ready' | 'playing' | 'paused' | 'over';
const msSince = (from: number) => Date.now() - from;

/**
 * Sewer surfer, behind Home's cheese: the rat runs down a sewer, faster and faster, on the water between two stone
 * ledges. Swipe left and right to switch lanes, up to jump a trap or a barricade, down to slide under a pipe across
 * the tunnel; barrels and concrete pipes have to be gone round. Cheese floats down the lanes.
 *
 * The whole game runs on the UI thread (`useFrameCallback`): the world is one shared value, the swipes change it
 * from the UI thread too, and the screen only hears about the score a few times a second. The tunnel is drawn with
 * depth: everything is placed in lanes, height and depth, then scaled toward the vanishing point (`project`,
 * `placeAt`). What runs the tunnel's length (walls, ledges, water, wall pipes) is one still drawing; what passes you
 * moves, and fades in out of the dark at the far end (`fadeAt`, `Fog`) so nothing pops into view.
 */
export default function SewerSurferScreen() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [phase, setPhase] = useState<Phase>('ready');
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const phaseNow = useSharedValue<Phase>('ready');
  const setPhaseBoth = useCallback((p: Phase) => { phaseNow.set(p); setPhase(p); }, [phaseNow]);

  const world = useSharedValue<World>(freshWorld());
  const view = useSharedValue<Cam>(camera(390, 700));
  const running = useSharedValue(false);
  const crashedAt = useSharedValue(0);
  // 0 → 1 as the rat tips over after a crash.
  const tip = useSharedValue(0);
  // One move per touch: set once a touch has swiped.
  const swiped = useSharedValue(false);

  useEffect(() => { void getBest('sewer').then(setBest); }, []);

  const onCrash = useCallback((final: number) => {
    errorHaptic();
    tip.set(withTiming(1, { duration: 325 }));
    running.set(false);
    crashedAt.set(Date.now());
    setScore(final);
    setPhaseBoth('over');
    void getBest('sewer').then((b) => {
      setNewBest(final > b);
      setBest(Math.max(b, final));
      if (final > b) void recordScore('sewer', final);
    });
  }, [running, crashedAt, tip, setPhaseBoth]);

  const frame = useFrameCallback((info) => {
    'worklet';
    const g = world.value;
    if (!g.playing) return;
    const dt = Math.min(info.timeSincePreviousFrame ?? 16, 50) / 1000;
    const t = g.t + dt;
    const speed = Math.min(MAX_SPEED, START_SPEED + t * SPEED_UP);
    const step = speed * dt;
    const dist = g.dist + step;

    // He glides to his lane; his body turns toward it while he's crossing and straightens as he arrives.
    const x = g.x + (g.lane - g.x) * Math.min(1, dt * LANE_FOLLOW);
    const vx = (x - g.x) / Math.max(dt, 0.001);
    const turn = g.turn + (Math.max(-1, Math.min(1, vx / TURN_FULL)) - g.turn) * Math.min(1, dt * TURN_FOLLOW);
    const face = Math.abs(turn) > 0.05 ? Math.sign(turn) : g.face;
    const jumpT = g.jumpT < 0 || g.jumpT + dt >= JUMP_S ? -1 : g.jumpT + dt;
    const slideT = g.slideT < 0 || g.slideT + dt >= SLIDE_S ? -1 : g.slideT + dt;
    const height = jumpHeight(jumpT);

    // Everything comes toward him; what's passed him is gone. A new row comes out of the dark every so often.
    const things = g.things.map((o) => (!o.on ? o : o.z - step < GONE_Z ? { ...o, on: false } : { ...o, z: o.z - step }));
    const cheese = g.cheese.map((c) => (!c.on ? c : c.z - step < GONE_Z ? { ...c, on: false } : { ...c, z: c.z - step }));
    let nextRow = g.nextRow - dt, lastLane = g.lastLane;
    if (nextRow <= 0) {
      lastLane = spawnRow(things, cheese, dist, lastLane);
      nextRow = Math.max(ROW_GAP_MIN_S, ROW_GAP_S - t * ROW_GAP_TIGHTENS);
    }

    // What he touches at his own depth: something to jump unless he's over it, something across unless he's
    // sliding, something to go round always.
    let crashed = false, cheeses = g.cheeses;
    for (let i = 0; i < things.length; i++) {
      const o = things[i], kind = SLOTS[i].kind;
      if (!o.on || Math.abs(o.z - RAT_Z) > HIT_DEPTH) continue;
      if (kind === ACROSS) { if (slideT < 0) crashed = true; continue; }
      if (Math.abs(o.lane - x) > HIT_SIDE) continue;
      if (kind === ROUND || height < JUMP_TALL) crashed = true;
    }
    for (let i = 0; i < cheese.length; i++) {
      const c = cheese[i];
      if (c.on && Math.abs(c.z - RAT_Z) < HIT_DEPTH && Math.abs(c.lane - x) < 0.45) { cheese[i] = { ...c, on: false }; cheeses += 1; }
    }

    const score = Math.floor(dist * POINTS_PER_LANE) + cheeses * CHEESE_POINTS;
    let reportAt = g.reportAt;
    if (t >= reportAt) { reportAt = t + 0.1; runOnJS(setScore)(score); }
    if (cheeses > g.cheeses) runOnJS(lightHaptic)();

    world.value = {
      playing: !crashed, t, speed, dist, nextRow, lane: g.lane, x, turn, face, jumpT, slideT,
      things, cheese, lastLane, cheeses, score, reportAt,
    };
    if (crashed) runOnJS(onCrash)(score);
  }, false);

  const start = () => {
    selectionHaptic();
    world.set({ ...freshWorld(), playing: true });
    tip.set(0);
    setScore(0);
    setNewBest(false);
    setPhaseBoth('playing');
    running.set(true);
    frame.setActive(true);
  };

  const pause = useCallback(() => {
    if (phaseNow.get() !== 'playing') return;
    world.set({ ...world.get(), playing: false });
    frame.setActive(false);
    running.set(false);
    setPhaseBoth('paused');
  }, [frame, world, running, phaseNow, setPhaseBoth]);

  const resume = () => {
    world.set({ ...world.get(), playing: true });
    setPhaseBoth('playing');
    running.set(true);
    frame.setActive(true);
  };

  const tapWhenStopped = () => {
    const p = phaseNow.get();
    if (p === 'ready') start();
    else if (p === 'paused') resume();
    else if (p === 'over' && msSince(crashedAt.get()) > RESTART_AFTER_MS) start();
  };

  // Anywhere under the header: a swipe acts the moment it's gone far enough, before the finger lifts. Down in the air
  // drops him straight into a slide; up while sliding jumps.
  const touch = Gesture.Pan().minDistance(0)
    .onBegin(() => {
      swiped.set(false);
      if (!running.get()) runOnJS(tapWhenStopped)();
    })
    .onUpdate((e) => {
      if (!running.get() || swiped.get()) return;
      const ax = Math.abs(e.translationX), ay = Math.abs(e.translationY);
      if (Math.max(ax, ay) < SWIPE) return;
      swiped.set(true);
      const g = world.get();
      if (ax > ay) world.set({ ...g, lane: Math.max(-1, Math.min(1, g.lane + Math.sign(e.translationX))) });
      else if (e.translationY < 0) { if (g.jumpT < 0) world.set({ ...g, jumpT: 0, slideT: -1 }); }
      else world.set({ ...g, slideT: 0, jumpT: -1 });
    });

  useFocusEffect(useCallback(() => () => pause(), [pause]));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'active') pause(); });
    return () => sub.remove();
  }, [pause]);

  const cam = camera(size.w || 390, size.h || 700);
  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Sewer surfer', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />

      <GestureDetector gesture={touch}>
        <View style={s.game}
          onLayout={(e) => {
            const { width: w, height: h } = e.nativeEvent.layout;
            setSize({ w, h }); view.set(camera(w, h));
          }}>
          {size.w > 0 && (
            <>
              <Tunnel w={size.w} h={size.h} />
              {Array.from({ length: RIPPLES }, (_, i) => <Ripple key={i} world={world} view={view} index={i} />)}
              {Array.from({ length: ARCHES }, (_, i) => <Arch key={i} world={world} view={view} index={i} cam={cam} />)}
              {Array.from({ length: WALL_THINGS }, (_, i) => <WallThing key={i} world={world} view={view} index={i} kr={cam.kr} />)}
              {Array.from({ length: LAMPS }, (_, i) => <Lamp key={i} world={world} view={view} index={i} cam={cam} />)}
              {Array.from({ length: LAMPS }, (_, i) => <LampOnWater key={i} world={world} view={view} index={i} />)}
              {Array.from({ length: LITTER }, (_, i) => <Litter key={i} world={world} view={view} index={i} kr={cam.kr} />)}
              {SLOTS.map((_, i) => <Obstacle key={i} world={world} view={view} index={i} kr={cam.kr} />)}
              {Array.from({ length: CHEESES }, (_, i) => <FloatingCheese key={i} world={world} view={view} index={i} px={CHEESE_W * cam.kr} />)}
              <Fog w={size.w} h={size.h} />
              <Runner world={world} view={view} tip={tip} />
            </>
          )}

          <View style={s.hud} pointerEvents="none">
            <HeaderChip label={score.toLocaleString()} icon={<CheeseIcon size={18} filled fillColor={C.yellow} color={C.text} />} />
            <HeaderChip label={`Best ${best.toLocaleString()}`} />
          </View>

          {phase !== 'playing' && (
            <Animated.View entering={overlayIn} style={s.overlay} pointerEvents="none">
              <PeekCard bg={phase === 'over' && !newBest ? C.purpleBg : C.yellow} ratWidth={110} style={s.panel} cardStyle={s.panelCard}>
                <Text style={s.panelTitle}>{phase === 'ready' ? 'Ready?' : phase === 'paused' ? 'Paused' : newBest ? 'New best!' : 'Splash!'}</Text>
                {phase === 'over' && (
                  <View style={s.tiles}>
                    <StatTile bg={newBest ? C.yellowSoft : C.purpleSoft} value={score.toLocaleString()} label="points" />
                    <StatTile bg={newBest ? C.yellowSoft : C.purpleSoft} value={best.toLocaleString()} label="your best" />
                  </View>
                )}
                {phase === 'ready' && <Text style={s.panelHint}>{'Swipe to switch lanes\nUp to jump traps · down to slide under pipes'}</Text>}
                <Text style={s.panelText}>{phase === 'over' ? 'Tap to go again' : phase === 'paused' ? 'Tap to keep going' : 'Tap to start'}</Text>
              </PeekCard>
            </Animated.View>
          )}
        </View>
      </GestureDetector>
    </SafeAreaView>
  );
}

// The part of the sewer that runs its whole length, so it doesn't move: stone walls and vault (their courses running
// off to the dark), a pipe along each wall, the stone ledges with moss on their edges, the water with the lanes'
// currents, and at the dark end a grate with the water rushing through it.
function Tunnel({ w, h }: { w: number; h: number }) {
  const v = camera(w, h);
  const p = (x: number, ht: number, z: number) => project(v, x, ht, z);
  const strip = (a: [number, number], b: [number, number]) => {
    const [f1, n1, n2, f2] = [p(a[0], a[1], FAR), p(a[0], a[1], NEAR), p(b[0], b[1], NEAR), p(b[0], b[1], FAR)];
    return `M${f1.x},${f1.y} L${n1.x},${n1.y} L${n2.x},${n2.y} L${f2.x},${f2.y} Z`;
  };
  const along = (x: number, ht: number) => { const a = p(x, ht, FAR), b = p(x, ht, NEAR); return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }; };

  const courses: { x: number; h: number }[] = [];
  for (let ht = LEDGE_H + 0.3; ht < v.spring; ht += 0.3) courses.push({ x: -WALL, h: ht }, { x: WALL, h: ht });
  for (let deg = 12; deg < 180; deg += 12) {
    const a = (deg * Math.PI) / 180;
    courses.push({ x: WALL * Math.cos(a), h: v.spring + WALL * Math.sin(a) });
  }
  const fl = p(-WALL, 0, FAR), fr = p(WALL, 0, FAR), sl = p(-WALL, v.spring, FAR), sr = p(WALL, v.spring, FAR);
  const r = (sr.x - sl.x) / 2;
  const hole = `M${fl.x},${fl.y} L${sl.x},${sl.y} A${r},${r} 0 0 1 ${sr.x},${sr.y} L${fr.x},${fr.y} Z`;
  const pl = v.spring * PIPE_L, pr = v.spring * PIPE_R;

  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      <Rect x={0} y={0} width={w} height={h} fill={SEWER.stone} />
      {courses.map((c, i) => <Line key={i} {...along(c.x, c.h)} stroke={SEWER.mortar} strokeWidth={1.5} />)}
      <Path d={strip([-WALL + 0.02, pl], [-WALL + 0.02, pl + PIPE_L_H])} fill={SEWER.metal} stroke={C.text} strokeWidth={2} />
      <Line {...along(-WALL + 0.02, pl + PIPE_L_H * 0.7)} stroke={SEWER.steel} strokeWidth={2} />
      <Path d={strip([WALL - 0.02, pr], [WALL - 0.02, pr + PIPE_R_H])} fill={SEWER.metal} stroke={C.text} strokeWidth={2} />
      <Line {...along(WALL - 0.02, pr + PIPE_R_H * 0.7)} stroke={SEWER.steel} strokeWidth={2} />
      <Path d={hole} fill={SEWER.hole} stroke={C.text} strokeWidth={2} />
      <Grate v={v} />
      {[-1, 1].map((side) => (
        <Path key={`t${side}`} d={strip([side * WATER, LEDGE_H], [side * WALL, LEDGE_H])} fill={SEWER.ledge} stroke={C.text} strokeWidth={2} />
      ))}
      {[-1, 1].map((side) => (
        <Path key={`m${side}`} d={strip([side * WATER, LEDGE_H], [side * (WATER + 0.06), LEDGE_H])} fill={SEWER.slimeDark} />
      ))}
      {[-1, 1].map((side) => (
        <Path key={`f${side}`} d={strip([side * WATER, 0], [side * WATER, LEDGE_H])} fill={SEWER.ledgeFace} stroke={C.text} strokeWidth={2} />
      ))}
      <Path d={strip([-WATER, 0], [WATER, 0])} fill={SEWER.water} />
      {[-0.5, 0.5].map((x) => <Line key={x} {...along(x, 0)} stroke={SEWER.waterLight} strokeWidth={2.5} />)}
    </Svg>
  );
}

// The grate at the far end: a frame, its bars, and the water foaming through at the bottom.
function Grate({ v }: { v: Cam }) {
  const p = (x: number, ht: number) => project(v, x, ht, FAR);
  const tl = p(-GRATE_HALF, GRATE_H), br = p(GRATE_HALF, 0);
  const bars: number[] = [];
  for (let x = -GRATE_HALF + GRATE_BAR; x < GRATE_HALF - 0.01; x += GRATE_BAR) bars.push(x);
  const k = scaleAt(v, FAR);
  return (
    <>
      <Rect x={tl.x} y={tl.y} width={br.x - tl.x} height={br.y - tl.y} fill={SEWER.mortar} stroke={C.text} strokeWidth={1.5} />
      {bars.map((x) => {
        const top = p(x, GRATE_H), bottom = p(x, 0);
        return <Line key={x} x1={top.x} y1={top.y} x2={bottom.x} y2={bottom.y} stroke={SEWER.metal} strokeWidth={Math.max(1.5, k * 0.05)} />;
      })}
      <Rect x={tl.x - k * 0.06} y={tl.y - k * 0.06} width={br.x - tl.x + k * 0.12} height={k * 0.1} fill={SEWER.rustDark} stroke={C.text} strokeWidth={1} />
      <Ellipse cx={v.cx} cy={br.y} rx={(br.x - tl.x) * 0.6} ry={k * 0.08} fill={SEWER.foam} opacity={0.8} />
    </>
  );
}

// The haze the far end sinks into, over everything farther than FOG_Z: things come out of it rather than appearing,
// and show as dark shapes against it before they're close.
function Fog({ w, h }: { w: number; h: number }) {
  const v = camera(w, h);
  const mid = project(v, 0, v.spring * 0.55, FAR);
  const rx = WALL * scaleAt(v, FOG_Z) * 1.15;
  return (
    <Svg width={w} height={h} style={[StyleSheet.absoluteFill, { zIndex: Math.round(2000 - FOG_Z * 50) }]} pointerEvents="none">
      <Defs>
        <RadialGradient id="sewerFog" cx="50%" cy="50%" r="50%" fx="50%" fy="50%">
          <Stop offset="0" stopColor={SEWER.fog} stopOpacity={0.9} />
          <Stop offset="0.25" stopColor={SEWER.fog} stopOpacity={0.7} />
          <Stop offset="0.5" stopColor={SEWER.fog} stopOpacity={0.4} />
          <Stop offset="0.75" stopColor={SEWER.fog} stopOpacity={0.14} />
          <Stop offset="1" stopColor={SEWER.fogClear} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={mid.x} cy={mid.y} rx={rx} ry={rx * 1.1} fill="url(#sewerFog)" />
    </Svg>
  );
}

// Places a box drawn at the rat's scale (`w` × `h` points there) at depth z, across `x`, its bottom `up` lanes off the
// water: moved, then scaled toward the vanishing point about its middle. Nearer things draw over farther ones, and
// it fades in out of the dark.
const placeAt = (v: Cam, z: number, x: number, up: number, w: number, h: number) => {
  'worklet';
  const sc = scaleAt(v, z) / v.kr;
  const at = project(v, x, up, z);
  return {
    opacity: fadeAt(z),
    zIndex: Math.round(2000 - z * 50),
    transform: [{ translateX: at.x - w / 2 }, { translateY: at.y - h / 2 - (h * sc) / 2 }, { scale: sc }],
  };
};

// A stone arch across the tunnel. It carries what has to pass with it: the collars on the wall pipes, the joints in
// the ledges' stones, and slime run down from the arch on some.
function Arch({ world, view, index, cam }: { world: SharedValue<World>; view: SharedValue<Cam>; index: number; cam: Cam }) {
  const H = cam.spring + WALL;
  const pct = (n: number) => `${n * 100}%` as const;
  const topOf = (h: number) => pct((H - h) / H);
  const ledge = (WALL - WATER) / (WALL * 2);
  const style = useAnimatedStyle(() => {
    const v = view.value;
    const z = cycleZ(index, ARCH_EVERY, ARCHES, world.value.dist);
    const w = WALL * 2 * v.kr, h = (v.spring + WALL) * v.kr, band = 0.16 * v.kr;
    return {
      width: w, height: h, borderTopLeftRadius: w / 2, borderTopRightRadius: w / 2,
      borderTopWidth: band, borderLeftWidth: band, borderRightWidth: band, ...placeAt(v, z, 0, 0, w, h),
    };
  });
  return (
    <Animated.View style={[s.thing, s.arch, style]} pointerEvents="none">
      <View style={[s.collar, { left: '-2%', top: topOf(cam.spring * PIPE_L + PIPE_L_H + 0.06), height: pct((PIPE_L_H + 0.12) / H) }]} />
      <View style={[s.collar, { right: '-2%', top: topOf(cam.spring * PIPE_R + PIPE_R_H + 0.06), height: pct((PIPE_R_H + 0.12) / H) }]} />
      <View style={[s.joint, { left: pct(ledge - 0.004), height: pct(LEDGE_H / H) }]} />
      <View style={[s.joint, { right: pct(ledge - 0.004), height: pct(LEDGE_H / H) }]} />
      <View style={[s.ledgeJoint, { left: 0, width: pct(ledge), bottom: pct(LEDGE_H / H) }]} />
      <View style={[s.ledgeJoint, { right: 0, width: pct(ledge), bottom: pct(LEDGE_H / H) }]} />
      {index % 2 === 0 && <View style={[s.slime, { left: '-4%', top: topOf(cam.spring + 0.12) }]}><SlimeArt width={0.3 * cam.kr} height={0.45 * cam.kr} /></View>}
      {index % 3 === 1 && <View style={[s.slime, { right: '-4%', top: topOf(cam.spring + 0.12) }]}><SlimeArt width={0.3 * cam.kr} height={0.45 * cam.kr} /></View>}
    </Animated.View>
  );
}

// Where a lamp is, and how strong its light: lamps come round nearer the camera than other things, so a lamp has
// gone up off the top of the screen before it comes round again, and never has to vanish where you can see it. Its
// light dims slowly as it comes near, long before its cone could sweep across the screen, so nothing flashes.
const lampZ = (index: number, dist: number) => {
  'worklet';
  return cycleZ(index, LAMP_EVERY, LAMPS, dist + LAMP_EVERY / 2) - RAT_Z * LAMP_NEARER;
};
const lightAt = (z: number) => {
  'worklet';
  const t = Math.max(0, Math.min(1, (z - LIGHT_GONE_Z) / (LIGHT_FULL_Z - LIGHT_GONE_Z)));
  return t * t * (3 - 2 * t);
};

// A dome lamp hung on its rod from the top of the vault, its cone of light falling under it. The lamp itself only
// fades in from the dark and rides off the top of the screen; its light fades in and out gently (`lightAt`).
function Lamp({ world, view, index, cam }: { world: SharedValue<World>; view: SharedValue<Cam>; index: number; cam: Cam }) {
  const lampBottom = cam.cam + LAMP_ABOVE_EYE;
  const total = cam.spring + WALL - (lampBottom - BEAM_DOWN);
  const style = useAnimatedStyle(() => {
    const v = view.value;
    const z = lampZ(index, world.value.dist);
    const bottom = v.cam + LAMP_ABOVE_EYE - BEAM_DOWN;
    const w = BEAM_W * v.kr, h = (v.spring + WALL - bottom) * v.kr;
    return { width: w, height: h, ...placeAt(v, z, 0, bottom, w, h) };
  });
  const beam = useAnimatedStyle(() => ({ opacity: lightAt(lampZ(index, world.value.dist)) }));
  return (
    <Animated.View style={[s.thing, s.lamp, style]} pointerEvents="none">
      <View style={s.rod} />
      <View style={{ width: `${(LAMP_W / BEAM_W) * 100}%`, height: `${(LAMP_H / total) * 100}%` }}>
        <LampArt width={LAMP_W * cam.kr} height={LAMP_H * cam.kr} />
      </View>
      <Animated.View style={[{ width: '100%', height: `${(BEAM_DOWN / total) * 100}%` }, beam]}>
        <BeamArt width={BEAM_W * cam.kr} height={BEAM_DOWN * cam.kr} />
      </Animated.View>
    </Animated.View>
  );
}

// A lamp's light on the water under it, wavering.
function LampOnWater({ world, view, index }: { world: SharedValue<World>; view: SharedValue<Cam>; index: number }) {
  const style = useAnimatedStyle(() => {
    const v = view.value;
    const z = lampZ(index, world.value.dist);
    const w = 0.6 * v.kr, h = 0.16 * v.kr;
    const placed = placeAt(v, z, Math.sin(world.value.t * 3 + index) * 0.04, 0, w, h);
    return { width: w, height: h, ...placed, zIndex: 2, opacity: placed.opacity * 0.9 * lightAt(z) };
  });
  return (
    <Animated.View style={[s.thing, s.glint, style]} pointerEvents="none">
      <View style={s.glintLine} />
      <View style={[s.glintLine, s.glintMid]} />
      <View style={[s.glintLine, s.glintShort]} />
    </Animated.View>
  );
}

// A light streak on the water, coming down the lanes with the current.
function Ripple({ world, view, index }: { world: SharedValue<World>; view: SharedValue<Cam>; index: number }) {
  const across = (((index * 7919) % 26) / 10 - 1.3);
  const style = useAnimatedStyle(() => {
    const v = view.value;
    const z = cycleZ(index, (FAR - RAT_Z * 0.6) / RIPPLES, RIPPLES, world.value.dist * 1.1);
    const w = (0.4 + (index % 3) * 0.15) * v.kr, h = 0.035 * v.kr;
    return { width: w, height: h, borderRadius: h, ...placeAt(v, z, across, 0, w, h), zIndex: 1 };
  });
  return <Animated.View style={[s.thing, s.ripple, style]} pointerEvents="none" />;
}

// Litter floating down by the ledges: a plank, a bottle, a sheet of paper. Only scenery; it can't be hit.
function Litter({ world, view, index, kr }: { world: SharedValue<World>; view: SharedValue<Cam>; index: number; kr: number }) {
  const across = (index % 2 ? 1 : -1) * (1.28 + (index % 3) * 0.04);
  const style = useAnimatedStyle(() => {
    const v = view.value;
    const z = cycleZ(index, (FAR - RAT_Z * 0.6) / LITTER, LITTER, world.value.dist + index * 1.7);
    const w = 0.5 * v.kr, h = 0.16 * v.kr;
    return { width: w, height: h, ...placeAt(v, z, across, -0.03 + Math.sin(world.value.t * 2 + index) * 0.015, w, h) };
  });
  return (
    <Animated.View style={[s.thing, style]} pointerEvents="none">
      <DebrisArt kind={index % 3} width={0.5 * kr} height={0.16 * kr} />
    </Animated.View>
  );
}

// On the walls as you pass: pipe mouths pouring into the channel, and valve wheels, one side then the other.
function WallThing({ world, view, index, kr }: { world: SharedValue<World>; view: SharedValue<Cam>; index: number; kr: number }) {
  const side = index % 2 ? 1 : -1;
  const outflow = Math.floor(index / 2) % 2 === 0;
  const bw = outflow ? 1.2 : 0.7, bh = outflow ? 1.6 : 1.5;
  const style = useAnimatedStyle(() => {
    const v = view.value;
    const z = cycleZ(index, WALL_EVERY, WALL_THINGS, world.value.dist + WALL_EVERY * 0.4);
    const w = bw * v.kr, h = bh * v.kr;
    return { width: w, height: h, ...placeAt(v, z, side * (WALL - bw / 2 - 0.02), outflow ? -0.02 : LEDGE_H + 0.15, w, h) };
  });
  return (
    <Animated.View style={[s.thing, style]} pointerEvents="none">
      {outflow ? (
        <View style={side > 0 ? s.mirror : undefined}><OutflowArt width={bw * kr} height={bh * kr} /></View>
      ) : <View style={side > 0 ? s.mirror : undefined}><ValveArt width={bw * kr} height={bh * kr} /></View>}
    </Animated.View>
  );
}

// The box an obstacle fills, in lanes, how far its bottom is off the water, and where it sits across.
const boxOf = (slot: number) => {
  'worklet';
  const { kind, look } = SLOTS[slot];
  if (kind === JUMP) return { w: JUMP_W, h: JUMP_TALL, up: 0, across: false };
  if (kind === ROUND) return look === 0 ? { w: BARREL_W, h: BARREL_H, up: -0.06, across: false } : { w: CONCRETE_W, h: CONCRETE_H, up: -0.05, across: false };
  return look === 0 ? { w: WALL * 2, h: PIPE_THICK, up: ACROSS_BOTTOM, across: true } : { w: TANK_W, h: TANK_H, up: ACROSS_BOTTOM - 0.04, across: true };
};

// One slot of the obstacle pool: always the same thing, drawn once, only moved.
function Obstacle({ world, view, index, kr }: { world: SharedValue<World>; view: SharedValue<Cam>; index: number; kr: number }) {
  const { kind, look } = SLOTS[index];
  const box = boxOf(index);
  const style = useAnimatedStyle(() => {
    const v = view.value, o = world.value.things[index];
    const b = boxOf(index);
    const w = b.w * v.kr, h = b.h * v.kr;
    if (!o.on) return { width: w, height: h, opacity: 0 };
    return { width: w, height: h, ...placeAt(v, o.z, b.across ? 0 : o.lane, b.up, w, h) };
  });
  const w = box.w * kr, h = box.h * kr;
  const art = kind === JUMP ? (look === 0 ? <TrapArt width={w} height={h} /> : <BarricadeArt width={w} height={h} />)
    : kind === ROUND ? (look === 0 ? <BarrelArt width={w} height={h} /> : <ConcretePipeArt width={w} height={h} />)
      : look === 0 ? <BigPipeArt width={w} height={h} /> : <TankArt width={w} height={h} />;
  return <Animated.View style={[s.thing, style]} pointerEvents="none">{art}</Animated.View>;
}

// A cheese floating down a lane, bobbing, its light on the water under it. `px` is its size where the rat runs.
function FloatingCheese({ world, view, index, px }: { world: SharedValue<World>; view: SharedValue<Cam>; index: number; px: number }) {
  const style = useAnimatedStyle(() => {
    const v = view.value, c = world.value.cheese[index];
    if (!c.on || c.z > FAR) return { opacity: 0 };
    return placeAt(v, c.z, c.lane, CHEESE_H + Math.sin(world.value.t * 5 + index) * 0.03, px, px);
  });
  return (
    <Animated.View style={[s.thing, { width: px, height: px }, style]} pointerEvents="none">
      <View style={s.reflection}>
        <View style={s.reflectionLine} />
        <View style={[s.reflectionLine, s.reflectionShort]} />
      </View>
      <CheeseIcon size={px} filled fillColor={C.yellow} color={C.text} weight={2.5} />
    </Animated.View>
  );
}

// The rat at his depth: the water breaking round his feet, then the strip of the moment — running (straight, or turned
// toward the lane he's crossing to), in the air, or sliding.
function Runner({ world, view, tip }: { world: SharedValue<World>; view: SharedValue<Cam>; tip: SharedValue<number> }) {
  const wake = useAnimatedStyle(() => {
    const v = view.value, g = world.value;
    const w = 0.75 * v.kr * (1 - jumpHeight(g.jumpT) * 0.5);
    const at = project(v, g.x, 0, RAT_Z);
    return {
      zIndex: Math.round(2000 - RAT_Z * 50) + 1, width: w, height: w * 0.24, borderRadius: w,
      opacity: tip.value > 0 ? 0.4 : 0.75,
      transform: [{ translateX: at.x - w / 2 }, { translateY: at.y - w * 0.12 }],
    };
  });
  const body = useAnimatedStyle(() => {
    const v = view.value, g = world.value;
    const pic = PIC_LANES * v.kr;
    const at = project(v, g.x, jumpHeight(g.jumpT), RAT_Z);
    const crashed = tip.value > 0;
    return {
      zIndex: Math.round(2000 - RAT_Z * 50) + 2, width: pic, height: pic,
      transform: [
        { translateX: at.x - pic / 2 },
        { translateY: at.y - pic * FEET_AT },
        { rotate: `${crashed ? tip.value * TIP_OVER * g.face : g.turn * MAX_LEAN}rad` },
        // The pictures turn to his left; a turn to the right is the same run mirrored.
        { scaleX: g.face > 0 ? -1 : 1 },
      ],
    };
  });
  return (
    <>
      <Animated.View style={[s.thing, s.wake, wake]} pointerEvents="none" />
      <Animated.View style={[s.thing, s.runner, body]} pointerEvents="none">
        {MOVES.map((m) => <RatStrip key={m} move={m} world={world} view={view} />)}
      </Animated.View>
    </>
  );
}

// Which picture shows now: a jump or a slide first, otherwise the run, turned as far as his body is.
const pictureNow = (g: World): { move: Move; at: number } => {
  'worklet';
  if (g.jumpT >= 0) return { move: 'jump', at: Math.min(STRIPS.jump.frames - 1, Math.floor((g.jumpT / JUMP_S) * STRIPS.jump.frames)) };
  if (g.slideT >= 0) return { move: 'slide', at: Math.floor(g.slideT * SLIDE_FPS) % STRIPS.slide.frames };
  const turn = Math.abs(g.turn);
  return { move: turn < 0.3 ? 'run' : turn < 0.7 ? 'turn' : 'turned', at: Math.floor(g.t * RUN_FPS) % STRIPS.run.frames };
};

// One move's strip in a window one picture wide: shown while it's the move, slid along to the picture of the moment.
// All five are mounted from the start, so nothing flickers the first time.
function RatStrip({ move, world, view }: { move: Move; world: SharedValue<World>; view: SharedValue<Cam> }) {
  const { src, frames } = STRIPS[move];
  const shown = useAnimatedStyle(() => ({ opacity: pictureNow(world.value).move === move ? 1 : 0 }));
  const slide = useAnimatedStyle(() => {
    const now = pictureNow(world.value);
    return { transform: [{ translateX: now.move === move ? -now.at * PIC_LANES * view.value.kr : 0 }] };
  });
  return (
    <Animated.View style={[s.window, shown]}>
      <Animated.Image source={src} style={[s.strip, { width: `${frames * 100}%` }, slide]} />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SEWER.water },
  game: { flex: 1, overflow: 'hidden', backgroundColor: SEWER.stone },
  thing: { position: 'absolute', left: 0, top: 0 },
  mirror: { transform: [{ scaleX: -1 }] },
  window: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  strip: { position: 'absolute', left: 0, top: 0, height: '100%' },
  runner: { transformOrigin: ['50%', `${FEET_AT * 100}%`, 0] },
  hud: { position: 'absolute', top: Spacing.md, left: Spacing.screen, right: Spacing.screen, flexDirection: 'row', justifyContent: 'space-between', zIndex: 3000 },

  arch: { borderColor: SEWER.stoneDark },
  collar: { position: 'absolute', width: '4%', backgroundColor: SEWER.rustDark, borderWidth: 1.5, borderColor: C.text, borderRadius: 3 },
  joint: { position: 'absolute', bottom: 0, width: '0.8%', backgroundColor: C.text },
  ledgeJoint: { position: 'absolute', height: 2, backgroundColor: C.text },
  slime: { position: 'absolute' },
  lamp: { alignItems: 'center' },
  rod: { flex: 1, width: '2%', backgroundColor: SEWER.shade },
  glint: { alignItems: 'center', justifyContent: 'space-between' },
  glintLine: { width: '70%', height: '18%', borderRadius: Radius.pill, backgroundColor: SEWER.reflection },
  glintMid: { width: '50%' },
  glintShort: { width: '30%' },
  ripple: { backgroundColor: SEWER.waterLight, opacity: 0.8 },
  reflection: { position: 'absolute', top: '100%', left: '10%', right: '10%', alignItems: 'center', gap: 3 },
  reflectionLine: { width: '100%', height: 3, borderRadius: 2, backgroundColor: SEWER.reflection },
  reflectionShort: { width: '60%' },
  wake: { backgroundColor: SEWER.foam },

  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.screen * 2, zIndex: 3001 },
  panel: { alignSelf: 'stretch' },
  panelCard: { alignItems: 'center', gap: Spacing.sm },
  panelTitle: { ...Type.h1, color: C.text },
  panelHint: { ...Type.caption, color: C.text, textAlign: 'center' },
  panelText: { ...Type.caption, color: C.text },
  tiles: { flexDirection: 'row', gap: Spacing.md, alignSelf: 'stretch' },
});
