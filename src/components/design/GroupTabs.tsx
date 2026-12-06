import { StyleSheet, View } from 'react-native';
import { Button } from './Button';

export type GroupTab = 'expenses' | 'balance';

const TABS: { key: GroupTab; label: string }[] = [
  { key: 'expenses', label: 'Expenses' },
  { key: 'balance', label: 'Balance' },
];

// The Expenses | Balance chips at the top of a trip or home — the same pill chips as the
// Tabs page's filter row.
export function GroupTabs({ active, onSelect, right }: {
  active: GroupTab; onSelect: (tab: GroupTab) => void;
  /** Sits at the other end of the row (the currency a trip is shown in). */
  right?: React.ReactNode;
}) {
  return (
    <View style={s.row}>
      {TABS.map((t) => (
        <Button key={t.key} variant="filter" size="small" active={active === t.key} label={t.label}
          onPress={() => { if (active !== t.key) onSelect(t.key); }} />
      ))}
      {!!right && <View style={s.right}>{right}</View>}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  right: { marginLeft: 'auto' },
});
