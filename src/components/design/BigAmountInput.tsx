import { StyleSheet, View } from 'react-native';
import { Text, TextInput } from './Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { getCurrencySymbol, sanitizeNumberInput } from '@/utils/calculator';

/**
 * The big chunky amount an expense is typed into (the add-expense page, quick add). The input sits
 * over an invisible copy of its text, which gives it its width, so the amount stays centred as it grows.
 * The currency symbol is small and muted, on the amount's baseline, so the amount is what you see.
 */
export function BigAmountInput({ value, onChangeText, currency, autoFocus, onSubmitEditing, trailing, placeholder = '0.00' }: {
  value: string; onChangeText: (v: string) => void; currency: string;
  /** Shown while empty (a payment's: the whole amount, which is what an empty field pays). */
  placeholder?: string;
  autoFocus?: boolean; onSubmitEditing?: () => void;
  /** After the amount (a trip's CurrencyDropdown, as beside the donut's total). */
  trailing?: React.ReactNode;
}) {
  const text = s.amount;
  return (
    <View style={s.row}>
      <Text style={s.symbol}>{getCurrencySymbol(currency)}</Text>
      <View>
        <Text style={[text, s.sizer]}>{value || placeholder}</Text>
        <TextInput
          style={[text, s.input, { outlineWidth: 0 } as any]}
          value={value}
          onChangeText={(v) => onChangeText(sanitizeNumberInput(v))}
          keyboardType="decimal-pad"
          placeholder={placeholder}
          placeholderTextColor={C.textDim}
          autoFocus={autoFocus}
          returnKeyType="done"
          onSubmitEditing={onSubmitEditing}
          accessibilityLabel="Amount"
        />
      </View>
      {trailing ? <View style={s.trailing}>{trailing}</View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4 },
  amount: { ...Type.hero, lineHeight: 52, color: C.text },
  symbol: { fontFamily: 'Poppins_900Black', color: C.textSub, fontSize: 20, lineHeight: 26 },
  // Sits on the amount's bottom, like the code beside the donut's total.
  trailing: { alignSelf: 'flex-end', marginBottom: 8 },
  sizer: { opacity: 0, paddingRight: 4 },
  input: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: 0 },
});
