import { useRef, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { Chevron } from './Chevron';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { currencyLabel } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';
import { Dropdown, type DropdownPosition } from './Dropdown';
import { DropdownRow, DropdownCheck } from './DropdownRow';
import { Text } from './Text';

/**
 * Which of a multi-currency trip's currencies its pages are shown in: not a chip but the code itself,
 * muted, beside the total (whose symbol it already has), with a small chevron.
 */
export function CurrencyDropdown({ options, value, onChange }: {
  options: string[]; value: string; onChange: (code: string) => void;
}) {
  const anchor = useRef<View>(null);
  const [position, setPosition] = useState<DropdownPosition | null>(null);
  const open = () => {
    selectionHaptic();
    anchor.current?.measureInWindow((x, y, w, h) => {
      setPosition({ top: y + h + 4, right: Dimensions.get('window').width - x - w });
    });
  };
  return (
    <View ref={anchor} collapsable={false}>
      <PressBtn style={s.button} onPress={open} activeOpacity={0.8} noShadow hitSlop={8}>
        {({ pressed }: { pressed: boolean }) => (
          <>
            <Text style={s.buttonText}>{value}</Text>
            <Chevron open={!!position} pressed={pressed} size="small" color={C.textSub} />
          </>
        )}
      </PressBtn>
      <Dropdown visible={!!position} position={position} onClose={() => setPosition(null)} style={s.list}>
        {options.map((code, i) => (
          <DropdownRow key={code} divider={i > 0}
            onPress={() => { selectionHaptic(); onChange(code); setPosition(null); }}
            trailing={value === code ? <DropdownCheck /> : undefined}>
            <Text style={s.rowText}>{currencyLabel(code)}</Text>
          </DropdownRow>
        ))}
      </Dropdown>
    </View>
  );
}

const s = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  buttonText: { ...Type.cardTitle, color: C.textSub },
  list: { minWidth: 150 },
  rowText: { ...Type.labelMedium, color: C.text },
});
