import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { C } from '@/constants/colors';

// The small overlapping avatars under a trip or home's name — shared by the Dashboard and
// Expenses tabs of both, so the header reads identically whichever tab is showing — and, left-aligned
// at a larger size, on the trip cards in the Feed and Trips lists.
export function AvatarStrip({ names, size = 18, align = 'center', ringColor = C.bg }: {
  names: string[]; size?: number; align?: 'center' | 'left';
  /** The surface the strip sits on, so each avatar's separating ring blends into it (C.card on a Card). */
  ringColor?: string;
}) {
  if (names.length === 0) return null;
  return (
    <View style={[s.strip, align === 'left' && s.stripLeft]}>
      {names.slice(0, 8).map((name, i) => (
        <Avatar
          key={name}
          name={name}
          index={i}
          size={size}
          fontSize={Math.round(size * 0.44)}
          style={[s.avatar, { width: size, height: size, borderRadius: size / 2, borderColor: ringColor, marginLeft: i === 0 ? 0 : -Math.round(size * 0.28), zIndex: 10 - i }]}
        />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  strip: { flexDirection: 'row', justifyContent: 'center', paddingBottom: 4 },
  stripLeft: { justifyContent: 'flex-start', paddingBottom: 0, marginTop: 4 },
  avatar: { justifyContent: 'center', alignItems: 'center', borderWidth: 1.5 },
});
