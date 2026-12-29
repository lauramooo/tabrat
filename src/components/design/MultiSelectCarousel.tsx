import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { PersonChip } from '@/components/PersonChip';
import { Spacing } from '@/constants/spacing';
import { DottedChip } from './DottedChip';

/**
 * Several picked from a row of chips that runs off the screen's edges, like the expense form's categories
 * (`CategoryCarousel`) but any number at once: a picked chip is filled in its palette colour at the standard size
 * (`PersonChip`), the rest dashed at the small size (`DottedChip`); a tap picks or unpicks. Each chip can lead
 * with an icon (a payment app's logo).
 */
export function MultiSelectCarousel<T extends string>({ options, selected, onToggle }: {
  options: { id: T; label: string; icon?: ReactNode }[];
  selected: T[];
  onToggle: (id: T) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.bleed} contentContainerStyle={s.row}
      keyboardShouldPersistTaps="handled">
      {options.map(({ id, label, icon }, i) => selected.includes(id)
        ? <PersonChip key={id} name={label} index={i} icon={icon} onPress={() => onToggle(id)} />
        : <DottedChip key={id} size="sm" label={label} icon={icon} onPress={() => onToggle(id)} />)}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  // Out to the screen's edges, the first chip still on the page margin.
  bleed: { marginHorizontal: -Spacing.screen },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.screen },
});
