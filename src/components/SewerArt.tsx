import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { C, SEWER } from '@/constants/colors';

/**
 * Sewer surfer's props, drawn in code like the other games' stand-ins (`MouseTrap` in GameParts): flat colour, black
 * outlines. Each is drawn in a box the size of the thing in lanes × 100 (a barrel 0.7 lanes wide is 70 across), so the
 * game sizes it by the lane and the line stays the same weight on every prop.
 */

const INK = C.text;
const LINE = 2.6;

// The water breaking round something standing in it.
function Foam({ cx, cy, rx }: { cx: number; cy: number; rx: number }) {
  return <Ellipse cx={cx} cy={cy} rx={rx} ry={rx * 0.16} fill={SEWER.foam} opacity={0.85} />;
}

/** Jump it: a snap trap on a floating board, cheese on the bait plate. 95 × 42. */
export function TrapArt({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 95 42">
      <Foam cx={47.5} cy={38} rx={50} />
      <Rect x={4} y={28} width={87} height={10} rx={3} fill={SEWER.woodDark} stroke={INK} strokeWidth={LINE} />
      <Rect x={14} y={20} width={67} height={11} rx={2} fill={SEWER.wood} stroke={INK} strokeWidth={LINE} />
      {/* The spring and the snap bar, cocked back. */}
      <Circle cx={38} cy={21} r={4} fill="none" stroke={INK} strokeWidth={LINE + 1.6} />
      <Circle cx={38} cy={21} r={4} fill="none" stroke={SEWER.steel} strokeWidth={LINE - 0.6} />
      <Path d="M38 21 L22 4 L54 4 L44 15" fill="none" stroke={INK} strokeWidth={LINE + 2.2} strokeLinejoin="round" strokeLinecap="round" />
      <Path d="M38 21 L22 4 L54 4 L44 15" fill="none" stroke={SEWER.steel} strokeWidth={LINE - 0.4} strokeLinejoin="round" strokeLinecap="round" />
      {/* The bait plate, and the cheese on it. */}
      <Rect x={56} y={16} width={16} height={5} rx={1.5} fill={SEWER.steel} stroke={INK} strokeWidth={LINE - 0.6} />
      <Path d="M57 16 L71 16 L71 8 Z" fill={C.yellow} stroke={INK} strokeWidth={LINE - 0.4} strokeLinejoin="round" />
      <Circle cx={67} cy={13} r={1.4} fill={INK} />
    </Svg>
  );
}

/** Jump it: a broken barricade, two posts lashed with rope and a split plank. 95 × 42. */
export function BarricadeArt({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 95 42">
      <Foam cx={47.5} cy={38} rx={50} />
      <Path d="M4 14 L44 11 L40 17 L48 20 L46 26 L5 28 Z" fill={SEWER.wood} stroke={INK} strokeWidth={LINE} strokeLinejoin="round" />
      <Path d="M50 12 L91 14 L90 28 L50 26 L53 20 L47 17 Z" fill={SEWER.wood} stroke={INK} strokeWidth={LINE} strokeLinejoin="round" />
      <Line x1={10} y1={20} x2={36} y2={19} stroke={SEWER.woodDark} strokeWidth={1.6} />
      <Line x1={58} y1={19} x2={84} y2={21} stroke={SEWER.woodDark} strokeWidth={1.6} />
      {[10, 77].map((x) => (
        <G key={x}>
          <Rect x={x} y={2} width={9} height={37} rx={2} fill={SEWER.woodDark} stroke={INK} strokeWidth={LINE} />
          <Rect x={x - 1.5} y={17} width={12} height={3} rx={1} fill={SEWER.rope} stroke={INK} strokeWidth={1.4} />
          <Rect x={x - 1.5} y={22} width={12} height={3} rx={1} fill={SEWER.rope} stroke={INK} strokeWidth={1.4} />
        </G>
      ))}
    </Svg>
  );
}

