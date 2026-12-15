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

// The one rule for text in a field: the middle of its characters sits on the middle of the field. Nothing else
// about the text (its size, its padding, a line height a screen set) comes into it, so none of that is read here.
//
// A one-line field centres its line box, not its letters. Poppins' box is 1.05em above the baseline, 0.35em below
// and (on iOS) a 0.1em gap on top; its letters (ascender top to descender bottom) are centred 0.27em above the
// baseline. So the letters sit this far below the box's middle, and the field's text is lifted by twice that
// (lifting is done with bottom padding, which moves the line half as far as it grows). Every one-line field gets
// it here, once; no screen sets its own.
const LETTERS_BELOW_MIDDLE_EM = Platform.OS === 'ios' ? 0.125 : 0.08;
function centered(style: TextInputProps['style'], multiline?: boolean): TextInputProps['style'] {
  if (multiline) return style;
  const flat = StyleSheet.flatten(style) ?? {};
  // A field laid over text we draw ourselves (BigAmountInput) already lines up with it.
  if (flat.position === 'absolute') return style;
  // Whatever the screen asked for in vertical padding or line height is dropped, so it can't pull the text off the middle.
  const { padding, paddingVertical, paddingTop, paddingBottom, lineHeight, ...rest } = flat;
  const fontSize = flat.fontSize ?? 14;
  return [rest, {
    paddingTop: 0, paddingBottom: fontSize * LETTERS_BELOW_MIDDLE_EM * 2,
    // `padding` also set the sides; keep them.
    ...(padding !== undefined ? { paddingHorizontal: flat.paddingHorizontal ?? padding } : null),
    ...(Platform.OS === 'android' ? { includeFontPadding: false, textAlignVertical: 'center' as const } : null),
  }];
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
