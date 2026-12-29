import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { CopyFace, useCopy } from './CopiedTag';
import { Text } from './Text';

/**
 * A rat's @username in a pill of see-through white, so it takes the tint of the card it's on. Tap it to copy the
 * @username: the chip turns black and says just Copied! for a moment, keeping its size (`CopyFace`).
 */
export function UsernameChip({ handle, style }: { handle: string; style?: StyleProp<ViewStyle> }) {
  const { copied, copy } = useCopy();
  return (
    <PressBtn noShadow activeOpacity={0.7} hitSlop={6} accessibilityLabel={`Copy @${handle}`} onPress={() => { void copy(`@${handle}`); }} style={[s.chip, style]}>
      <CopyFace copied={copied} textStyle={s.text}>
        <Text style={s.text} numberOfLines={1}>@{handle}</Text>
      </CopyFace>
    </PressBtn>
  );
}

const s = StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', maxWidth: '100%',
    backgroundColor: C.wash, borderRadius: Radius.pill, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs,
  },
  text: { ...Type.pillLabel, color: C.text, flexShrink: 1 },
});
