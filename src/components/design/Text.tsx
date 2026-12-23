import type { ComponentProps } from 'react';
import { Platform, TextInput as RNTextInput, type TextInputProps } from 'react-native';
import { Text as PaperText } from 'react-native-paper';
import { firstNames } from '@/utils/firstNames';

// How far text may grow with the system text-size setting. Layouts are fixed-height pills, tab
// labels and rows sized for default text — uncapped, a larger setting (common on iPad, where this
// iPhone-only app runs in a small window) wrapped "Account" in the tab bar and truncated row
// subtitles. A little growth is still allowed so the setting isn't ignored outright.
export const MAX_FONT_SCALE = 1.15;

// Drop-in replacements for Paper's Text and React Native's TextInput with the cap applied —
// import these instead of the library versions. Fields are almost always `AppInput` (its box centres the text);
// this bare TextInput is for AppInput itself and for text typed over text we draw (BigAmountInput). (React 19 passes `ref` through as a normal prop.)
// Shows every known full name as its first name (`utils/firstNames`); `full` keeps the whole name (the account page, a name being edited).
const shorten = (c: any): any => (typeof c === 'string' ? firstNames(c) : Array.isArray(c) ? c.map(shorten) : c);

export const Text = function Text({ full, children, ...props }: any) {
  return <PaperText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props}>{full ? children : shorten(children)}</PaperText>;
} as unknown as (props: ComponentProps<typeof PaperText> & { full?: boolean }) => React.JSX.Element;

const NUMBER_PADS = ['number-pad', 'decimal-pad', 'numeric', 'phone-pad'];

// A number pad has no return key. React Native hangs a bar with a lone Done on it whenever the field has a
// return key type (this app's `Input` gives every field "done"), and that bar is a strip of its own between a
// pop-up and the keyboard. The fix for it that was here before — an empty `InputAccessoryView` per field — only
// swapped the Done bar for a second strip: that view lays its content out inside a SafeAreaView, so on a phone
// with a home indicator the "empty" accessory still took up room, and the keyboard's frame included it until the
// first keystroke made it settle. So a number pad is simply given no return key type: nothing is hung on it,
// and the keyboard is exactly the keyboard. (A number pad can't submit anyway, so `onSubmitEditing` never fired.)
export const TextInput = function TextInput(props: TextInputProps) {
  const numberPad = Platform.OS === 'ios' && !!props.keyboardType && NUMBER_PADS.includes(props.keyboardType);
  return <RNTextInput maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} {...(numberPad ? { returnKeyType: undefined, inputAccessoryViewID: undefined } : null)} />;
} as unknown as typeof RNTextInput;
export type TextInput = RNTextInput;
