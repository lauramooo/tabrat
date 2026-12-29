import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { ChipSize, type ChipSizeName } from '@/constants/spacing';
import { selectionHaptic } from '@/utils/haptics';
import { CopyFace } from './CopiedTag';
import { Text } from './Text';

/**
 * A rat-chip-sized action outlined with dashes (Add voucher, Treat someone, Copy a handle). `black` is
 * the one to do first: filled, with white text. `tint` is a faded colour instead (Home's + Create: a soft fill, dashes in the
 * palette colour, text in its dark ink).
 */
export type ChipTint = { bg: string; border: string; text: string };
export function DottedChip({ label, icon, onPress, black, tint, size = 'md', accessibilityLabel, copied }: {
  label: string; /** Drawn from `pressed` for a circle control (the plus), which fills yellow when held and keeps its stroke: the chip then doesn't dim. */ icon?: ReactNode | ((pressed: boolean) => ReactNode); onPress: () => void; black?: boolean; tint?: ChipTint; size?: ChipSizeName; accessibilityLabel?: string;
  /** A copy chip (`useCopy`): given, the chip says just Copied! for a moment after a tap, keeping its size (`CopyFace`). */
  copied?: boolean;
}) {
  const { fontSize, ...sizeStyle } = ChipSize[size];
  const textStyle = [s.text, { fontSize }, black && { color: C.white }, tint && { color: tint.text }];
  const face = (pressed: boolean) => (
    <>
      {typeof icon === 'function' ? icon(pressed) : icon}
      <Text style={textStyle} numberOfLines={1}>{label}</Text>
    </>
  );
  return (
    <PressBtn style={[s.chip, sizeStyle, black && s.black, tint && { backgroundColor: tint.bg, borderColor: tint.border }]} activeOpacity={typeof icon === 'function' ? 1 : 0.7} accessibilityLabel={accessibilityLabel ?? label} onPress={() => { selectionHaptic(); onPress(); }}>
      {({ pressed }: { pressed: boolean }) => (
        <>
          {copied == null ? face(pressed) : (
            <CopyFace copied={copied} style={s.row} textStyle={textStyle} border={BORDER}>{face(pressed)}</CopyFace>
          )}
        </>
      )}
    </PressBtn>
  );
}

// The dashed stroke's width.
const BORDER = 1.5;

const s = StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderRadius: 999, borderWidth: BORDER, borderColor: C.textDim, borderStyle: 'dashed', maxWidth: '100%',
  },
  row: { gap: 5 },
  black: { backgroundColor: C.text, borderColor: C.text, borderStyle: 'solid' },
  text: { color: C.text, fontFamily: 'Poppins_600SemiBold', flexShrink: 1 },
});
