import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text, TextInput } from './Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt, getCurrencySymbol, sanitizeNumberInput } from '@/utils/calculator';

/**
 * The one big amount in every pop-up and sheet, in one size and look: `BigAmount` shows it (Settle up, a payment
 * notice), `BigAmountInput` is it typed (Add expense, a charge, settling part of a debt). Never style one by hand.
 */
const SIZE = 52;
// Tall enough that iOS doesn't cut the top off the figures.
const AMOUNT = { fontSize: SIZE, lineHeight: Math.ceil(SIZE * 1.25) };
// About what a trip's CurrencyDropdown takes beside it.
const TRAILING_ROOM = 90;

/**
 * An amount's size, a step down when it's too long for its room. Worked out here rather than with
 * `adjustsFontSizeToFit`: on iOS that also has to fit the text's height, which a set lineHeight doesn't let it do
 * when the box comes out a hair short, and then it ignores minimumFontScale and drops to 4pt.
 * A wide figure in Poppins Black is about 0.7 of its size; never under `min` of the size.
 */
export function fitAmount(text: string, style: { fontSize: number; lineHeight: number }, room: number, min = 0.6) {
  const scale = Math.max(min, Math.min(1, room / (text.length * style.fontSize * 0.7)));
  return scale < 1 ? { fontSize: Math.floor(style.fontSize * scale), lineHeight: Math.ceil(style.lineHeight * scale) } : null;
}

/** The look for `text`, fitted to the page's width less what's `beside` it. */
function useAmountStyle(text: string, beside: number) {
  const { width } = useWindowDimensions();
  return [s.amount, fitAmount(text, AMOUNT, width - Spacing.screen * 2 - beside, 0.4)];
}

/** The amount, shown. `beside`: the width of anything next to it (the pencil). */
export function BigAmount({ amount, currency, beside = 0 }: { amount: number; currency: string; beside?: number }) {
  const text = fmt(amount, currency);
  return <Text style={useAmountStyle(text, beside)} numberOfLines={1}>{text}</Text>;
}

/**
 * The amount, typed. The input sits over an invisible copy of its text, which gives it its width, so the amount stays
 * centred as it grows. The currency symbol is the amount's own size, muted with the placeholder while it's empty.
 */
export function BigAmountInput({ value, onChangeText, currency, autoFocus, onSubmitEditing, trailing, placeholder = '0.00' }: {
  value: string; onChangeText: (v: string) => void; currency: string;
  /** Shown while empty (a payment's: the whole amount, which is what an empty field pays). */
  placeholder?: string;
  autoFocus?: boolean; onSubmitEditing?: () => void;
  /** After the amount (a trip's CurrencyDropdown, as beside the donut's total). */
  trailing?: React.ReactNode;
}) {
  const symbol = getCurrencySymbol(currency);
  const text = useAmountStyle(symbol + (value || placeholder), trailing ? TRAILING_ROOM : 0);
  return (
    <View style={s.row}>
      <Text style={[text, !value && s.empty]}>{symbol}</Text>
      <View>
        <Text style={[text, s.sizer]}>{value || placeholder}</Text>
        <TextInput
          style={[text, s.input, { outlineWidth: 0 } as any]}
          value={value}
          onChangeText={(v) => onChangeText(sanitizeNumberInput(v))}
          keyboardType="decimal-pad"
          placeholder={placeholder}
          placeholderTextColor={C.disabledTint}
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
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' },
  amount: { ...Type.hero, ...AMOUNT, color: C.text },
  // As a disabled button's words: see-through, so it takes the colour of the sheet it's on.
  empty: { color: C.disabledTint },
  // Sits on the amount's bottom, like the code beside the donut's total.
  trailing: { alignSelf: 'flex-end', marginLeft: Spacing.xs, marginBottom: 14 },
  sizer: { opacity: 0, paddingRight: 4 },
  input: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: 0 },
});
