import { StyleSheet, View } from 'react-native';
import { Spacing } from '@/constants/spacing';
import { SegmentedToggle } from './SegmentedToggle';

export type GroupTab = 'expenses' | 'balance';

const TABS: { key: GroupTab; label: string }[] = [
  { key: 'expenses', label: 'Expenses' },
  { key: 'balance', label: 'Balance' },
];

// The Expenses | Balance toggle at the top of a trip or home — Profile's My code | Scan toggle.
export function GroupTabs({ active, onSelect }: {
  active: GroupTab; onSelect: (tab: GroupTab) => void;
}) {
  return (
    <View style={s.row}>
      <SegmentedToggle options={TABS} value={active} onChange={onSelect} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.md },
});
