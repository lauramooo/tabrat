import { PlusButton, XMark } from '@/components/design/CircleButtons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { RatBubblesField } from '@/components/AddRats';
import { PressBtn } from '@/components/PressBtn';
import { Card, Divider, Input } from '@/components/design';
import { Text } from '@/components/design/Text';
import { AppInput } from '@/components/design/AppInput';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { lightHaptic } from '@/utils/haptics';

// A trip or home's edit form: its rats (bubbles, as on a bill) and its categories (a list you edit in place).

/** The rats: the same bubbles as a bill's (`RatBubblesField`) — Invite, the rats on it ticked, suggestions faded. */
export function RatsField({ names, onChange, links }: {
  names: string[];
  onChange: (names: string[]) => void;
  /** The trip or home's name → account links. */
  links?: Record<string, string>;
}) {
  return (
    <View style={s.rats}>
      <RatBubblesField names={names} links={links}
        onAdd={(n) => onChange([...names, n])}
        onRemove={(n) => onChange(names.filter((x) => x !== n))} />
    </View>
  );
}

/** The categories: tap a name to rename it in place, × to remove it, and a row at the bottom to add one. */
export function CategoriesField({ categories, onAdd, onRename, onRemove, countUses }: {
  categories: string[];
  onAdd: (cat: string) => void;
  onRename: (from: string, to: string) => void;
  onRemove: (cat: string) => void;
  /** How many expenses a rename would change. */
  countUses: (cat: string) => number;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [newCat, setNewCat] = useState('');

  const commitRename = () => {
    const from = editing;
    const to = value.trim();
    setEditing(null);
    if (from && to && to !== from) onRename(from, to);
  };
  const commitAdd = () => {
    const t = newCat.trim();
    if (t && !categories.some((c) => c.toLowerCase() === t.toLowerCase())) { lightHaptic(); onAdd(t); }
    setNewCat('');
  };

  return (
    <Card padding={0} row={false} radius={10} style={{ marginBottom: 16 }}>
      {categories.map((cat, i) => {
        const isEditing = editing === cat;
        const renameCount = isEditing ? countUses(cat) : 0;
        return (
          <View key={cat}>
            {i > 0 && <Divider />}
            <View style={s.catRow}>
              {isEditing ? (
                <Input
                  style={[s.catText, { flex: 1, outlineWidth: 0 } as any]}
                  value={value}
                  onChangeText={setValue}
                  autoFocus
                  selectTextOnFocus
                  returnKeyType="done"
                  onSubmitEditing={commitRename}
                  onBlur={commitRename}
                />
              ) : (
                <Pressable style={{ flex: 1 }} onPress={() => { setValue(cat); setEditing(cat); }} accessibilityLabel={`Rename ${cat}`}>
                  <Text style={s.catText}>{cat}</Text>
                </Pressable>
              )}
              <PressBtn onPress={() => onRemove(cat)} hitSlop={10} noShadow accessibilityLabel={`Remove ${cat}`}>
                <XMark color={C.text} />
              </PressBtn>
            </View>
            {renameCount > 0 && (
              <Text style={s.note}>
                Also renames it on {renameCount} expense{renameCount !== 1 ? 's' : ''}.
              </Text>
            )}
          </View>
        );
      })}
      {categories.length > 0 && <Divider />}
      <AppInput
          style={s.addField}
          value={newCat}
          onChangeText={setNewCat}
          placeholder="Add category…"
          placeholderTextColor={C.textDim}
          onSubmitEditing={commitAdd}
          returnKeyType="done"
          trailing={newCat.trim() ? <PlusButton color={C.text} onPress={commitAdd} /> : undefined}
        />
    </Card>
  );
}

const s = StyleSheet.create({
  rats: { marginBottom: 16 },
  catRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, gap: 8 },
  catText: { ...Type.bodySmall, color: C.text },
  addField: { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0 },
  note: { ...Type.cardDesc, color: C.textSub, lineHeight: 16, paddingHorizontal: 14, paddingBottom: 10 },
});
