import MaskedView from '@react-native-masked-view/masked-view';
import Svg, { Path } from 'react-native-svg';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { Text } from '@/components/design/Text';

// The small overlapping avatars under a trip or home's name — shared by the Dashboard and
// Expenses tabs of both, so the header reads identically whichever tab is showing — and, left-aligned
// at a larger size, on the trip cards on Home and in the Tabs list.
export function AvatarStrip({ names, size = 18, align = 'center', ringColor = C.bg, max = 8, colorOrder, avoid, style }: {
  names: string[]; size?: number; align?: 'center' | 'left' | 'right';
  /** Most circles to draw; past it, the last one becomes a "+N" for everyone not shown. */
  max?: number;
  /** The surface the strip sits on, so each avatar's separating ring blends into it (C.card on a Card). 'transparent' cuts the ring out of the avatar behind instead, for strips over a photo. */
  ringColor?: string;
  /** The group's people in order, when `names` is only some of them, so each keeps their own bubble color. */
  colorOrder?: string[];
  /** The card's colour, skipped in the palette so no bubble matches it (see Avatar). */
  avoid?: string;
  style?: StyleProp<ViewStyle>;
}) {
  if (names.length === 0) return null;
  const shown = names.length > max ? names.slice(0, max - 1) : names;
  const hidden = names.length - shown.length;
  const cutout = ringColor === 'transparent';
  const step = Math.round(size * 0.28);
  const margin = (i: number) => ({ marginLeft: i === 0 ? 0 : -step, zIndex: 10 - i });
  const circle = { width: size, height: size, borderRadius: size / 2 };
  // Cutout mode: each avatar but the first has a ring-wide circle cut out where the one before it (drawn on top)
  // overlaps it, so the background shows through the gap rather than the avatar behind.
  const cutRadius = size / 2 + RING;
  const cx = step - size / 2, cy = size / 2;
  const mask = (
    <Svg width={size} height={size}>
      <Path
        fillRule="evenodd"
        fill="black"
        d={`M0 0H${size}V${size}H0Z M${cx - cutRadius} ${cy}a${cutRadius} ${cutRadius} 0 1 0 ${cutRadius * 2} 0a${cutRadius} ${cutRadius} 0 1 0 ${-cutRadius * 2} 0Z`}
      />
    </Svg>
  );
  const cutGradient = `radial-gradient(circle at ${cx}px ${cy}px, transparent ${cutRadius - 0.5}px, #000 ${cutRadius}px)`;
  const webMask = { maskImage: cutGradient, WebkitMaskImage: cutGradient } as StyleProp<ViewStyle>;
  const place = (i: number, node: React.ReactNode) => cutout
    ? (i === 0
      ? <View key={i} style={[circle, margin(i)]}>{node}</View>
      : Platform.OS === 'web'
        // MaskedView's web build drops its children, so the cut-out is a CSS mask there.
        ? <View key={i} style={[circle, margin(i), webMask]}>{node}</View>
        : <MaskedView key={i} style={[circle, margin(i)]} maskElement={mask}>{node}</MaskedView>)
    : node;
  const ring = cutout ? { borderWidth: 0 } : { borderColor: ringColor };
  return (
    <View style={[s.strip, align === 'left' && s.stripLeft, align === 'right' && s.stripRight, style]}>
      {shown.map((name, i) => place(i, (
        <Avatar
          key={name}
          name={name}
          index={colorOrder ? Math.max(colorOrder.indexOf(name), 0) : i}
          size={size}
          avoid={avoid}
          fontSize={Math.round(size * 0.44)}
          style={[s.avatar, circle, ring, cutout ? undefined : margin(i)]}
        />
      )))}
      {hidden > 0 && place(shown.length, (
        <View key="more" style={[s.avatar, s.more, circle, ring, cutout ? undefined : margin(shown.length)]}>
          <Text style={[s.moreText, { fontSize: Math.round(size * 0.4) }]} numberOfLines={1}>+{hidden}</Text>
        </View>
      ))}
    </View>
  );
}

// Width of the ring (the border, or the gap cut out of the avatar behind it).
const RING = 1.5;

const s = StyleSheet.create({
  strip: { flexDirection: 'row', justifyContent: 'center', paddingBottom: 4 },
  stripLeft: { justifyContent: 'flex-start', paddingBottom: 0, marginTop: 4 },
  stripRight: { justifyContent: 'flex-end', paddingBottom: 0, marginTop: 4 },
  avatar: { justifyContent: 'center', alignItems: 'center', borderWidth: 1.5 },
  more: { backgroundColor: C.border },
  moreText: { fontFamily: Type.caption.fontFamily, color: C.textSub },
});
