import { StyleSheet } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { selectionHaptic } from '@/utils/haptics';
import { Chevron } from './CircleButtons';
import { Text } from './Text';

/**
 * The muted "more details / less details" toggle under a form's first fields, with its small chevron.
 * One version for the bill's split step and the add-expense sheet. `onPress` is left out when the
 * toggle is only showing state (mid-animation).
 */
export function DetailsToggle({ open, onPress, style }: { open: boolean; onPress?: () => void; style?: object }) {
  return (
    <PressBtn style={[s.toggle, style]} onPress={onPress && (() => { selectionHaptic(); onPress(); })} activeOpacity={0.7} noShadow hitSlop={8}>
      {({ pressed }: { pressed: boolean }) => (
        <>
          <Text style={s.text}>{open ? 'LESS DETAILS' : 'MORE DETAILS'}</Text>
          <Chevron open={open} pressed={pressed} color={C.textSub} size="small" />
        </>
      )}
    </PressBtn>
  );
}

const s = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  text: { ...Type.fieldLabel, color: C.textSub },
});
