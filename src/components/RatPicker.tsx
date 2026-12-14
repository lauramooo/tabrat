import { StyleSheet, View } from 'react-native';
import { RatBubble } from '@/components/RatBubble';
import { selectionHaptic } from '@/utils/haptics';
import { meFirst, useMyName } from '@/utils/sortPeople';

/**
 * Rats as bubbles to tick on and off (who covered the bill, who's treated, who's covering): the ones picked
 * carry the yellow tick and a bold name, the rest stay quiet. Wraps rather than scrolls, so it sits the same
 * in a page or a pop-up. `id` is whatever the caller tells rats apart by.
 */
export function RatPicker({ rats, selected, onToggle }: {
  rats: { id: string; name: string; index: number; label?: string }[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const myName = useMyName();
  return (
    <View style={st.row}>
      {meFirst(rats, (r) => r.name, myName).map((r) => {
        const on = selected.includes(r.id);
        return (
          <RatBubble key={r.id} name={r.name} label={r.label} index={r.index} checked={on} emphasis={on ? 'on' : 'off'}
            onPress={() => { selectionHaptic(); onToggle(r.id); }} />
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
});
