import { useRef, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { CheckCircleIcon, ChevronDownCircleIcon, ChevronUpCircleIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Radius } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { currencyLabel } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';
import { Dropdown, type DropdownPosition } from './Dropdown';
import { DropdownRow } from './DropdownRow';
import { Text } from './Text';

/** Which of a multi-currency trip's currencies its pages are shown in. */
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
      <PressBtn style={s.button} onPress={open} activeOpacity={0.8}>
        <Text style={s.buttonText}>{currencyLabel(value)}</Text>
        {position ? <ChevronUpCircleIcon color={C.text} size={15} /> : <ChevronDownCircleIcon color={C.text} size={15} />}
      </PressBtn>
      <Dropdown visible={!!position} position={position} onClose={() => setPosition(null)} style={s.list}>
        {options.map((code, i) => (
          <DropdownRow key={code} divider={i > 0}
            onPress={() => { selectionHaptic(); onChange(code); setPosition(null); }}
            trailing={value === code ? <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} /> : undefined}>
            <Text style={s.rowText}>{currencyLabel(code)}</Text>
          </DropdownRow>
        ))}
      </Dropdown>
    </View>
  );
}

const s = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 12, borderRadius: Radius.pill, backgroundColor: C.card },
  buttonText: { ...Type.pillLabel, color: C.text },
  list: { minWidth: 150 },
  rowText: { ...Type.labelMedium, color: C.text },
});
