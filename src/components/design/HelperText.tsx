import { StyleProp, TextStyle } from 'react-native';

import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { Text } from './Text';

/** The one distance between a helper line and whatever sits right above it (a field, chips, bubbles) — every helper line in the app uses it. */
export const HELPER_GAP = Spacing.sm;

/** The grey line explaining a choice, set under the chips or bubbles it's about (how it's split, what a voucher comes to, what a treat costs). */
export function HelperText({ children, style, action, onAction }: {
  children: React.ReactNode; style?: StyleProp<TextStyle>;
  /** A bold link ending the line ("Change?"); tapping it calls `onAction`. */
  action?: string; onAction?: () => void;
}) {
  return (
    <Text style={[{ ...Type.note, color: C.textDim, marginTop: HELPER_GAP }, style]}>
      {children}
      {action ? <>{' '}<Text onPress={onAction} suppressHighlighting style={{ fontFamily: 'Poppins_600SemiBold', color: C.textSub }}>{action}</Text></> : null}
    </Text>
  );
}
