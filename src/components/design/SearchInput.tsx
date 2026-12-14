import { forwardRef, useState } from 'react';
import { Platform, StyleProp, TextInputProps, View, ViewStyle } from 'react-native';
import { SearchIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { InputMetrics } from '@/constants/spacing';
import { TextInput } from './Text';

const BORDER_WIDTH = 1.5;

/**
 * The "search / search-and-add" pill used on Tabs, Rats, and every friend/group picker —
 * one place for the black focus stroke every other Input gets, since this used to be a bare
 * TextInput with no focus affordance at all, duplicated (and un-styled) in six-plus screens.
 * `trailing` is caller-supplied (a clear "X", a "+" add button, or a dropdown chevron) since that
 * part genuinely varies by screen; only the box/icon/input chrome is shared.
 */
export const SearchInput = forwardRef<TextInput, TextInputProps & {
  style?: StyleProp<ViewStyle>;
  trailing?: React.ReactNode;
  /** White fill with a gray stroke — see Input's `outlined`. */
  outlined?: boolean;
  /** Leaves off the magnifying glass, for a field that holds a value as well as searching. */
  noIcon?: boolean;
}>(function SearchInput({ style, trailing, outlined, noIcon, onFocus, onBlur, placeholderTextColor, ...props }, ref) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        {
          flexDirection: 'row', alignItems: 'center', backgroundColor: outlined ? C.white : C.card,
          borderRadius: InputMetrics.radius, height: InputMetrics.height,
          borderWidth: BORDER_WIDTH, borderColor: focused ? C.text : outlined ? C.card : 'transparent',
          paddingLeft: 14, paddingRight: 8,
        },
        style,
      ]}
    >
      {!noIcon && <SearchIcon color={C.text} size={15} />}
      <TextInput
        ref={ref}
        style={[
          {
            flex: 1, minWidth: 0, ...Type.bodySmall,
            color: C.text, height: '100%', textAlignVertical: 'center', paddingHorizontal: 10,
            paddingTop: 0, paddingBottom: Platform.OS === 'ios' ? 4 : 0,
          },
          noIcon && { paddingLeft: 0 },
          { outlineWidth: 0 } as any,
        ]}
        placeholderTextColor={placeholderTextColor ?? C.textDim}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        // Delayed like the dropdown-close pattern elsewhere in these screens — tapping the
        // trailing "+" blurs this field a beat before its own onPress fires, so clearing the
        // border immediately made it flash black-to-transparent right as the add happens.
        onBlur={(e) => { setTimeout(() => setFocused(false), 150); onBlur?.(e); }}
        {...props}
      />
      {trailing}
    </View>
  );
});
