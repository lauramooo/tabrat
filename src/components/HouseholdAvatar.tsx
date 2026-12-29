import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { C } from '@/constants/colors';

// Each of the two bubbles, against the room one bubble takes.
const PART = 0.66;

/**
 * One side of a debt or a balance: a rat's `Avatar`, or for a household (rats who settle up as one) its first two
 * overlapping, in the room one bubble takes, so nothing round it moves. `indexOf` is each one's colour.
 */
export function HouseholdAvatar({ names, indexOf, size, avoid, twoLetter }: {
  names: string[]; indexOf: (name: string) => number; size: number;
  /** The colour it sits on, as `Avatar` has it: also the edge between the two. */
  avoid?: string; twoLetter?: boolean;
}) {
  const index = (name: string) => Math.max(indexOf(name), 0);
  if (names.length < 2) return <Avatar name={names[0] ?? ''} index={index(names[0] ?? '')} size={size} avoid={avoid} twoLetter={twoLetter} />;
  const part = Math.round(size * PART);
  return (
    <View style={{ width: size, height: size }}>
      <Avatar name={names[0]} index={index(names[0])} size={part} avoid={avoid} />
      <View style={[s.second, { borderRadius: part / 2 + EDGE, borderColor: avoid ?? C.bg }]}>
        <Avatar name={names[1]} index={index(names[1])} size={part} avoid={avoid} />
      </View>
    </View>
  );
}

const EDGE = 2;

const s = StyleSheet.create({
  second: { position: 'absolute', right: -EDGE, bottom: -EDGE, borderWidth: EDGE },
});
