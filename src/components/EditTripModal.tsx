import { PressBtn } from '@/components/PressBtn';
import { ChevronDownCircleIcon, ChevronUpCircleIcon, CloseCircleIcon, PencilIcon, PlusCircleIcon } from '@/components/FigmaIcons';
import { useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { AccountRows, FriendLabel, GuestRow, RAT_SEARCH_PLACEHOLDER, RatSearchNote, useAccountSearch, useGuestName, useSubmitRat } from '@/components/AccountMatches';
import { Button, Card, CenteredModal, ConfirmModal, CurrencyField, DateRangeField, Divider, Dropdown, DropdownRow, EditableTitle, FieldLabel, Input, SearchInput, KeyboardAwareScrollView, DROPDOWN_REVEAL } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { PersonChip } from '@/components/PersonChip';
import { InputMetrics } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import { getCurrencySymbol, sanitizeNumberInput } from '@/utils/calculator';
import { sortWithMeFirst } from '@/utils/sortPeople';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { Text, TextInput } from '@/components/design/Text';


const SCREEN_H = Dimensions.get('window').height;

/** The edit form for a trip: its name, dates, people, currencies and budgets. */
export function EditTripModal({ visible, trip, myName, onClose, onSave, onLivePreview }: {
  visible: boolean;
  trip: { id: string; name: string; emoji: string; startDate: string; endDate?: string; people?: string[]; currencies?: string[]; currency?: string; budget?: number; groupBudget?: number; personLinks?: Record<string, string> } | null;
  myName: string;
  onClose: () => void;
  onSave: (data: { name: string; emoji: string; startDate: string; endDate: string; people: string[]; currencies: string[]; budget?: number; groupBudget?: number }) => void;
  /** Lets the screen header (rendered outside this modal) preview name/date edits live, before Save is pressed. Called with null when the modal is closed. */
  onLivePreview?: (preview: { name: string; startDate: string; endDate: string } | null) => void;
}) {
  const [name, setName] = useState('');
  const [titleKey, setTitleKey] = useState(0);
  const [emoji, setEmoji] = useState('✈️');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [currencies, setCurrencies] = useState<string[]>(['USD']);
  const [people, setPeople] = useState<string[]>([]);
  const [friendSearch, setFriendSearch] = useState('');
  const [friendDropOpen, setFriendDropOpen] = useState(false);
  const [addPressed, setAddPressed] = useState(false);
  const friendInputRef = useRef<TextInput>(null);
  const [newCatInput, setNewCatInput] = useState('');
  const [myBudget, setMyBudget] = useState('');
  const [groupBudget, setGroupBudget] = useState('');
  const [focusedMoneyField, setFocusedMoneyField] = useState<string | null>(null);
  const { friends, history, expenseCategories, addExpenseCategory, updateExpenseCategory, removeExpenseCategory } = useSplitStore();
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [catValue, setCatValue] = useState('');
  const [deleteCatConfirm, setDeleteCatConfirm] = useState<string | null>(null);
  const [catAddPressed, setCatAddPressed] = useState(false);

  const commitCatEdit = () => {
    const oldCat = editingCat;
    const trimmed = catValue.trim();
    setEditingCat(null);
    if (!oldCat) return;
    if (trimmed && trimmed !== oldCat) updateExpenseCategory(oldCat, trimmed);
  };

  const requestDeleteCategory = (cat: string) => {
    const inUse = trip ? history.some((r) => r.tripId === trip.id && r.expenseCategory === cat) : false;
    if (inUse) { setDeleteCatConfirm(cat); return; }
    lightHaptic();
    removeExpenseCategory(cat);
  };
  const deleteCatCount = deleteCatConfirm && trip
    ? history.filter((r) => r.tripId === trip.id && r.expenseCategory === deleteCatConfirm).length
    : 0;

  useEffect(() => {
    if (trip && visible) {
      setName(trip.name ?? ''); setEmoji(trip.emoji ?? '✈️'); setTitleKey((k) => k + 1);
      setStartDate(trip.startDate ?? ''); setEndDate(trip.endDate ?? '');
      setCurrencies(trip.currencies ?? (trip.currency ? [trip.currency] : ['USD']));
      setFriendSearch(''); setFriendDropOpen(false);
      setEditingCat(null); setNewCatInput('');
      setPeople(sortWithMeFirst(trip.people ?? [], myName));
      setMyBudget(trip.budget ? String(trip.budget) : ''); setGroupBudget(trip.groupBudget ? String(trip.groupBudget) : '');
    } else if (!visible) {
      onLivePreview?.(null);
    }
  }, [visible]);

  useEffect(() => {
    if (visible) onLivePreview?.({ name, startDate, endDate });
  }, [visible, name, startDate, endDate]);

  const addPerson = (n: string) => {
    const t = n.trim(); if (!t || people.includes(t)) return;
    lightHaptic(); setPeople((p) => [...p, t]); setFriendSearch(''); setFriendDropOpen(false);
  };
  const toggleCurrency = (code: string) => {
    selectionHaptic();
    setCurrencies((prev) => prev.includes(code) ? (prev.length > 1 ? prev.filter((c) => c !== code) : prev) : [...prev, code]);
  };

  const searchLower = friendSearch.toLowerCase();
  const filteredFriends = friends.filter((f) => !people.includes(f.name) && (!friendSearch || f.name.toLowerCase().includes(searchLower)));
  const accounts = useAccountSearch(friendSearch, people);
  const guestName = useGuestName(friendSearch, people);
  const { submit, notFound } = useSubmitRat(addPerson);
  const showDrop = friendDropOpen && (filteredFriends.length > 0 || accounts.length > 0 || !!guestName);

  if (!visible) return null;

  return (
    <>
    <CenteredModal
      visible={visible}
      onClose={onClose}
      title={
        <View style={s.editTitleRow}>
          <View style={{ flex: 1 }}>
            <EditableTitle key={titleKey} value={name} onChangeText={setName} placeholder="Trip name" fallback="Trip" />
          </View>
        </View>
      }
    >
      <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: SCREEN_H * 0.6 }}>
        <FieldLabel>DATES</FieldLabel>
        <DateRangeField
          startDate={startDate}
          endDate={endDate}
          onChange={(st, en) => { setStartDate(st); setEndDate(en); }}
          style={{ marginBottom: 16 }}
        />
        <FieldLabel>CURRENCY</FieldLabel>
        <View style={{ marginBottom: 16 }}>
          <CurrencyField selected={currencies} onToggle={toggleCurrency} />
        </View>

        <FieldLabel>MY BUDGET</FieldLabel>
        <Card padding={0} row={false} radius={10} style={[s.moneyCard, focusedMoneyField === 'myBudget' && s.moneyCardFocused]}>
          <View style={[s.editDateRow, { gap: 4 }]}>
            <Text style={s.moneyPrefix}>{getCurrencySymbol(currencies[0] ?? 'USD')}</Text>
            <TextInput
              style={[s.editDateText, { flex: 1, outlineWidth: 0 } as any]}
              value={myBudget}
              onChangeText={(v) => setMyBudget(sanitizeNumberInput(v))}
              keyboardType="decimal-pad"
              placeholder="No limit"
              placeholderTextColor={C.textDim}
              onFocus={() => setFocusedMoneyField('myBudget')}
              onBlur={() => setFocusedMoneyField(null)}
            />
          </View>
        </Card>

        <FieldLabel>GROUP BUDGET</FieldLabel>
        <Card padding={0} row={false} radius={10} style={[s.moneyCard, focusedMoneyField === 'groupBudget' && s.moneyCardFocused]}>
          <View style={[s.editDateRow, { gap: 4 }]}>
            <Text style={s.moneyPrefix}>{getCurrencySymbol(currencies[0] ?? 'USD')}</Text>
            <TextInput
              style={[s.editDateText, { flex: 1, outlineWidth: 0 } as any]}
              value={groupBudget}
              onChangeText={(v) => setGroupBudget(sanitizeNumberInput(v))}
              keyboardType="decimal-pad"
              placeholder="No limit"
              placeholderTextColor={C.textDim}
              onFocus={() => setFocusedMoneyField('groupBudget')}
              onBlur={() => setFocusedMoneyField(null)}
            />
          </View>
        </Card>

        <FieldLabel>RATS</FieldLabel>
        {people.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            {people.map((pName, i) => {
              const isMe = pName === myName;
              return (
                <PersonChip
                  key={pName}
                  name={isMe ? 'me' : pName}
                  index={i}
                  selected
                  removable
                  onPress={() => { lightHaptic(); setPeople((p) => p.filter((x) => x !== pName)); }}
                />
              );
            })}
          </View>
        )}
        <View style={{ position: 'relative', zIndex: showDrop ? 20 : 0, marginBottom: 16 }}>
          <Pressable onPress={() => friendInputRef.current?.focus()}>
            <SearchInput
              ref={friendInputRef}
              value={friendSearch}
              onChangeText={(t) => { setFriendSearch(t); setFriendDropOpen(true); }}
              onFocus={() => setFriendDropOpen(true)}
              // Picking a row closes the list but leaves the field focused, so onFocus won't fire on the next tap.
              onPressIn={() => setFriendDropOpen(true)}
              onBlur={() => setTimeout(() => setFriendDropOpen(false), 150)}
              placeholder={RAT_SEARCH_PLACEHOLDER}
        autoCapitalize={friendSearch.startsWith('@') ? 'none' : 'words'}
        autoCorrect={false}
              onSubmitEditing={() => submit(friendSearch)}
              returnKeyType="done"
              trailing={friendSearch.trim() ? (
                <PressBtn
                  onPress={() => submit(friendSearch)}
                  onPressIn={() => setAddPressed(true)}
                  onPressOut={() => setAddPressed(false)}
                  hitSlop={8}
                  activeOpacity={0.7}
                >
                  <PlusCircleIcon color={C.primary} size={15} strokeWidth={1.8} filled={addPressed} />
                </PressBtn>
              ) : (
                <PressBtn onPress={() => setFriendDropOpen((o) => !o)} hitSlop={8} activeOpacity={0.7}>
                  {friendDropOpen
                    ? <ChevronUpCircleIcon color={C.text} size={15} />
                    : <ChevronDownCircleIcon color={C.text} size={15} />}
                </PressBtn>
              )}
            />
          </Pressable>
          <Dropdown mode="inline" visible={showDrop} position={{ top: 4 }} onClose={() => setFriendDropOpen(false)}>
            {filteredFriends.map((f, i) => (
              <DropdownRow key={f.id} icon={<Avatar name={f.name} index={i} size={24} />} onPress={() => { addPerson(f.name); setFriendSearch(''); setFriendDropOpen(false); }}>
                <FriendLabel friend={f} />
              </DropdownRow>
            ))}
            <AccountRows accounts={accounts} onPick={addPerson} />
            <GuestRow name={guestName} onPick={addPerson} />
          </Dropdown>
          <RatSearchNote query={friendSearch} notFound={notFound} names={people} links={trip?.personLinks} />
        </View>
        <FieldLabel style={{ marginBottom: 6 }}>CATEGORIES</FieldLabel>
        <Card padding={0} row={false} radius={10} style={{ marginBottom: 16 }}>
          {expenseCategories.map((cat, i) => {
            const isEditing = editingCat === cat;
            const renameCount = isEditing ? history.filter((r) => r.expenseCategory === cat).length : 0;
            return (
              <View key={cat}>
                {i > 0 && <Divider />}
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, gap: 8 }}>
                  {isEditing ? (
                    <Input
                      style={[s.editInput, { flex: 1, outlineWidth: 0 } as any]}
                      value={catValue}
                      onChangeText={setCatValue}
                      autoFocus
                      selectTextOnFocus
                      returnKeyType="done"
                      onSubmitEditing={commitCatEdit}
                      onBlur={commitCatEdit}
                    />
                  ) : (
                    <Text style={[s.friendListName, { flex: 1 }]}>{cat}</Text>
                  )}
                  <PressBtn onPress={() => { setCatValue(cat); setEditingCat(cat); }} hitSlop={8}>
                    <PencilIcon color={C.text} size={16} />
                  </PressBtn>
                  <PressBtn onPress={() => requestDeleteCategory(cat)} hitSlop={8}>
                    <CloseCircleIcon color={C.text} size={18} filled fillColor={C.error} />
                  </PressBtn>
                </View>
                {isEditing && renameCount > 0 && (
                  <Text style={{ ...Type.cardDesc, color: C.textSub, lineHeight: 16, paddingHorizontal: 14, paddingBottom: 10 }}>
                    Editing this category will apply the change to all expenses with this category ({renameCount} expense{renameCount !== 1 ? 's' : ''}).
                  </Text>
                )}
              </View>
            );
          })}
          {expenseCategories.length > 0 && <Divider />}
          <View style={s.friendAddRow}>
            <TextInput
              style={[s.friendAddInput, { outlineWidth: 0 } as any]}
              value={newCatInput}
              onChangeText={setNewCatInput}
              placeholder="Add category…"
              placeholderTextColor={C.textDim}
              onSubmitEditing={() => { const t = newCatInput.trim(); if (t) { addExpenseCategory(t); setNewCatInput(''); } }}
              returnKeyType="done"
            />
            {newCatInput.trim() ? (
              <PressBtn
                onPress={() => { const t = newCatInput.trim(); if (t) { addExpenseCategory(t); setNewCatInput(''); } }}
                onPressIn={() => setCatAddPressed(true)}
                onPressOut={() => setCatAddPressed(false)}
                hitSlop={8}
                noShadow
              >
                <PlusCircleIcon color={C.text} size={15} filled={catAddPressed} />
              </PressBtn>
            ) : null}
          </View>
        </Card>
        <View style={{ height: 4 }} />
      </KeyboardAwareScrollView>
      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label="Save"
          onPress={() => {
            if (!name.trim()) return;
            mediumHaptic();
            const myBudgetNum = parseFloat(myBudget);
            const groupBudgetNum = parseFloat(groupBudget);
            onSave({
              name: name.trim(), emoji, startDate, endDate, people, currencies,
              budget: myBudgetNum > 0 ? myBudgetNum : undefined,
              groupBudget: groupBudgetNum > 0 ? groupBudgetNum : undefined,
            });
            onClose();
          }} />
      </View>
    </CenteredModal>
    <ConfirmModal
      visible={!!deleteCatConfirm}
      onClose={() => setDeleteCatConfirm(null)}
      onConfirm={() => {
        if (!deleteCatConfirm) return;
        mediumHaptic();
        removeExpenseCategory(deleteCatConfirm);
        setDeleteCatConfirm(null);
      }}
      title="Delete category?"
      body={`This category is used on ${deleteCatCount} expense${deleteCatCount !== 1 ? 's' : ''} in this trip. Deleting it won't remove those expenses.`}
      confirmLabel="Delete"
      confirmVariant="destructive"
    />
    </>
  );
}

const s = StyleSheet.create({
  editTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },


  // Total bar + scope dropdown

  // Actions dropdown

  // Sections





  // Footer

  // Modals (shared)

  editInput: { ...Type.bodySmall },
  editDateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: InputMetrics.height },
  editDateText: { flex: 1, minWidth: 0, ...Type.bodySmall, color: C.text },
  moneyPrefix: { ...Type.bodySmall, color: C.textSub },
  moneyCard: { marginBottom: 16, borderWidth: 1.5, borderColor: 'transparent' },
  moneyCardFocused: { borderColor: C.text },
  friendListName: { flex: 1, ...Type.bodySmall, color: C.text },
  friendAddRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, height: InputMetrics.height, gap: 10 },
  friendAddInput: { flex: 1, minWidth: 0, ...Type.bodySmall, color: C.text },
  friendDropName: { ...Type.labelMedium, color: C.text },
});

