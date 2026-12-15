import { forwardRef, useCallback } from 'react';
import { TextInputProps } from 'react-native';
import { applyTextShortcuts } from '@/utils/text';
import { AppInput } from './AppInput';
import { TextInput } from './Text';
import { plainFields } from './KeyboardAwareScrollView';

/** `AppInput` plus the app's text shortcuts, a "done" key by default, and the scroll-area bookkeeping. */
export const Input = forwardRef<TextInput, React.ComponentProps<typeof AppInput> & {
  /** A list of matches opens under this field (a search): the page keeps room for it when scrolling to the field. */
  suggests?: boolean;
}>(
  function Input({ suggests, onChangeText, returnKeyType, ...props }, ref) {
    const setRef = useCallback((node: TextInput | null) => {
      if (node && !suggests) plainFields.add(node);
      if (typeof ref === 'function') ref(node); else if (ref) ref.current = node;
    }, [ref, suggests]);
    return (
      <AppInput
        ref={setRef}
        // Every text field gets a clear "done" key on the keyboard by default — pass returnKeyType
        // explicitly only when a field genuinely needs something else.
        returnKeyType={returnKeyType ?? 'done'}
        onChangeText={onChangeText ? (text) => onChangeText(applyTextShortcuts(text)) : undefined}
        {...props}
      />
    );
  },
);
