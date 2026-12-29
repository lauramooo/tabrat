import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { selectionHaptic } from '@/utils/haptics';
import { Text } from './Text';

const W = 46;
const H = 28;
const KNOB = 22;
const PAD = (H - KNOB) / 2;

/**
 * A labelled on/off switch: the label, then a pill with a white knob that sits right when it's on — or with
 * `labelAfter`, the pill first (a sheet's Preferred), or with `labelBelow`, the label under the pill (a switch set in
 * line with a field, Create a group's Ongoing). Without a label, just the pill (a row that names it itself).
 */
export function ToggleSwitch({ label, labelAfter, labelBelow, value, onChange, accessibilityLabel, style }: {
  label?: string; labelAfter?: boolean; labelBelow?: boolean; value: boolean; onChange: (v: boolean) => void; accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
}) {
  return (
    <PressBtn style={[s.row, labelAfter && s.rowReversed, labelBelow && s.column, style]} noShadow activeOpacity={0.8} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => { selectionHaptic(); onChange(!value); }}>
      {!!label && !labelBelow && <Text style={s.label}>{label}</Text>}
      <View style={[s.track, value && s.trackOn]}>
        <View style={[s.knob, value && s.knobOn]} />
      </View>
      {!!label && labelBelow && <Text style={s.label}>{label}</Text>}
    </PressBtn>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  rowReversed: { flexDirection: 'row-reverse' },
  column: { flexDirection: 'column', gap: 4 },
  // The muted small caps of the other quiet controls (MORE DETAILS, the progress captions).
  label: { ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase' },
  track: { width: W, height: H, borderRadius: H / 2, backgroundColor: C.border, padding: PAD, justifyContent: 'center' },
  trackOn: { backgroundColor: C.text },
  knob: { width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: C.white },
  knobOn: { alignSelf: 'flex-end' },
});
