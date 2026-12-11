import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { CloseCircleIcon, PlusCircleIcon, SearchIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { Dropdown, DropdownCheck, type DropdownPosition } from '@/components/design';
import { Text, TextInput } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { selectionHaptic } from '@/utils/haptics';

/**
 * A trip or home expense's category list: search or create, None, then each category to pick.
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
  const [filterFocused, setFilterFocused] = useState(false);

  const filtered = filter.trim()
    ? categories.filter((c) => c.toLowerCase().includes(filter.toLowerCase()))
    : categories;

  const showCreate = filter.trim().length > 0 && !filtered.find((c) => c.toLowerCase() === filter.toLowerCase());
  // No line under the list's last row.
  const lastLine = (isLast: boolean) => isLast && !showCreate && s.lastOption;

  const submit = () => {
    const t = filter.trim(); if (!t) return;
    const existing = categories.find((c) => c.toLowerCase() === t.toLowerCase());
    onChange(existing ?? t);
    if (!existing) addCategory(t);
    onClose(); setFilter('');
  };

  return (
    <Dropdown
      visible={visible}
      position={position}
      onClose={() => { onClose(); setFilter(''); }}
      scroll={false}
      style={{ paddingHorizontal: 14, paddingBottom: 6 }}
    >
      <View style={[s.filterRow, filterFocused && s.filterRowFocused]}>
        <SearchIcon color={C.text} size={14} />
        <TextInput
          style={[s.filterInput, { outlineWidth: 0, outlineStyle: 'none' } as any]}
          value={filter}
          onChangeText={setFilter}
          onFocus={() => setFilterFocused(true)}
          onBlur={() => setFilterFocused(false)}
          placeholder="Search or create…"
          placeholderTextColor={C.textDim}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={submit}
        />
        {filter.length > 0 && (
          <PressBtn onPress={() => setFilter('')} hitSlop={8}>
            <CloseCircleIcon size={15} color={C.textDim} />
          </PressBtn>
        )}
      </View>
      <ScrollView style={{ maxHeight: 260 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={[s.catOption, lastLine(filtered.length === 0)]}>
          <PressBtn style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
            onPress={() => { onChange(null); onClose(); setFilter(''); }} activeOpacity={0.7}>
            <Text style={[s.catOptionText, !value && { color: C.primary, fontFamily: 'Poppins_600SemiBold' }]}>None</Text>
            {!value && <DropdownCheck />}
          </PressBtn>
        </View>
        {filtered.map((cat, i) => (
          <View key={cat} style={[s.catOption, lastLine(i === filtered.length - 1)]}>
            <PressBtn style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
              onPress={() => { selectionHaptic(); onChange(cat); onClose(); setFilter(''); }} activeOpacity={0.7}>
              <Text style={[s.catOptionText, value === cat && { color: C.primary, fontFamily: 'Poppins_600SemiBold' }]}>{cat}</Text>
              {value === cat && <DropdownCheck />}
            </PressBtn>
          </View>
        ))}
        {showCreate && (
          <PressBtn style={s.catCreateRow} onPress={submit} activeOpacity={0.7}>
            <PlusCircleIcon color={C.primary} size={15} strokeWidth={1.8} />
            <Text style={s.catCreateText}>Create "{filter.trim()}"</Text>
          </PressBtn>
        )}
      </ScrollView>
    </Dropdown>
  );
}

const s = StyleSheet.create({
  // Category dropdown
  filterRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border,
  },
  filterRowFocused: { borderBottomColor: C.text },
  filterInput: {
    flex: 1, minWidth: 0, ...Type.bodySmall, color: C.text, padding: 0,
  },
  catOption: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border,
  },
  lastOption: { borderBottomWidth: 0 },
  catOptionText: { ...Type.labelMedium, color: C.text },
  catCreateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 12 },
  catCreateText: { ...Type.labelMedium, color: C.primary },
});
