import { forwardRef, useCallback, useState } from 'react';
import { Platform, StyleProp, TextInputProps, TextStyle } from 'react-native';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { InputMetrics } from '@/constants/spacing';
import { applyTextShortcuts } from '@/utils/text';
import { TextInput } from './Text';
import { plainFields } from './KeyboardAwareScrollView';

const BORDER_WIDTH = 1.5;

export const Input = forwardRef<TextInput, TextInputProps & {
  style?: StyleProp<TextStyle>;
  /** White fill with a gray stroke (sign-up), in place of the gray fill. */
  outlined?: boolean;
  /** A list of matches opens under this field (a search): the page keeps room for it when scrolling to the field. */
  suggests?: boolean;
}>(
  function Input({ style, outlined, suggests, onFocus, onBlur, onChangeText, placeholderTextColor, returnKeyType, ...props }, ref) {
    const [focused, setFocused] = useState(false);
    const setRef = useCallback((node: TextInput | null) => {
      if (node && !suggests) plainFields.add(node);
      if (typeof ref === 'function') ref(node); else if (ref) ref.current = node;
    }, [ref, suggests]);
    return (
      <TextInput
        ref={setRef}
        placeholderTextColor={placeholderTextColor ?? C.textDim}
        // Every text field gets a clear "done" key on the keyboard by default rather than each
        // screen having to remember to set it (and some not) — pass returnKeyType explicitly only
        // when a field genuinely needs something else (e.g. "next" to chain to another field).
        returnKeyType={returnKeyType ?? 'done'}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        onChangeText={onChangeText ? (text) => onChangeText(applyTextShortcuts(text)) : undefined}
        style={[
          {
            backgroundColor: outlined ? C.white : C.card,
            borderRadius: InputMetrics.radius,
            height: InputMetrics.height,
            minHeight: InputMetrics.height,
            flexShrink: 0,
            paddingHorizontal: 14,
            textAlignVertical: 'center',
            // Poppins sits low in iOS's text field (the dots and placeholder hug the bottom), so no
            // vertical padding and a small lift put the text on the field's centre line.
            paddingTop: 0,
            paddingBottom: Platform.OS === 'ios' ? 4 : 0,
            color: C.text,
            ...Type.bodySmall,
            borderWidth: BORDER_WIDTH,
            borderColor: focused ? C.text : outlined ? C.card : 'transparent',
          },
          style,
        ]}
        {...props}
      />
    );
  },
);
