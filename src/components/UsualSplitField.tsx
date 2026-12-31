import { StyleSheet, View } from 'react-native';
import { PersonChip } from '@/components/PersonChip';
import { ShareRows } from '@/components/ShareRows';
import { FieldLabel } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { evenPercents, percentTotal, type Percents } from '@/utils/groupKinds';
import { selectionHaptic } from '@/utils/haptics';

/**
 * A group's usual split, on Create a group and in Edit group: Equally, or By percent with each rat's own. It's only
 * where a new expense starts; any one can be changed, and a tab split by item goes by who got what.
 */
export function UsualSplitField({ people, percents, onChange }: {
  people: string[];
  /** Each rat's percent as typed, by name; null = equally. */
  percents: Percents | null;
  onChange: (percents: Percents | null) => void;
}) {
  const total = percents ? percentTotal(percents, people) : 100;
  return (
    <>
      <FieldLabel>USUAL SPLIT</FieldLabel>
      <View style={s.field}>
        <View style={s.chips}>
          <PersonChip black name="Equally" index={0} selected={!percents} onPress={() => { selectionHaptic(); onChange(null); }} />
          <PersonChip black name="By percent" index={0} selected={!!percents}
            onPress={() => { selectionHaptic(); if (!percents) onChange(evenPercents(people)); }} />
        </View>
        <Text style={s.hint}>New expenses start out split this way, and you can change any of them. Tabs split by item go by who got what instead.</Text>
      </View>
      {percents && people.length > 0 && (
        <View style={s.field}>
          <ShareRows people={people} values={percents} symbol="%" placeholder="0" what="percent"
            onChange={(n, v) => onChange({ ...percents, [n]: v })} />
          {Math.abs(total - 100) > 0.005 && <Text style={s.hint}>{`${total}% of 100%`}</Text>}
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  field: { marginBottom: 16, gap: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  hint: { ...Type.cardDesc, color: C.textSub },
});