/** Go round it: a rusty oil drum sunk to its lower rib and leaning, bare grey metal where the rust has flaked. 70 × 85. */
export function BarrelArt({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 70 85">
      <Foam cx={35} cy={80} rx={40} />
      <G transform="rotate(-5 35 80)">
        <Path d="M8 14 L8 78 Q35 86 62 78 L62 14 Z" fill={SEWER.rust} stroke={INK} strokeWidth={LINE} strokeLinejoin="round" />
        <Path d="M12 22 Q22 18 26 28 Q30 34 22 40 Q14 42 12 34 Z" fill={SEWER.rustLight} />
        <Path d="M40 44 Q50 40 56 48 Q58 58 50 60 Q42 58 44 52 Z" fill={SEWER.metal} stroke={INK} strokeWidth={1} />
        <Path d="M30 60 Q38 58 40 66 Q34 72 28 68 Z" fill={SEWER.rustLight} />
        <Path d="M44 20 Q52 18 56 24 Q52 30 46 28 Z" fill={SEWER.metal} stroke={INK} strokeWidth={1} />
        <Path d="M8 36 Q35 43 62 36" fill="none" stroke={INK} strokeWidth={LINE + 0.6} />
        <Path d="M8 60 Q35 67 62 60" fill="none" stroke={INK} strokeWidth={LINE + 0.6} />
        <Ellipse cx={35} cy={14} rx={27} ry={8} fill={SEWER.rustLight} stroke={INK} strokeWidth={LINE} />
        <Ellipse cx={35} cy={14} rx={22} ry={5.5} fill={SEWER.rust} stroke={INK} strokeWidth={1.4} />
        <Circle cx={45} cy={13} r={2.4} fill={SEWER.rustDark} stroke={INK} strokeWidth={1.2} />
        <Circle cx={25} cy={15} r={1.6} fill={SEWER.rustDark} stroke={INK} strokeWidth={1} />
      </G>
    </Svg>
  );
}

/** Go round it: a section of mossy concrete pipe lying in the water, open end toward you. 90 × 80. */
export function ConcretePipeArt({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 90 80">
      <Foam cx={45} cy={75} rx={48} />
      <Path d="M4 76 L4 42 A41 38 0 0 1 86 42 L86 76 Z" fill={SEWER.concrete} stroke={INK} strokeWidth={LINE} strokeLinejoin="round" />
      <Path d="M18 76 L18 46 A27 25 0 0 1 72 46 L72 76 Z" fill={SEWER.hole} stroke={INK} strokeWidth={LINE} />
      <Path d="M10 30 Q18 12 40 6 Q44 12 36 14 Q24 18 20 34 Q16 40 12 38 Z" fill={SEWER.slime} stroke={INK} strokeWidth={1.4} />
      <Path d="M60 8 Q74 14 80 26 Q76 30 72 24 L70 34 Q66 34 66 26 Q62 18 56 14 Z" fill={SEWER.slime} stroke={INK} strokeWidth={1.4} />
      <Line x1={8} y1={60} x2={14} y2={58} stroke={SEWER.concreteDark} strokeWidth={1.6} />
      <Line x1={76} y1={52} x2={82} y2={55} stroke={SEWER.concreteDark} strokeWidth={1.6} />
    </Svg>
  );
}

/** Slide under it: a rusty pipe across the whole tunnel, flanged at each wall and dripping. 460 × 32. */
export function BigPipeArt({ width, height }: { width: number; height: number }) {
  const drips = [70, 150, 245, 300, 390];
  return (
    <Svg width={width} height={height} viewBox="0 0 460 32">
      <Rect x={10} y={5} width={440} height={20} rx={9} fill={SEWER.rust} stroke={INK} strokeWidth={LINE} />
      <Line x1={22} y1={11} x2={438} y2={11} stroke={SEWER.rustLight} strokeWidth={3} strokeLinecap="round" />
      {drips.map((x, i) => (
        <Path key={x} d={`M${x - 7} 24 Q${x} ${30 + (i % 2) * 2} ${x + 7} 24 L${x + 2} 24 L${x + 1} ${28 + (i % 3) * 2} A2 2 0 0 1 ${x - 3} ${28 + (i % 3) * 2} Z`} fill={SEWER.rustLight} stroke={INK} strokeWidth={1.4} />
      ))}
      {[16, 150, 310, 444].map((x) => (
        <Rect key={x} x={x - 6} y={1} width={12} height={28} rx={3} fill={SEWER.rustDark} stroke={INK} strokeWidth={LINE} />
      ))}
    </Svg>
  );
}

