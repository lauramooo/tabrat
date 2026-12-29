import { PlusButton } from './CircleButtons';
import { forwardRef } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { InputMetrics } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { Text } from './Text';

/**
 * An empty dashed outline the width of the list, the height of a text field, offering room for one
 * more row: the bill's "Add a charge or discount", onboarding's "Add another". Unfilled, since
 * there's nothing in it to read until it's been tapped.
 */
export const AddRowButton = forwardRef<View, {
  label: string; onPress: () => void; style?: StyleProp<ViewStyle>; bold?: boolean; card?: boolean;
  /** A solid stroke in place of the dashes (Settings' Add payment app). */
  solid?: boolean;
}>(
  function AddRowButton({ label, onPress, style, bold, card, solid }, ref) {
    return (
      <View ref={ref} collapsable={false} style={style}>
        <PressBtn style={[s.btn, (bold || card) && s.btnBold, card && s.btnCard, solid && s.btnSolid]} onPress={onPress} activeOpacity={1} noShadow>
          {({ pressed }: { pressed: boolean }) => (
            <>
              <PlusButton color={C.textSub} pressed={pressed} />
              <Text style={[s.text, (bold || card) && s.textBold]}>{label}</Text>
            </>
          )}
        </PressBtn>
      </View>
    );
  },
);

// activeOpacity 1: the press fills the plus yellow and nothing else — dimming the row would lighten its stroke.
const s = StyleSheet.create({
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 8, paddingHorizontal: 16,
    borderWidth: 1.5, borderColor: C.border, borderStyle: 'dashed',
    borderRadius: InputMetrics.radius, height: InputMetrics.height,
  },
  // The one that's the way to keep adding to a list: set like a chosen dropdown row — the pale yellow
  // fill, the name on the left, the yellow-filled icon at the right — rather than a dashed outline.
  btnBold: { borderStyle: 'dashed', borderWidth: 2, borderColor: C.yellow, backgroundColor: C.yellowSoft, },
  // The line cards' own fill in place of the yellow: the second add button, under the charges.
  btnCard: { borderColor: C.border, backgroundColor: C.card },
  btnSolid: { borderStyle: 'solid' },
  // The same text as a line item's name.
  textBold: { ...Type.cardDesc, color: C.textSub },
  text: { ...Type.button, color: C.textSub },
});
