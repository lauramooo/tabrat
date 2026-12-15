import { forwardRef, useState } from 'react';
import { StyleProp, StyleSheet, TextInputProps, TextStyle, View, ViewStyle } from 'react-native';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { InputMetrics } from '@/constants/spacing';
import { TextInput } from './Text';

const BORDER_WIDTH = 1.5;

// Poppins' letters sit high in their line box, so the text is nudged down by a fraction of its own
// size — it scales with whatever font size the field is given.
const OPTICAL_OFFSET_EM = 0.06;

// The parts of a `style` that belong to the text, not the box — split off so a caller can hand over one style.
const TEXT_KEYS = ['color', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'textAlign'] as const;

/**
 * THE text field. Every text field in the app is this (or `Input` / `SearchInput`, which are this).
 *
 * Every visible bit of styling (height, fill, stroke, radius, side padding) lives on an outer row View
 * that centres its children; the TextInput inside is bare — no padding, margin, line height or fill — so
 * nothing but the centring decides where the text sits. A field inside a row that already draws its own
 * box (a Card row, a pill) passes `style` with `backgroundColor: 'transparent', borderWidth: 0`.
 */
export const AppInput = forwardRef<TextInput, TextInputProps & {
  /** The box (margins, flex, width, fill, stroke…). Text keys in it (colour, size, weight, align) go to the text. */
  style?: StyleProp<ViewStyle & Pick<TextStyle, typeof TEXT_KEYS[number]>>;
  /** Sits before the text inside the box (a search icon, a currency sign). */
  leading?: React.ReactNode;
  /** Sits after the text inside the box (a clear X, a + button, a chevron). */
  trailing?: React.ReactNode;
  /** White fill with a gray stroke, in place of the gray fill. */
  outlined?: boolean;
}>(function AppInput({ style, leading, trailing, outlined, onFocus, onBlur, placeholderTextColor, multiline, ...props }, ref) {
  const [focused, setFocused] = useState(false);
  const { lineHeight: _lh, ...flat } = (StyleSheet.flatten(style) ?? {}) as any;
  const box: any = {}; const own: any = {};
  for (const k of Object.keys(flat)) (TEXT_KEYS as readonly string[]).includes(k) ? (own[k] = flat[k]) : (box[k] = flat[k]);
  // Line height is dropped everywhere: on a one-line field it breaks the centring.
  const text = { ...Type.bodySmall, color: C.text, ...own } as TextStyle;
  const fontSize = text.fontSize ?? Type.bodySmall.fontSize;
  return (
    <View
      style={[
        {
          flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center', justifyContent: 'center', gap: 10,
          height: InputMetrics.height, borderRadius: InputMetrics.radius,
          backgroundColor: outlined ? C.white : C.card,
          borderWidth: BORDER_WIDTH, borderColor: focused ? C.text : outlined ? C.card : 'transparent',
          paddingHorizontal: 14,
        },
        box,
        // A field the caller gave its own stroke colour keeps it; otherwise focus draws the black one.
        focused && box.borderColor === undefined && { borderColor: C.text },
      ]}
    >
      {leading}
      <TextInput
        ref={ref}
        multiline={multiline}
        placeholderTextColor={placeholderTextColor ?? C.textDim}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        // Delayed so a tap on the trailing button lands before the stroke clears.
        onBlur={(e) => { setTimeout(() => setFocused(false), 150); onBlur?.(e); }}
        {...props}
        style={[
          text,
          {
            flex: 1, minWidth: 0, alignSelf: 'stretch',
            padding: 0, paddingVertical: 0, paddingTop: 0, paddingBottom: 0, margin: 0,
            backgroundColor: 'transparent',
            includeFontPadding: false, textAlignVertical: multiline ? 'top' : 'center',
          },
          multiline ? null : { transform: [{ translateY: Math.round(fontSize * OPTICAL_OFFSET_EM) }] },
          { outlineWidth: 0 } as any,
        ]}
      />
      {trailing}
    </View>
  );
});
