import { Keyboard, View, type ViewProps } from 'react-native';

/**
 * Any touch inside puts the keyboard away, and still goes on to whatever was touched (a card opens as well). Wrap
 * the parts of a page around a field, never the field itself, so tapping the field doesn't fight its own focus.
 */
export function KeyboardTapAway(props: ViewProps) {
  return (
    <View {...props} onStartShouldSetResponderCapture={() => { if (Keyboard.isVisible()) Keyboard.dismiss(); return false; }} />
  );
}
