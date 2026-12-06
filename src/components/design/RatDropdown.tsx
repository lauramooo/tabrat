import { useRef, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { CheckCircleIcon, ChevronDownCircleIcon, ChevronUpCircleIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Radius } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { selectionHaptic } from '@/utils/haptics';
import { Dropdown, type DropdownPosition } from './Dropdown';
import { DropdownRow } from './DropdownRow';
import { Text } from './Text';

/**
 * The "All rats" filter on a trip or home's Dashboard, Expenses and Rats tabs: the button shows the
 * picked person's bubble and name, and the list shows everyone's. `value` is '' for all rats.
 * `people` is in the group's order (the device user first), which sets the bubble colors.
 */
export function RatDropdown({ people, myName, value, onChange }: {
  people: string[]; myName: string; value: string; onChange: (value: string) => void;
}) {
  const anchor = useRef<View>(null);
  const [position, setPosition] = useState<DropdownPosition | null>(null);
  const label = (name: string) => (!name ? 'All rats' : name === myName ? `${name} (me)` : name);
  const bubble = (name: string, size: number) => <Avatar name={name} index={Math.max(people.indexOf(name), 0)} size={size} />;

  const open = () => {
    selectionHaptic();
    anchor.current?.measureInWindow((x, y, w, h) => {
      setPosition({ top: y + h + 4, right: Dimensions.get('window').width - x - w });
    });
  };

  return (
    <View ref={anchor} collapsable={false}>
      <PressBtn style={s.button} onPress={open} activeOpacity={0.8}>
        {!!value && bubble(value, 20)}
        <Text style={s.buttonText}>{label(value)}</Text>
        {position ? <ChevronUpCircleIcon color={C.text} size={15} /> : <ChevronDownCircleIcon color={C.text} size={15} />}
      </PressBtn>
      <Dropdown visible={!!position} position={position} onClose={() => setPosition(null)} style={s.list}>
        {['', ...people].map((name, i) => (
          <DropdownRow
            key={name || '__all'}
            icon={name ? bubble(name, 26) : undefined}
            onPress={() => { selectionHaptic(); onChange(name); setPosition(null); }}
            divider={i > 0}
            trailing={value === name ? <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} /> : undefined}
          >
            <Text style={s.rowText}>{label(name)}</Text>
          </DropdownRow>
        ))}
      </Dropdown>
    </View>
  );
}

const s = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.xl, backgroundColor: C.card, borderWidth: 1, borderColor: C.border },
  buttonText: { ...Type.pillLabel, color: C.text },
  list: { minWidth: 190 },
  rowText: { ...Type.labelMedium, color: C.text },
});
