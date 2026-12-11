import { useRef, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';

import { Chevron } from './Chevron';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Radius } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { selectionHaptic } from '@/utils/haptics';
import { Dropdown, type DropdownPosition } from './Dropdown';
import { DropdownRow, DropdownCheck } from './DropdownRow';
import { Text } from './Text';

export type ChipOption<T extends string> = {
  value: T; label: string;
  /** Beside the label in the list, and on the chip (at `chipIcon`'s size) when it's the one picked. */
  icon?: (size: number) => React.ReactNode;
};

/**
 * A chip that opens a list of options under it, its right edge on the chip's: the "All rats" filter
 * (RatDropdown) and an expense's split (equally / exact amounts).
 */
export function ChipDropdown<T extends string>({ options, value, onChange, minWidth = 190 }: {
  options: ChipOption<T>[]; value: T; onChange: (value: T) => void; minWidth?: number;
}) {
  const anchor = useRef<View>(null);
  const [position, setPosition] = useState<DropdownPosition | null>(null);
  const picked = options.find((o) => o.value === value) ?? options[0];

  const open = () => {
    selectionHaptic();
    anchor.current?.measureInWindow((x, y, w, h) => {
      setPosition({ top: y + h + 4, right: Dimensions.get('window').width - x - w });
    });
  };

  return (
    <View ref={anchor} collapsable={false}>
      <PressBtn style={s.button} onPress={open} activeOpacity={0.8}>
        {({ pressed }: { pressed: boolean }) => (
          <>
            {picked.icon?.(20)}
            <Text style={s.buttonText}>{picked.label}</Text>
            <Chevron open={!!position} pressed={pressed} />
          </>
        )}
      </PressBtn>
      <Dropdown visible={!!position} position={position} onClose={() => setPosition(null)} style={{ minWidth }}>
        {options.map((o, i) => (
          <DropdownRow
            key={o.value || '__none'}
            icon={o.icon?.(26)}
            onPress={() => { selectionHaptic(); onChange(o.value); setPosition(null); }}
            divider={i > 0}
            trailing={value === o.value ? <DropdownCheck /> : undefined}
          >
            <Text style={s.rowText}>{o.label}</Text>
          </DropdownRow>
        ))}
      </Dropdown>
    </View>
  );
}

const s = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.xl, backgroundColor: C.card, borderWidth: 1, borderColor: C.border },
  buttonText: { ...Type.pillLabel, color: C.text },
  rowText: { ...Type.labelMedium, color: C.text },
});
