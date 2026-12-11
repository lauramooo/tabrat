import { StyleSheet, View } from 'react-native';
import { Spacing } from '@/constants/spacing';
import { Button } from './Button';

export type GroupTab = 'expenses' | 'balance';

const TABS: { key: GroupTab; label: string }[] = [
  { key: 'expenses', label: 'Expenses' },
  { key: 'balance', label: 'Balance' },
];

// The Expenses | Balance chips at the top of a trip or home, centered — the same pill chips as the
// Tabs page's filter row.
export function GroupTabs({ active, onSelect }: {
  active: GroupTab; onSelect: (tab: GroupTab) => void;
}) {
  return (
    <View style={s.row}>
      {TABS.map((t) => (
        <Button key={t.key} variant="filter" size="small" active={active === t.key} label={t.label}
          onPress={() => { if (active !== t.key) onSelect(t.key); }} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.screen, paddingTop: Spacing.md },
});
