import { StyleSheet, View } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { selectionHaptic } from '@/utils/haptics';
import { Text } from './Text';

const W = 36;
const H = 21;
const KNOB = 15;
const PAD = (H - KNOB) / 2;

/** A labelled on/off switch: the label, then a pill with a white knob that sits right when it's on. */
export function ToggleSwitch({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <PressBtn style={s.row} noShadow activeOpacity={0.8} accessibilityRole="switch" accessibilityState={{ checked: value }}
      onPress={() => { selectionHaptic(); onChange(!value); }}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.track, value && s.trackOn]}>
        <View style={[s.knob, value && s.knobOn]} />
      </View>
    </PressBtn>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  // The muted small caps of the other quiet controls (MORE DETAILS, the progress captions).
  label: { ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase' },
  track: { width: W, height: H, borderRadius: H / 2, backgroundColor: C.border, padding: PAD, justifyContent: 'center' },
  trackOn: { backgroundColor: C.text },
  knob: { width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: C.white },
  knobOn: { alignSelf: 'flex-end' },
});
