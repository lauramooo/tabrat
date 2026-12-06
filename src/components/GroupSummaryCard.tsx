import { StyleSheet, View } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { HandCoinIcon, PieShareIcon, WalletPaidIcon } from '@/components/FigmaIcons';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';
import { balanceText } from '@/utils/useMyBalances';

const ICON = 22;
const LARGE_ICON = 36;

/** An icon beside an amount over its label. `large` is the Home page's size. */
export function Stat({ Icon, label, value, currency, color = C.text, large }: {
  Icon: (p: { color?: string; size?: number }) => React.ReactNode;
  label: string; value: number; currency: string; color?: string; large?: boolean;
}) {
  return (
    <View style={[s.stat, large && s.statLarge]}>
      <Icon size={large ? LARGE_ICON : ICON} color={C.text} />
      <View style={s.text}>
        <Text style={[s.value, large && s.valueLarge, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{fmt(value, currency)}</Text>
        <Text style={[s.label, large && s.labelLarge]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
      </View>
    </View>
  );
}

/** Red for money owed, green for money coming back. */
export const balanceColor = (owe: number, owed: number) => (owe > 0.005 ? C.error : owed > 0.005 ? C.successBg : C.text);

// The cards under a trip or home's Expenses | Balance menu: where the user stands (owe / owed /
// settled) on its own, then their share of the spending beside what they paid.
export function GroupSummaryCard({ owe, owed, share, paid, currency, expenses, onPressMine }: {
  owe: number; owed: number;
  share: number; paid: number;
  currency: string;
  expenses: number;
  /** Opens the user's own rat sheet, from their share or what they paid. */
  onPressMine?: () => void;
}) {
  const { label, amount = 0 } = balanceText({ owe, owed, expenses, currency });
  return (
    <View style={s.row}>
      <View style={[s.card, s.balance]}>
        <Stat Icon={HandCoinIcon} label={label} value={amount} currency={currency} color={balanceColor(owe, owed)} />
      </View>
      <PressBtn style={[s.card, s.mine]} onPress={() => { selectionHaptic(); onPressMine?.(); }} disabled={!onPressMine}>
        <Stat Icon={PieShareIcon} label="Your share" value={share} currency={currency} />
        <View style={s.divider} />
        <Stat Icon={WalletPaidIcon} label="You paid" value={paid} currency={currency} />
      </PressBtn>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch', gap: Spacing.md, marginHorizontal: Spacing.lg, marginTop: Spacing.lg },
  card: { flexDirection: 'row', alignItems: 'stretch', backgroundColor: C.card, borderRadius: Radius.lg, paddingVertical: Spacing.md },
  balance: { flex: 4 },
  mine: { flex: 7 },
  stat: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Spacing.sm },
  statLarge: { gap: Spacing.md, paddingHorizontal: 0 },
  text: { flex: 1 },
  value: { ...Type.cardTitle, fontFamily: 'Poppins_900Black', fontSize: 15 },
  valueLarge: { ...Type.h3, lineHeight: 26 },
  label: { ...Type.caption, fontFamily: 'Poppins_600SemiBold', fontSize: 11, color: C.textDim },
  labelLarge: { ...Type.pillLabel },
  divider: { width: 1, backgroundColor: C.border },
});
