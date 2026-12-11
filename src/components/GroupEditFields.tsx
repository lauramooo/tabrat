import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { AccountRows, FriendLabel, GuestRow, RAT_SEARCH_PLACEHOLDER, RatSearchNote, useAccountSearch, useGuestName, useIsGuest, useSubmitRat } from '@/components/AccountMatches';
import { ChevronDownCircleIcon, ChevronUpCircleIcon, PlusCircleIcon, XMarkIcon } from '@/components/FigmaIcons';
import { PersonChip } from '@/components/PersonChip';
import { PressBtn } from '@/components/PressBtn';
import { Card, Divider, Dropdown, DropdownRow, Input, SearchInput } from '@/components/design';
import { Text, TextInput } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { InputMetrics } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { lightHaptic } from '@/utils/haptics';

// A trip or home's edit form: its rats (chips over a search) and its categories (a list you edit in place).

/** The rats: chips (tap one to take them off; guests say so) over a search for friends, accounts or a guest. */
export function RatsField({ names, onChange, myName, links }: {
  names: string[];
  onChange: (names: string[]) => void;
  /** Shown as "me". */
  myName?: string;
  /** The trip or home's name → account links. */
  links?: Record<string, string>;
}) {
  const friends = useSplitStore((s) => s.friends);
  const isGuest = useIsGuest(links);
  const inputRef = useRef<TextInput>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [addPressed, setAddPressed] = useState(false);

  const add = (n: string) => {
    const t = n.trim();
    if (t && !names.includes(t)) { lightHaptic(); onChange([...names, t]); }
    setQuery(''); setOpen(false);
  };
  const accounts = useAccountSearch(query, names);
  const guestName = useGuestName(query, names);
  const { submit, notFound } = useSubmitRat(add);
  const q = query.trim().toLowerCase();
  const filteredFriends = friends.filter((f) => !names.includes(f.name) && (!q || f.name.toLowerCase().includes(q)));
  const showDrop = open && (filteredFriends.length > 0 || accounts.length > 0 || !!guestName);

  return (
    <>
      {names.length > 0 && (
        <View style={s.chips}>
          {names.map((n, i) => {
            const isMe = !!myName && n === myName;
            return (
              <PersonChip
                key={n}
                name={isMe ? 'me' : n}
                index={i}
                selected
                removable
                guest={!isMe && isGuest(n)}
                onPress={() => { lightHaptic(); onChange(names.filter((x) => x !== n)); }}
              />
            );
          })}
        </View>
      )}
      <View style={[s.searchWrap, showDrop && { zIndex: 20 }]}>
        <Pressable onPress={() => inputRef.current?.focus()}>
          <SearchInput
            ref={inputRef}
            value={query}
            onChangeText={(t) => { setQuery(t); setOpen(true); }}
            onFocus={() => setOpen(true)}
            // Picking a row closes the list but leaves the field focused, so onFocus won't fire on the next tap.
            onPressIn={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            placeholder={RAT_SEARCH_PLACEHOLDER}
            autoCapitalize={query.startsWith('@') ? 'none' : 'words'}
            autoCorrect={false}
            onSubmitEditing={() => submit(query)}
            returnKeyType="done"
            trailing={query.trim() ? (
              <PressBtn
                onPress={() => submit(query)}
                onPressIn={() => setAddPressed(true)}
                onPressOut={() => setAddPressed(false)}
                hitSlop={8}
                activeOpacity={0.7}
              >
                <PlusCircleIcon color={C.primary} size={15} strokeWidth={1.8} filled={addPressed} />
              </PressBtn>
            ) : (
              <PressBtn onPress={() => setOpen((o) => !o)} hitSlop={8} activeOpacity={0.7}>
                {open ? <ChevronUpCircleIcon color={C.text} size={15} /> : <ChevronDownCircleIcon color={C.text} size={15} />}
              </PressBtn>
            )}
          />
        </Pressable>
        <Dropdown mode="inline" visible={showDrop} position={{ top: 4 }} onClose={() => setOpen(false)}>
          {filteredFriends.map((f, i) => (
            <DropdownRow key={f.id} icon={<Avatar name={f.name} index={i} size={24} />} onPress={() => add(f.name)}>
              <FriendLabel friend={f} />
            </DropdownRow>
          ))}
          <AccountRows accounts={accounts} onPick={add} />
          <GuestRow name={guestName} onPick={add} />
        </Dropdown>
        <RatSearchNote query={query} notFound={notFound} />
      </View>
    </>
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
  const [addPressed, setAddPressed] = useState(false);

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
                <XMarkIcon color={C.text} size={10} />
              </PressBtn>
            </View>
            {renameCount > 0 && (
              <Text style={s.note}>
                Renaming this category changes it on every expense that has it ({renameCount} expense{renameCount !== 1 ? 's' : ''}).
              </Text>
            )}
          </View>
        );
      })}
      {categories.length > 0 && <Divider />}
      <View style={s.addRow}>
        <TextInput
          style={[s.catText, { flex: 1, minWidth: 0, outlineWidth: 0 } as any]}
          value={newCat}
          onChangeText={setNewCat}
          placeholder="Add category…"
          placeholderTextColor={C.textDim}
          onSubmitEditing={commitAdd}
          returnKeyType="done"
        />
        {newCat.trim() ? (
          <PressBtn
            onPress={commitAdd}
            onPressIn={() => setAddPressed(true)}
            onPressOut={() => setAddPressed(false)}
            hitSlop={8}
            noShadow
          >
            <PlusCircleIcon color={C.text} size={15} filled={addPressed} />
          </PressBtn>
        ) : null}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  searchWrap: { position: 'relative', marginBottom: 16 },
  catRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, gap: 8 },
  catText: { ...Type.bodySmall, color: C.text },
  addRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, height: InputMetrics.height, gap: 10 },
  note: { ...Type.cardDesc, color: C.textSub, lineHeight: 16, paddingHorizontal: 14, paddingBottom: 10 },
});
