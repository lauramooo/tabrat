import { memo, useEffect, useId, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import Svg, { Defs, G, Mask, Path, Rect } from 'react-native-svg';
import { C } from '@/constants/colors';
import { RAT_FPS, RAT_FRAMES, RAT_MOVES, RAT_PATHS, RAT_PIVOT, RAT_SIZE } from '@/components/ratVector';

// How long the rat holds each pose, in frames: reading, glasses slipped, paw on the glasses.
const HOLD = { rest: 22, low: 14, up: 12 };

// The loop, one entry per frame: which pose is showing.
const SEQUENCE: number[] = (() => {
  const { rest, droop, raise, drop } = RAT_MOVES;
  const low = droop[droop.length - 1];
  const up = raise[raise.length - 1];
  return [...Array(HOLD.rest).fill(rest), ...droop, ...Array(HOLD.low).fill(low), ...raise, ...Array(HOLD.up).fill(up), ...drop, rest];
})();

/**
 * The rat reading a receipt: its glasses slip, it pushes them back up with a paw, and goes back to
 * reading. Drawn as vectors (see tools/rat-frames), so it's sharp at any size. Only while a receipt is
 * being scanned (`still` shows it at rest). Holds still on the first drawing when the system asks for
 * reduced motion.
 */
export function ReadingRat({ width, still }: { width: number; still?: boolean }) {
  return still ? <Rat width={width} frame={RAT_MOVES.rest} /> : <RatPlaying width={width} />;
}

function RatPlaying({ width }: { width: number }) {
  const [frame, setFrame] = useState<number>(RAT_MOVES.rest);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => { if (live) setReduceMotion(on); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { live = false; sub.remove(); };
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const start = Date.now();
    // Follows the clock, not a count of ticks, so a slow frame doesn't stretch the loop.
    const timer = setInterval(() => {
      const at = Math.floor(((Date.now() - start) * RAT_FPS) / 1000) % SEQUENCE.length;
      setFrame(SEQUENCE[at]);
    }, 1000 / RAT_FPS / 2);
    return () => clearInterval(timer);
  }, [reduceMotion]);

  return <Rat width={width} frame={reduceMotion ? RAT_MOVES.rest : frame} />;
}

// What never changes while it plays: drawn once, not re-parsed every frame.
const Fills = memo(function Fills() {
  return (
    <>
      <Path d={RAT_PATHS.body} fill={C.homeBg} />
      <Path d={RAT_PATHS.paper} fill={C.tripBg} />
      <Path d={RAT_PATHS.eye} fill={C.white} />
    </>
  );
});
const BackInk = memo(function BackInk() {
  return <Path d={RAT_PATHS.backInk} fill={C.text} />;
});
const Arm = memo(function Arm({ pose, rot, cover, ink }: { pose: 'armDown' | 'armUp'; rot: number; cover: number; ink: number }) {
  const turn = `rotate(${rot} ${RAT_PIVOT.x} ${RAT_PIVOT.y})`;
  const p = RAT_PATHS[pose];
  return (
    <>
      <Path d={p.fill} fill={C.homeBg} opacity={cover} transform={turn} />
      <Path d={p.ink} fill={C.text} opacity={ink} transform={turn} />
    </>
  );
});

function Rat({ width, frame }: { width: number; frame: number }) {
  const maskId = `ratCover${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const f = RAT_FRAMES[frame];
  const height = (RAT_SIZE.height * width) / RAT_SIZE.width;
  const turn = (rot: number) => `rotate(${rot} ${RAT_PIVOT.x} ${RAT_PIVOT.y})`;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${RAT_SIZE.width} ${RAT_SIZE.height}`} pointerEvents="none">
      <Defs>
        {/* the arm hides what's behind it: everything but the area it covers */}
        <Mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={RAT_SIZE.width} height={RAT_SIZE.height}>
          <Rect x={0} y={0} width={RAT_SIZE.width} height={RAT_SIZE.height} fill="#fff" />
          <Path d={RAT_PATHS.armDown.hides} fill="#000" opacity={f.cover2} transform={turn(f.rot2)} />
          <Path d={RAT_PATHS.armUp.hides} fill="#000" opacity={f.cover3} transform={turn(f.rot3)} />
        </Mask>
      </Defs>
      <Fills />
      <G mask={`url(#${maskId})`}>
        <BackInk />
        {f.glasses.map(([d, opacity], i) => <Path key={i} d={d} fill={C.text} opacity={opacity} />)}
      </G>
      <Arm pose="armDown" rot={f.rot2} cover={f.cover2} ink={f.ink2} />
      <Arm pose="armUp" rot={f.rot3} cover={f.cover3} ink={f.ink3} />
    </Svg>
  );
}
