import { XMark } from '@/components/design/CircleButtons';
import { useNickname } from '@/utils/nicknames';
import { StyleProp, ViewStyle } from 'react-native';

import { PressBtn } from '@/components/PressBtn';
import { C, CHIP_PALETTE } from '@/constants/colors';
import { ChipSize, type ChipSizeName } from '@/constants/spacing';
import { Text } from '@/components/design/Text';

// Shared person/friend chip: selected = light fill, unselected = no fill — always black stroke + black text.
export function PersonChip({
  name, index, selected = true, removable = false, muted = false, black = false, yellow = false, fill, guest = false, size = 'md', icon, onPress, style,
}: {
  name: string;
  /** Says "(guest)" after the name: someone who isn't on Tab Rat. */
  guest?: boolean;
  index: number;
  selected?: boolean;
  removable?: boolean;
  /** The text boxes' fill in place of the colored one (the currency chips). */
  muted?: boolean;
  /** Selected in the app's yellow (the "All" chip), text staying black. */
  yellow?: boolean;
  /** Selected in black with white text, for a plain choice that isn't a person (how to split a voucher). */
  black?: boolean;
  /** Selected in this colour instead of the palette's (no category: the uncategorized grey). */
  fill?: string;
  size?: ChipSizeName;
  /** Before the name (a payment app's logo). */
  icon?: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const nick = useNickname();
  const bg = CHIP_PALETTE[index % CHIP_PALETTE.length];
  const { fontSize, ...sizeStyle } = ChipSize[size];

  return (
    <PressBtn
      onPress={onPress}
      activeOpacity={0.7}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, borderWidth: 1.5, borderColor: C.text, backgroundColor: muted ? C.card : selected ? (black ? C.text : yellow ? C.yellow : fill ?? bg) : 'transparent' },
        sizeStyle,
        style,
      ]}
    >
      {icon}
      <Text style={{ color: black && selected ? C.white : C.text, fontFamily: 'Poppins_600SemiBold', fontSize }}>{nick(name)}</Text>
      {guest && <Text style={{ color: C.textSub, fontFamily: 'Poppins_500Medium', fontSize: fontSize - 2 }}>(guest)</Text>}
      {removable && <XMark color={C.text} />}
    </PressBtn>
  );
}
