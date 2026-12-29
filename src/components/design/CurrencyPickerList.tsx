import { useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import { Chevron } from './CircleButtons';
import { CURRENCIES } from '@/constants/currencies';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { currencyLabel } from '@/utils/calculator';
import { Type } from '@/constants/typography';
import { Dropdown } from './Dropdown';
import { DropdownRow } from './DropdownRow';
import { useSwipeBlock } from './ModalGrabber';
import { SearchInput } from './SearchInput';
import { Text, type TextInput } from './Text';

// The currency pickers: a search field showing what's picked, and a list of rows to tick.

type Selection = { selected: string[]; onToggle: (code: string) => void };

// What's picked is written in the field itself (one: "USD · US dollar"; several: "USD · EUR"); typing to search replaces it, and the list's checks add or take one off.
function CurrencySearch({ selected, inputRef, ...input }: {
  selected: string[];
  inputRef?: React.Ref<TextInput>;
} & React.ComponentProps<typeof SearchInput>) {
  const one = selected.length === 1 ? CURRENCIES.find((x) => x.code === selected[0]) : undefined;
  return (
    <View>
      <SearchInput ref={inputRef} autoCapitalize="none" autoCorrect={false} noIcon
        placeholder={selected.length ? undefined : 'Search currency or country'} {...input} />
      {!input.value && selected.length > 0 && (
        <View pointerEvents="none" style={s.value}>
          <Text style={s.rowText} numberOfLines={1}>
            {selected.map(currencyLabel).join(' · ')}{one ? ` · ${one.name}` : ''}
          </Text>
        </View>
      )}
    </View>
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
      {filtered.map((c) => (
        <DropdownRow key={c.code} onPress={() => onToggle(c.code)}
          selected={selected.includes(c.code)}>
          <Text style={s.rowText} numberOfLines={1}><Text style={s.rowCode}>{currencyLabel(c.code)}</Text> · {c.name}</Text>
        </DropdownRow>
      ))}
    </>
  );
}

/** A form's currency field: tap it to drop the list down, and pick as many as needed (or, with `single`, just one — which closes it). */
export function CurrencyField({ selected, onToggle, outlined, single }: Selection & { outlined?: boolean; single?: boolean }) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const toggle = (code: string) => {
    onToggle(code); setSearch('');
    // A single pick is the whole answer: close the list and the keyboard with it.
    if (single) { setOpen(false); inputRef.current?.blur(); Keyboard.dismiss(); }
  };
  return (
    <View>
      <CurrencySearch
        inputRef={inputRef}
        outlined={outlined}
        selected={selected}
        value={search}
        onChangeText={(v) => { setSearch(v); setOpen(true); }}
        onFocus={() => setOpen(true)}
        // The field can still be focused after the list is closed, when onFocus won't fire again.
        onPressIn={() => setOpen(true)}
        // Delayed so a tap on a row lands before the list goes.
        onBlur={() => setTimeout(() => { if (!inputRef.current?.isFocused()) setOpen(false); }, 150)}
        trailing={(
          <Chevron open={open} accessibilityLabel={open ? 'Close currencies' : 'Show currencies'}
            onPress={() => {
              if (open) { setOpen(false); inputRef.current?.blur(); }
              else { setOpen(true); inputRef.current?.focus(); }
            }} />
        )}
      />
      <Dropdown mode="inline" visible={open} position={{ top: 4 }} maxHeight={260} onClose={() => setOpen(false)}>
        <CurrencyRows search={search} selected={selected} onToggle={toggle} />
      </Dropdown>
    </View>
  );
}

/** The same picker with its list always open, for Settings' Default currency sheet. */
export function CurrencyPickerList({ selected, onToggle }: Selection) {
  const [search, setSearch] = useState('');
  // A list to scroll: a swipe down on it never closes the sheet it's in.
  const swipe = useSwipeBlock(true);
  return (
    <>
      <View style={s.popupSearch}>
        <CurrencySearch selected={selected} value={search} onChangeText={setSearch} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 260 }} onTouchStart={swipe.onTouchStart}>
        <CurrencyRows search={search} selected={selected} onToggle={onToggle} />
      </ScrollView>
    </>
  );
}

const s = StyleSheet.create({
  // As wide as the rows under it: the sheet's own padding is the only inset.
  popupSearch: { paddingBottom: Spacing.sm },
  rowText: { ...Type.bodySmall, color: C.text },
  rowCode: { fontFamily: Type.cardTitle.fontFamily },
  // Lines up with the field's own text: its 14 padding plus the 1.5 stroke.
  value: { position: 'absolute', left: 15.5, right: 44, top: 0, bottom: 0, justifyContent: 'center' },
  emptyText: { ...Type.cardDesc, color: C.textSub, textAlign: 'center', padding: 16 },
});
