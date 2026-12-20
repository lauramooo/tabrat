import { StyleSheet, View } from 'react-native';
import { PEEKING_RAT_HEAD, PeekingRatHeadArt } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Text } from './Text';

/**
 * The rubber stamp on a receipt's balance card: a ring with a dotted one inside it, the peeking
 * rat's head and neck over block capitals, all in one ink, turned a little as if pressed by hand.
 * `owe` is red OWES, `settled` is blue SETTLED, `treated` is purple TREATED, `nothing` is grey NOTHING (owes nothing); unset it's green IS OWED.
 */
// Each word about 0.72 of the stamp wide (measured in Poppins Black), out to the dotted ring.
const FONT = { owe: 0.2, owed: 0.162, settled: 0.154, treated: 0.149, nothing: 0.149 } as const;

export type StampSide = 'owe' | 'owed' | 'settled' | 'treated' | 'nothing';

export function Stamp({ side, size = 100 }: { side: StampSide; size?: number }) {
  const ink = side === 'owe' ? C.stampOwe : side === 'settled' ? C.homeFg : side === 'treated' ? C.purpleFg : side === 'nothing' ? C.textSub : C.billFg;
  const word = side === 'owe' ? 'OWES' : side === 'settled' ? 'SETTLED' : side === 'treated' ? 'TREATED' : side === 'nothing' ? 'NOTHING' : 'IS OWED';
  const ring = size * 0.045;
  const inner = size * 0.035 + ring;
  const ratW = size * 0.66;
  const ratH = ratW * PEEKING_RAT_HEAD.h / PEEKING_RAT_HEAD.w;
  return (
    <View pointerEvents="none" style={[s.stamp, { width: size, height: size, borderRadius: size / 2, borderWidth: ring, borderColor: ink }]}>
      <View style={[s.dotted, { top: inner - ring, left: inner - ring, right: inner - ring, bottom: inner - ring, borderRadius: size, borderColor: ink }]} />
      <View style={[s.rat, { top: size * 0.14, left: (size - ring * 2 - ratW) / 2 + size * 0.03 }]}>
        <PeekingRatHeadArt width={ratW} color={ink} fillColor={C.white} />
      </View>
      <Text style={[s.word, { color: ink, top: size * 0.14 + ratH * 0.78, fontSize: size * FONT[side], lineHeight: size * 0.28 }]}
        numberOfLines={1} ellipsizeMode="clip" allowFontScaling={false}>{word}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  stamp: { backgroundColor: C.white, transform: [{ rotate: '-10deg' }], overflow: 'hidden' },
  dotted: { position: 'absolute', borderWidth: 1.5, borderStyle: 'dashed' },
  rat: { position: 'absolute' },
  word: { position: 'absolute', left: '4%', right: '4%', textAlign: 'center', fontFamily: 'Poppins_900Black', letterSpacing: 1, transform: [{ rotate: '-8deg' }] },
});
