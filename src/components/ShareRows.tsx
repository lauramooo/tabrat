import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Card } from '@/components/design';
import { AppInput } from '@/components/design/AppInput';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { sanitizeNumberInput } from '@/utils/calculator';

/**
 * A card per rat with what's typed for them: an expense's exact amounts, percents or shares (ExpenseForm), or a new
 * group's default split (Create a group). `figure` is what that comes to, beside the field.
 */
export function ShareRows({ people, myName, values, onChange, symbol, placeholder, what, figure }: {
  people: string[];
  myName?: string | null;
  values: Record<string, string>;
  onChange: (name: string, value: string) => void;
  /** Before the number: the currency's symbol, %, ×. */
  symbol: string;
  placeholder: string;
  /** What the number is, for screen readers: "amount", "percent", "shares". */
  what: string;
  figure?: (name: string) => string | null;
}) {
  return (
    <View style={s.list}>
      {people.map((n, i) => {
        const shown = figure?.(n);
        return (
          <Card key={n}>
            <Avatar name={n} index={i} size={30} />
            <Text style={s.name} numberOfLines={1}>{n === myName ? `${n} (me)` : n}</Text>
            {!!shown && <Text style={s.symbol}>{shown}</Text>}
            <AppInput
              leading={<Text style={s.symbol}>{symbol}</Text>} style={s.input}
              value={values[n] ?? ''}
              onChangeText={(v) => onChange(n, sanitizeNumberInput(v))}
              keyboardType="decimal-pad"
              placeholder={placeholder}
              accessibilityLabel={`${n}'s ${what}`}
            />
          </Card>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  list: { gap: Spacing.sm },
  name: { ...Type.bodySmall, color: C.text, flex: 1 },
  symbol: { ...Type.bodySmall, color: C.textSub },
  input: { width: 110, height: 40, paddingHorizontal: 10, borderRadius: 10, backgroundColor: C.bg, gap: 4, textAlign: 'right' },
});
