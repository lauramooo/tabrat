import { StyleProp, TextStyle } from 'react-native';

import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { Text } from './Text';

/** The small grey capitals over a section. Under any heading, the first piece of content starts Spacing.sm (8) below it, app-wide —
 * FieldLabel carries that gap itself; a SectionLabel's caller adds `marginBottom: Spacing.sm` (or sits in a parent whose gap is that). */
/** The small grey capitals over a section — the same on a trip's page and everywhere else. */
export function SectionLabel({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase' }, style]}>{children}</Text>;
}

export function FieldLabel({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[{ ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase', marginBottom: Spacing.sm }, style]}>
      {children}
    </Text>
  );
}
