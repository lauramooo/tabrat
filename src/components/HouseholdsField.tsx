import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HomeTypeIcon } from '@/components/FigmaIcons';
import { RatBubble } from '@/components/RatBubble';
import { RatBubbleRow } from '@/components/RatBubbles';
import { Button, DottedChip, EditSheet, PlusButton, RemovableChip } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { householdOf, togetherName, type Households } from '@/utils/households';
import { useNickname } from '@/utils/nicknames';

// Fewer than this and a household would be everyone, with nobody left to settle up with.
const MIN_RATS = 3;

/**
 * Under a group's rats (Create a group, Edit group): its households, a chip each (tap to change it, × to remove it), and
 * + Household, which opens a sheet to tap who's in it. They settle up as one; everyone's own share stays theirs.
 */
export function HouseholdsField({ people, households, onChange }: {
  /** The group's rats, in avatar-colour order. */
  people: string[];
  households: Households;
  onChange: (next: Households) => void;
}) {
  const nick = useNickname();
  // Which household the sheet is on; its length = a new one.
  const [editing, setEditing] = useState<number | null>(null);
  const free = people.filter((p) => !householdOf(households, p));
  const canAdd = people.length >= MIN_RATS && free.length >= 2;
  if (!canAdd && households.length === 0) return null;
  const save = (names: string[]) => {
    const at = editing!;
    onChange(at < households.length ? households.map((h, i) => (i === at ? names : h)) : [...households, names]);
    setEditing(null);
  };
  return (
    <View style={s.wrap}>
      {/* As a tab's Extras has its vouchers and treats: tap to change it, × to take it off. */}
      <View style={s.chips}>
        {households.map((h, i) => (
          <RemovableChip key={h.join('|')} label={togetherName(h, nick)} color={C.homeBg} fill={C.blueSoft}
            icon={<HomeTypeIcon color={C.text} size={13} />}
            onPress={() => setEditing(i)} onRemove={() => onChange(households.filter((_, at) => at !== i))} />
        ))}
        {canAdd && (
          <DottedChip label="Household" icon={(pressed) => <PlusButton color={C.textSub} pressed={pressed} />} onPress={() => setEditing(households.length)} />
        )}
      </View>
      {editing !== null && (
        <HouseholdSheet people={people} current={households[editing]}
          choices={people.filter((p) => free.includes(p) || !!households[editing]?.includes(p))}
          onClose={() => setEditing(null)} onSave={save} />
      )}
    </View>
  );
}

/** Who's in one household: tap the rats in it. */
function HouseholdSheet({ people, choices, current, onSave, onClose }: {
  people: string[];
  /** The rats who can be in it: not already in another. */
  choices: string[];
  current?: string[];
  onSave: (names: string[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string[]>(current ?? []);
  const everyone = picked.length === people.length;
  const toggle = (name: string) => {
    selectionHaptic();
    setPicked((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));
  };
  return (
    <EditSheet visible onClose={onClose} title="Who's in the same household?">
      <View style={s.sheet}>
        <Text style={s.note}>They settle up as one. Everyone still has their own share.</Text>
        <RatBubbleRow>
          {choices.map((name) => {
            const on = picked.includes(name);
            return (
              <RatBubble key={name} name={name} index={people.indexOf(name)} checked={on} faded={!on} emphasis={on ? 'on' : 'off'}
                accessibilityLabel={on ? `Take ${name} out` : `Put ${name} in`} onPress={() => toggle(name)} />
            );
          })}
        </RatBubbleRow>
        {everyone && <Text style={s.note}>Leave at least one rat out, or there is nobody to settle up with.</Text>}
        <View style={s.buttons}>
          <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
          {/* In the group's own order, so it reads the same however they were tapped. */}
          <Button variant="primary" size="small" label="Save" disabled={picked.length < 2 || everyone}
            onPress={() => { mediumHaptic(); onSave(people.filter((p) => picked.includes(p))); }} />
        </View>
      </View>
    </EditSheet>
  );
}

const s = StyleSheet.create({
  wrap: { marginBottom: Spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, alignItems: 'center' },
  sheet: { gap: Spacing.lg },
  note: { ...Type.cardDesc, color: C.textSub },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