/** Slide under it: a riveted tank hung across the tunnel on two rusty chains. 360 × 262 (the chains 220 of it). */
export function TankArt({ width, height }: { width: number; height: number }) {
  const links = Array.from({ length: 18 }, (_, i) => i * 12.5);
  return (
    <Svg width={width} height={height} viewBox="0 0 360 262">
      {[80, 280].map((x) => (
        <G key={x}>
          {links.map((y, i) => (
            <Rect key={y} x={i % 2 ? x - 2 : x - 5} y={y} width={i % 2 ? 4 : 10} height={15} rx={i % 2 ? 2 : 5} fill="none" stroke={INK} strokeWidth={i % 2 ? 4 : 3.6} />
          ))}
          {links.map((y, i) => (
            <Rect key={`c${y}`} x={i % 2 ? x - 2 : x - 5} y={y} width={i % 2 ? 4 : 10} height={15} rx={i % 2 ? 2 : 5} fill="none" stroke={SEWER.rustDark} strokeWidth={i % 2 ? 1.6 : 1.4} />
          ))}
        </G>
      ))}
      <Rect x={6} y={222} width={348} height={38} rx={19} fill={SEWER.metal} stroke={INK} strokeWidth={LINE} />
      <Line x1={24} y1={230} x2={336} y2={230} stroke={SEWER.steel} strokeWidth={3} strokeLinecap="round" />
      {[60, 180, 300].map((x) => <Line key={x} x1={x} y1={223} x2={x} y2={259} stroke={INK} strokeWidth={1.6} />)}
      {[48, 72, 168, 192, 288, 312].map((x) => <Circle key={x} cx={x} cy={252} r={1.8} fill={INK} />)}
      <Path d="M96 236 Q110 230 120 240 Q112 250 98 246 Z" fill={SEWER.rust} />
      <Path d="M220 244 Q236 238 246 248 Q232 256 222 252 Z" fill={SEWER.rust} />
      <Rect x={250} y={232} width={34} height={18} rx={2} fill={SEWER.concreteDark} stroke={INK} strokeWidth={1.6} />
      {[237, 242, 247].map((y) => <Line key={y} x1={254} y1={y - 1} x2={280} y2={y - 1} stroke={INK} strokeWidth={1.2} />)}
    </Svg>
  );
}

/** A dome lamp hung from the vault: a dark shade, and under it the bulb behind its cage, glowing. 60 × 46. */
export function LampArt({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 60 46" style={{ overflow: 'visible' }}>
      <Defs>
        <RadialGradient id="sewerBulbGlow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={SEWER.bulb} stopOpacity={0.7} />
          <Stop offset="1" stopColor={SEWER.bulb} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={30} cy={32} rx={34} ry={20} fill="url(#sewerBulbGlow)" />
      <Path d="M17 30 Q17 44 30 44 Q43 44 43 30 Z" fill={SEWER.bulb} stroke={INK} strokeWidth={LINE} strokeLinejoin="round" />
      <Path d="M23 30 Q23 42 30 43.5 M37 30 Q37 42 30 43.5 M18.5 37 L41.5 37" fill="none" stroke={INK} strokeWidth={1.4} />
      <Path d="M4 30 Q8 10 30 8 Q52 10 56 30 Z" fill={SEWER.shade} stroke={INK} strokeWidth={LINE} strokeLinejoin="round" />
      <Path d="M14 22 Q20 14 30 13" fill="none" stroke={SEWER.metal} strokeWidth={2} strokeLinecap="round" />
      <Rect x={25} y={2} width={10} height={7} rx={2} fill={SEWER.shade} stroke={INK} strokeWidth={LINE} />
    </Svg>
  );
}

/** A lamp's cone of light down to the water, strongest at the lamp. Stretches to whatever box it's given. */
export function BeamArt({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 100 100" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="sewerBeam" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={SEWER.beam} stopOpacity={1} />
          <Stop offset="1" stopColor={SEWER.beamClear} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d="M38 0 L62 0 L100 100 L0 100 Z" fill="url(#sewerBeam)" />
    </Svg>
  );
}

/** Litter floating by: a plank, a bottle, a sheet of paper. Each 50 × 16, the thing sitting on the water line. */
export function DebrisArt({ kind, width, height }: { kind: number; width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 50 16">
      {kind === 0 && (
        <G>
          <Path d="M3 9 L44 4 L47 10 L6 15 Z" fill={SEWER.wood} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
          <Line x1={12} y1={10} x2={36} y2={7} stroke={SEWER.woodDark} strokeWidth={1.2} />
        </G>
      )}
      {kind === 1 && (
        <G>
          <Ellipse cx={25} cy={13} rx={16} ry={3} fill={SEWER.foam} opacity={0.7} />
          <Path d="M14 12 L30 4 L33 6 L38 3 L40 6 L35 9 L36 11 L20 15 Z" fill={SEWER.bottle} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
        </G>
      )}
      {kind === 2 && <Path d="M8 10 L30 6 L44 9 L22 14 Z" fill={SEWER.paper} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />}
    </Svg>
  );
}

