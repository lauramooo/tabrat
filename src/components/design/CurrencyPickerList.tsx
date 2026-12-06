import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { CheckCircleIcon, ChevronDownCircleIcon, ChevronUpCircleIcon } from '@/components/FigmaIcons';
import { PersonChip } from '@/components/PersonChip';
import { PressBtn } from '@/components/PressBtn';
import { CURRENCIES } from '@/constants/currencies';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { currencyLabel } from '@/utils/calculator';
import { Type } from '@/constants/typography';
import { Dropdown } from './Dropdown';
import { DropdownRow } from './DropdownRow';
import { SearchInput } from './SearchInput';
import { Text, type TextInput } from './Text';

// The currency pickers: the selected currencies as chips, a search field, and a list of rows.

type Selection = { selected: string[]; onToggle: (code: string) => void };

// Laid out like the rats picker: the chips, then the search field under them. The chips are filled like a text box.
function CurrencySearch({ selected, onRemove, inputRef, ...input }: {
  selected: string[];
  /** Tapping a chip takes that currency off; unset = the chips only show what's picked. */
  onRemove?: (code: string) => void;
  inputRef?: React.Ref<TextInput>;
} & React.ComponentProps<typeof SearchInput>) {
  return (
    <>
      <View style={s.chips}>
        {selected.map((code, i) => (
          <PersonChip key={code} name={currencyLabel(code)} index={i} muted
            removable={!!onRemove && selected.length > 1}
            onPress={onRemove ? () => onRemove(code) : undefined} />
        ))}
      </View>
      <SearchInput ref={inputRef} placeholder="Search currency or country" autoCapitalize="none" autoCorrect={false} {...input} />
    </>
  );
}

function CurrencyRows({ search, selected, onToggle }: Selection & { search: string }) {
  const q = search.trim().toLowerCase();
  const filtered = q
    ? CURRENCIES.filter((c) => `${c.code} ${c.name} ${c.places ?? ''}`.toLowerCase().includes(q))
    : CURRENCIES;
  if (filtered.length === 0) return <Text style={s.emptyText}>No currencies match “{search}”</Text>;
  return (
    <>
      {filtered.map((c, i) => (
        <DropdownRow key={c.code} divider={i > 0} onPress={() => onToggle(c.code)}
          trailing={selected.includes(c.code) ? <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} /> : undefined}>
          <Text style={s.rowText} numberOfLines={1}><Text style={s.rowCode}>{currencyLabel(c.code)}</Text> · {c.name}</Text>
        </DropdownRow>
      ))}
    </>
  );
}

/** A form's currency field: tap it to drop the list down, and pick as many as needed. */
export function CurrencyField({ selected, onToggle }: Selection) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const toggle = (code: string) => { onToggle(code); setSearch(''); };
  return (
    <View>
      <CurrencySearch
        inputRef={inputRef}
        selected={selected}
        onRemove={toggle}
        value={search}
        onChangeText={(v) => { setSearch(v); setOpen(true); }}
        onFocus={() => setOpen(true)}
        // The field can still be focused after the list is closed, when onFocus won't fire again.
        onPressIn={() => setOpen(true)}
        // Delayed so a tap on a row lands before the list goes.
        onBlur={() => setTimeout(() => { if (!inputRef.current?.isFocused()) setOpen(false); }, 150)}
        trailing={(
          <PressBtn hitSlop={8} activeOpacity={0.7} accessibilityLabel={open ? 'Close currencies' : 'Show currencies'}
            onPress={() => {
              if (open) { setOpen(false); inputRef.current?.blur(); }
              else { setOpen(true); inputRef.current?.focus(); }
            }}>
            {open ? <ChevronUpCircleIcon color={C.text} size={15} /> : <ChevronDownCircleIcon color={C.text} size={15} />}
          </PressBtn>
        )}
      />
      <Dropdown mode="inline" visible={open} position={{ top: 4 }} maxHeight={260} onClose={() => setOpen(false)}>
        <CurrencyRows search={search} selected={selected} onToggle={toggle} />
      </Dropdown>
    </View>
  );
}

/** The same picker with its list always open, for the Account and onboarding pop-ups. */
export function CurrencyPickerList({ selected, onToggle }: Selection) {
  const [search, setSearch] = useState('');
  return (
    <>
      <View style={s.popupSearch}>
        <CurrencySearch selected={selected} value={search} onChangeText={setSearch} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 260 }}>
        <CurrencyRows search={search} selected={selected} onToggle={onToggle} />
      </ScrollView>
    </>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  popupSearch: { paddingHorizontal: 14, paddingBottom: Spacing.sm },
  rowText: { ...Type.bodySmall, color: C.text },
  rowCode: { fontFamily: Type.cardTitle.fontFamily },
  emptyText: { ...Type.cardDesc, color: C.textSub, textAlign: 'center', padding: 16 },
});
