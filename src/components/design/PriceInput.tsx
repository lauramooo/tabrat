import { C } from '@/constants/colors';
import { getCurrencySymbol, getDisplayCurrency, sanitizeNumberInput } from '@/utils/calculator';
import { Text } from './Text';
import { AppInput } from './AppInput';

/** An amount field: the line item's price box, with its $ in front. Typing is cleaned to a number of 2 decimals at most. */
export function PriceInput({ value, onChangeText, symbol = getCurrencySymbol(getDisplayCurrency()), placeholder = '0.00', autoFocus, onFocus, onBlur }: {
  value: string; onChangeText: (v: string) => void; symbol?: string; placeholder?: string; autoFocus?: boolean; onFocus?: () => void; onBlur?: () => void;
}) {
  return (
    <AppInput
      leading={<Text style={{ color: C.textSub, fontSize: 15, fontFamily: 'Poppins_400Regular' }}>{symbol}</Text>}
      style={{ gap: 4 }} value={value} autoFocus={autoFocus} onFocus={onFocus} onBlur={onBlur} keyboardType="decimal-pad" placeholder={placeholder}
      onChangeText={(v) => onChangeText(sanitizeNumberInput(v))}
    />
  );
}
