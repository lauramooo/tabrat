import { StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import { CheckCircleIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { DropdownRow } from './DropdownRow';
import { lightHaptic } from '@/utils/haptics';

/**
 * One choice in a list inside a pop-up: its own card, the chosen one with the black stroke. A radio
 * when only one can be chosen, a tick (`multiple`) when any number can — who a coupon is for.
 */
export function OptionRow({ selected, multiple, onPress, children }: {
  selected: boolean; multiple?: boolean; onPress: () => void; children: ReactNode;
}) {
  // Single choice: the dropdown's own look (no card, pale yellow when chosen, the tick at the right edge).
  if (!multiple) {
    return <DropdownRow selected={selected} onPress={() => { lightHaptic(); onPress(); }}>{children}</DropdownRow>;
  }
  return (
    <PressBtn style={[s.option, selected && s.optionOn]} activeOpacity={0.7} noShadow onPress={() => { lightHaptic(); onPress(); }}>
      {multiple
        ? <CheckCircleIcon size={22} color={C.text} filled={selected} fillColor={C.yellow} />
        : <View style={s.radio}>{selected && <View style={s.radioDot} />}</View>}
      {children}
    </PressBtn>
  );
}

const s = StyleSheet.create({
  option: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md,
    backgroundColor: C.card, borderRadius: Radius.sm, borderWidth: 2, borderColor: 'transparent',
  },
  optionOn: { borderColor: C.text },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.text, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.yellow },
});
