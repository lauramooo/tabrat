import { useId } from 'react';
import { InputAccessoryView, Platform, StyleSheet, TextInput as RNTextInput, View, type TextInputProps } from 'react-native';
import { Text as PaperText } from 'react-native-paper';

// How far text may grow with the system text-size setting. Layouts are fixed-height pills, tab
// labels and rows sized for default text — uncapped, a larger setting (common on iPad, where this
// iPhone-only app runs in a small window) wrapped "Account" in the tab bar and truncated row
// subtitles. A little growth is still allowed so the setting isn't ignored outright.
export const MAX_FONT_SCALE = 1.15;

// Drop-in replacements for Paper's Text and React Native's TextInput with the cap applied —
// import these instead of the library versions. (React 19 passes `ref` through as a normal prop.)
export const Text = function Text(props: any) {
  return <PaperText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />;
} as unknown as typeof PaperText;

// The one rule for text in a field: it sits vertically centred. Poppins' line box is 1.05em above the baseline and
// 0.35em below, plus a 0.1em line gap on top, so iOS draws it 0.125em low in a centred field. Every one-line field
// is lifted by that here, once, with no top padding and an equal bottom padding (padding moves the line half of it).
// No screen sets its own. Android centres by itself.
const POPPINS_DROP_EM = 0.125;
function centered(style: TextInputProps['style'], multiline?: boolean): TextInputProps['style'] {
  if (multiline || Platform.OS !== 'ios') return style;
  const flat = StyleSheet.flatten(style);
  // A field laid over text we draw ourselves (BigAmountInput) already lines up with it.
  if (flat?.position === 'absolute') return style;
  const fontSize = flat?.fontSize ?? 14;
  return [style, { paddingTop: 0, paddingBottom: fontSize * POPPINS_DROP_EM * 2 }];
}

const NUMBER_PADS = ['number-pad', 'decimal-pad', 'numeric', 'phone-pad'];

// On iPhone a number pad has no return key, so React Native hangs a bar with a lone Done on it —
// which, in a pop-up that rises above the keyboard, sits as a strip between the two. Each number field
// gets an empty accessory of its own in its place (the pop-ups reach down behind the keyboard instead).
export const TextInput = function TextInput({ style, ...rest }: TextInputProps) {
  const id = useId();
  const props: TextInputProps = { ...rest, style: centered(style, rest.multiline) };
  const numeric = Platform.OS === 'ios' && !!props.keyboardType && NUMBER_PADS.includes(props.keyboardType) && !props.inputAccessoryViewID;
  if (!numeric) return <RNTextInput maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />;
  return (
    <>
      <RNTextInput maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} inputAccessoryViewID={id} />
      <InputAccessoryView nativeID={id}><View style={{ height: 0 }} /></InputAccessoryView>
    </>
  );
} as unknown as typeof RNTextInput;
export type TextInput = RNTextInput;
