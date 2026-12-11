import { StyleProp, ViewStyle } from 'react-native';

import { XMarkIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C, CHIP_PALETTE } from '@/constants/colors';
import { Text } from '@/components/design/Text';

// Shared person/friend chip: selected = light fill, unselected = no fill — always black stroke + black text.
export function PersonChip({
  name, index, selected = true, removable = false, muted = false, guest = false, size = 'md', onPress, style,
}: {
  name: string;
  /** Says "(guest)" after the name: someone who isn't on Tab Rat. */
  guest?: boolean;
  index: number;
  selected?: boolean;
  removable?: boolean;
  /** The text boxes' fill in place of the colored one (the currency chips). */
  muted?: boolean;
  size?: 'sm' | 'md';
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = CHIP_PALETTE[index % CHIP_PALETTE.length];
  const sizeStyle = size === 'sm'
    ? { paddingHorizontal: 10, paddingVertical: 3 }
    : { paddingHorizontal: 13, paddingVertical: 7 };
  const fontSize = size === 'sm' ? 11 : 13;

  return (
    <PressBtn
      onPress={onPress}
      activeOpacity={0.7}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, borderWidth: 1.5, borderColor: C.text, backgroundColor: muted ? C.card : selected ? bg : 'transparent' },
        sizeStyle,
        style,
      ]}
    >
      <Text style={{ color: C.text, fontFamily: 'Poppins_600SemiBold', fontSize }}>{name}</Text>
      {guest && <Text style={{ color: C.textSub, fontFamily: 'Poppins_500Medium', fontSize: fontSize - 2 }}>(guest)</Text>}
      {removable && <XMarkIcon color={C.text} size={10} />}
    </PressBtn>
  );
}
