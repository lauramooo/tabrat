import { forwardRef } from 'react';
import { StyleProp, TextInputProps, ViewStyle } from 'react-native';
import { SearchIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { AppInput } from './AppInput';
import { TextInput } from './Text';

/**
 * The "search / search-and-add" pill used on Tabs, Rats, and every friend/group picker: an `AppInput`
 * with the magnifying glass in front. `trailing` is caller-supplied (a clear "X", a "+" add button, or
 * a dropdown chevron) since that part genuinely varies by screen.
 */
export const SearchInput = forwardRef<TextInput, TextInputProps & {
  style?: StyleProp<ViewStyle>;
  trailing?: React.ReactNode;
  /** White fill with a gray stroke — see Input's `outlined`. */
  outlined?: boolean;
  /** Leaves off the magnifying glass, for a field that holds a value as well as searching. */
  noIcon?: boolean;
}>(function SearchInput({ noIcon, ...props }, ref) {
  return <AppInput ref={ref} leading={noIcon ? undefined : <SearchIcon color={C.text} size={15} />} {...props} />;
});
