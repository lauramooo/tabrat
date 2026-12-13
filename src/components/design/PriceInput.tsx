import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { C } from '@/constants/colors';
import { InputMetrics } from '@/constants/spacing';
import { getCurrencySymbol, getDisplayCurrency, sanitizeNumberInput } from '@/utils/calculator';
import { Text, TextInput } from './Text';

/** An amount field: the line item's price box, with its $ in front. Typing is cleaned to a number of 2 decimals at most. */
export function PriceInput({ value, onChangeText, symbol = getCurrencySymbol(getDisplayCurrency()), placeholder = '0.00', autoFocus }: {
  value: string; onChangeText: (v: string) => void; symbol?: string; placeholder?: string; autoFocus?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[s.box, focused && { borderColor: C.primary }]}>
      <Text style={s.symbol}>{symbol}</Text>
      <TextInput style={[s.input, { outlineWidth: 0 } as any]} value={value} autoFocus={autoFocus}
        onChangeText={(v) => onChangeText(sanitizeNumberInput(v))} keyboardType="decimal-pad"
        placeholder={placeholder} placeholderTextColor={C.textDim}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
    </View>
  );
}

const s = StyleSheet.create({
  box: {
    flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.card, borderRadius: InputMetrics.radius,
    height: InputMetrics.height, borderWidth: 1.5, borderColor: 'transparent', paddingHorizontal: 14,
  },
  symbol: { color: C.textSub, fontSize: 15, fontFamily: 'Poppins_400Regular' },
  input: { flex: 1, minWidth: 0, color: C.text, fontSize: 15, fontFamily: 'Poppins_400Regular', padding: 0 },
});
