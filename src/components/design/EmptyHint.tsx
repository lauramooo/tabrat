import { StyleSheet } from 'react-native';

import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { Text } from './Text';

// Stand-in for a trip/home dashboard section before there's anything in it — the section's
// heading still shows (rendered by the caller, in that screen's own label style) with this hint
// under it, so an empty dashboard previews what will appear once expenses are added.
export function EmptyHint({ text }: { text: string }) {
  return <Text style={s.text}>{text}</Text>;
}

const s = StyleSheet.create({
  text: { ...Type.note, color: C.textDim },
});
