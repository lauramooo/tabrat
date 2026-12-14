import { StyleSheet } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { selectionHaptic } from '@/utils/haptics';
import { Chevron } from './CircleButtons';
import { Text } from './Text';

/**
 * The muted "more details / less details" toggle under a form's first fields, with its small chevron (`noun="options"`
 * for "more options / less options"). One version for the add-expense sheet, a bill's split choices and a voucher's. `onPress` is left out when the
 * toggle is only showing state (mid-animation).
 */
export function DetailsToggle({ open, onPress, style, noun = 'details' }: { open: boolean; onPress?: () => void; style?: object; noun?: 'details' | 'options' }) {
  return (
    <PressBtn style={[s.toggle, style]} onPress={onPress && (() => { selectionHaptic(); onPress(); })} activeOpacity={0.7} noShadow hitSlop={8}>
      {({ pressed }: { pressed: boolean }) => (
        <>
          <Text style={s.text}>{`${open ? 'LESS' : 'MORE'} ${noun.toUpperCase()}`}</Text>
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
