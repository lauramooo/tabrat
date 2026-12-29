import { StyleSheet, View } from 'react-native';
import { DollarIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { SMALL_HEIGHT } from '@/constants/spacing';
import { sanitizeNumberInput } from '@/utils/calculator';
import { AppInput } from './AppInput';

/**
 * A `RemovableChip` being typed into: the same dotted pill, its words a field, and the small blue price chip
 * inside it a field too, with a $ in front — so adding or changing an add-on happens in the chip itself.
 * Without `onPrice` it's just the words (a new category). It takes a row of its own, full width, while it's open.
 */
export function EditableChip({ text, price, onText, onPrice, placeholder, onFocus, onBlur, onSubmit }: {
  text: string; price?: string; onText: (v: string) => void; onPrice?: (v: string) => void; placeholder?: string;
  onFocus?: () => void; onBlur?: () => void; onSubmit?: () => void;
}) {
  return (
    <View style={s.chip}>
      <AppInput style={s.text} value={text} onChangeText={onText} placeholder={placeholder} autoFocus
        returnKeyType="done" onSubmitEditing={onSubmit} onFocus={onFocus} onBlur={onBlur} />
      {onPrice && (
        <AppInput style={s.badge} value={price ?? ''} onChangeText={(v) => onPrice(sanitizeNumberInput(v))}
          keyboardType="decimal-pad" placeholder="0.00" accessibilityLabel="Price"
          leading={<DollarIcon color={C.homeFg} size={11} />} onFocus={onFocus} onBlur={onBlur} />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'stretch',
    height: SMALL_HEIGHT, paddingLeft: 13, paddingRight: 5,
    borderRadius: 999, borderWidth: 1.5, borderColor: C.textDim, borderStyle: 'dashed',
  },
  text: {
    flex: 1, height: SMALL_HEIGHT - 3, paddingHorizontal: 0, backgroundColor: 'transparent', borderWidth: 0, borderColor: 'transparent',
    color: C.text, fontFamily: 'Poppins_600SemiBold', fontSize: 13,
  },
  // RemovableChip's "+$" badge, roomy enough to type a price into.
  badge: {
    width: 78, height: 26, gap: 3, paddingHorizontal: 8, borderRadius: 999, borderWidth: 1.5, borderColor: C.homeBg,
    backgroundColor: C.blueSoft, color: C.homeFg, fontFamily: 'Poppins_600SemiBold', fontSize: 12,
  },
});