/** In the left wall: a big round pipe mouth with a riveted rim, slime over its lip, pouring a fall of water that
 *  arcs out and down into the channel. 120 × 160; mirror it for the right wall. */
export function OutflowArt({ width, height }: { width: number; height: number }) {
  const rivets = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2);
  return (
    <Svg width={width} height={height} viewBox="0 0 120 160">
      <Ellipse cx={42} cy={56} rx={36} ry={52} fill={SEWER.concrete} stroke={INK} strokeWidth={LINE} />
      <Ellipse cx={46} cy={58} rx={23} ry={38} fill={SEWER.hole} stroke={INK} strokeWidth={LINE} />
      <Path d="M30 44 Q34 24 46 22" fill="none" stroke={SEWER.stone} strokeWidth={3} strokeLinecap="round" />
      {rivets.map((t) => <Circle key={t} cx={42 + Math.cos(t) * 30} cy={56 + Math.sin(t) * 45} r={1.8} fill={INK} />)}
      <Path d="M36 80 Q60 80 82 104 Q100 126 104 150 L80 150 Q76 128 64 112 Q52 98 34 96 Z" fill={SEWER.waterLight} stroke={INK} strokeWidth={LINE} strokeLinejoin="round" />
      <Path d="M44 86 Q68 92 84 118 L90 146 M52 94 Q66 104 74 126" fill="none" stroke={SEWER.foam} strokeWidth={2.4} strokeLinecap="round" />
      <Path d="M70 150 Q76 140 82 148 Q88 136 94 146 Q100 136 106 146 Q114 142 116 152 Q92 158 70 154 Z" fill={SEWER.foam} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
      <Path d="M12 30 Q18 8 40 4 Q50 4 56 10 Q50 14 46 12 L44 26 Q40 28 39 18 Q30 18 24 28 L22 40 Q17 42 16 34 Z" fill={SEWER.slime} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
    </Svg>
  );
}

/** On the wall: a grey pipe coming down, rusty flanges at its joints, and a valve wheel on a branch off it. 70 × 150. */
export function ValveArt({ width, height }: { width: number; height: number }) {
  const spokes = [0, 45, 90, 135].map((a) => (a * Math.PI) / 180);
  return (
    <Svg width={width} height={height} viewBox="0 0 70 150">
      <Rect x={14} y={0} width={18} height={150} fill={SEWER.metal} stroke={INK} strokeWidth={LINE} />
      <Line x1={19} y1={2} x2={19} y2={148} stroke={SEWER.steel} strokeWidth={2.4} />
      {[22, 118].map((y) => <Rect key={y} x={9} y={y} width={28} height={10} rx={2} fill={SEWER.rustDark} stroke={INK} strokeWidth={LINE} />)}
      <Rect x={30} y={60} width={16} height={14} fill={SEWER.metal} stroke={INK} strokeWidth={LINE} />
      <Rect x={44} y={56} width={6} height={22} rx={1.5} fill={SEWER.rustDark} stroke={INK} strokeWidth={1.6} />
      <Circle cx={56} cy={67} r={13} fill="none" stroke={INK} strokeWidth={7} />
      <Circle cx={56} cy={67} r={13} fill="none" stroke={SEWER.valve} strokeWidth={3.6} />
      {spokes.map((a) => (
        <Line key={a} x1={56 - 13 * Math.cos(a)} y1={67 - 13 * Math.sin(a)} x2={56 + 13 * Math.cos(a)} y2={67 + 13 * Math.sin(a)} stroke={INK} strokeWidth={2.4} />
      ))}
      <Circle cx={56} cy={67} r={4} fill={SEWER.valve} stroke={INK} strokeWidth={1.6} />
    </Svg>
  );
}

/** A lump of slime on the stone, run down in drips of different lengths. 60 × 90. */
export function SlimeArt({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 60 90">
      <Path d="M0 12 Q6 2 16 6 Q24 0 34 5 Q44 0 52 6 Q60 6 60 14 L60 26 Q57 40 54 30 Q52 62 46 54 Q42 40 38 48 Q36 86 29 72 Q26 52 22 40 Q18 58 13 48 Q9 34 6 44 Q2 40 0 28 Z" fill={SEWER.slime} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
      <Path d="M8 16 Q20 22 34 18 Q46 14 54 20" fill="none" stroke={SEWER.slimeDark} strokeWidth={2.4} strokeLinecap="round" />
    </Svg>
  );
}
