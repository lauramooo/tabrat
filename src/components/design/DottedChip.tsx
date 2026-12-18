import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { SMALL_HEIGHT } from '@/constants/spacing';
import { selectionHaptic } from '@/utils/haptics';
import { Text } from './Text';

/**
 * A rat-chip-sized action outlined with dashes (Add voucher, Treat someone, Copy a handle). `black` is
 * the one to do first: filled, with white text.
 */
export function DottedChip({ label, icon, onPress, black, accessibilityLabel }: {
  label: string; /** Drawn from `pressed` for a circle control (the plus), which fills yellow when held and keeps its stroke: the chip then doesn't dim. */ icon?: ReactNode | ((pressed: boolean) => ReactNode); onPress: () => void; black?: boolean; accessibilityLabel?: string;
}) {
  return (
    <PressBtn style={[s.chip, black && s.black]} activeOpacity={typeof icon === 'function' ? 1 : 0.7} accessibilityLabel={accessibilityLabel ?? label} onPress={() => { selectionHaptic(); onPress(); }}>
      {({ pressed }: { pressed: boolean }) => (
        <>
          {typeof icon === 'function' ? icon(pressed) : icon}
          <Text style={[s.text, black && { color: C.white }]} numberOfLines={1}>{label}</Text>
        </>
      )}
    </PressBtn>
  );
}

const s = StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13, height: SMALL_HEIGHT,
    borderRadius: 999, borderWidth: 1.5, borderColor: C.textDim, borderStyle: 'dashed', maxWidth: '100%',
  },
  black: { backgroundColor: C.text, borderColor: C.text, borderStyle: 'solid' },
  text: { color: C.text, fontFamily: 'Poppins_600SemiBold', fontSize: 13, flexShrink: 1 },
});
