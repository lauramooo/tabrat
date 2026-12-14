import { useState } from 'react';
import { Keyboard, ScrollView, StyleSheet } from 'react-native';
import { PlusButton } from '@/components/design/CircleButtons';
import { Dropdown, DropdownRow, SearchInput, type DropdownPosition, CloseButton } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { selectionHaptic } from '@/utils/haptics';
import { useKeyboardOverlap } from '@/utils/keyboard';

/**
 * A trip or home expense's category list: the app's search bar (focused as it opens, so typing to
 * search needs no extra tap), each category to pick (the field's X takes it off). Typing narrows the list; a name
 * that isn't one yet gets a + inside the field to add it.
 * Renaming or removing one is the trip or home's edit form (Edit group), not here.
 */
export function CategoryDropdown({ kind, visible, position, value, onChange, onClose }: {
  kind: 'trip' | 'home';
  visible: boolean;
  position: DropdownPosition | null;
  value: string | null;
  onChange: (category: string | null) => void;
  onClose: () => void;
}) {
  const store = useSplitStore();
  const categories = kind === 'home' ? store.homeExpenseCategories : store.expenseCategories;
  const addCategory = kind === 'home' ? store.addHomeExpenseCategory : store.addExpenseCategory;
  const [filter, setFilter] = useState('');
  // The search brings up the keyboard, so a list that opens upward is kept clear of it.
  const keyboard = useKeyboardOverlap();

  const query = filter.trim();
  const filtered = query ? categories.filter((c) => c.toLowerCase().includes(query.toLowerCase())) : categories;
  const isNew = !!query && !categories.some((c) => c.toLowerCase() === query.toLowerCase());

  const pick = (category: string | null) => { Keyboard.dismiss(); selectionHaptic(); onChange(category); onClose(); setFilter(''); };
  const submit = () => {
    if (!query) return;
    const existing = categories.find((c) => c.toLowerCase() === query.toLowerCase());
    if (!existing) addCategory(query);
    pick(existing ?? query);
  };

  // The search bar sits on the side nearest the field — at the bottom when the list opens upward — so it
  // stays put while typing shrinks the list away from it.
  const upward = position?.bottom !== undefined;
  const search = (
      <SearchInput
        style={upward ? s.searchBelow : s.search}
        autoFocus
        value={filter}
        onChangeText={setFilter}
        placeholder="Search or add…"
        returnKeyType="done"
        onSubmitEditing={submit}
        trailing={isNew ? (
          // The people pickers' add button, inside the field.
          <PlusButton color={C.primary} strokeWidth={1.8} accessibilityLabel={`Add ${query}`} onPress={submit} />
        ) : filter.length > 0 ? (
          <CloseButton size="medium" color={C.textDim} accessibilityLabel="Clear search" onPress={() => setFilter('')} />
        ) : null}
      />
  );

  return (
    <Dropdown visible={visible}
      position={upward && keyboard > 0 ? { ...position, bottom: Math.max(position!.bottom!, keyboard + 8) } : position} onClose={() => { onClose(); setFilter(''); }} scroll={false}>
      {!upward && search}
      <ScrollView style={{ maxHeight: 260 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {filtered.map((cat) => (
          <DropdownRow key={cat} onPress={() => pick(cat)} selected={value === cat}>
            <Text style={s.option}>{cat}</Text>
          </DropdownRow>
        ))}
      </ScrollView>
      {upward && search}
    </Dropdown>
  );
}

const s = StyleSheet.create({
  search: { marginBottom: 4 },
  searchBelow: { marginTop: 4 },
  option: { ...Type.labelMedium, color: C.text },
});
