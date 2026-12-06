import { PressBtn } from '@/components/PressBtn';
import { CloseCircleIcon, PencilIcon, PlusCircleIcon } from '@/components/FigmaIcons';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { AccountRows, FriendLabel, GuestRow, RAT_SEARCH_PLACEHOLDER, RatSearchNote, useAccountSearch, useGuestName, useSubmitRat } from '@/components/AccountMatches';
import { Button, Card, CircleIconButton, ConfirmModal, DateRangeField, Divider, Dropdown, DropdownRow, EditableTitle, FieldLabel, Input, ModalBackdrop, KeyboardAwareScrollView, SearchInput, DROPDOWN_REVEAL } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { PersonChip } from '@/components/PersonChip';
import { InputMetrics } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import { fmtDate, displayDateToISO } from '@/utils/date';
import { mediumHaptic, lightHaptic } from '@/utils/haptics';
import { Text, TextInput } from '@/components/design/Text';

function isoToDisplay(isoStr: string): string {
  return isoStr ? fmtDate(isoStr) : '';
}

function HomeDatePickerRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <DateRangeField single title={label} placeholder={label} startDate={value} onChange={(d) => onChange(d)} style={{ flex: 1 }} />;
}

export function EditHomeModal({
  home,
  onClose,
  onSave,
}: {
  home: { id: string; name: string; emoji: string; members: string[]; createdAt: string; endDate?: string; personLinks?: Record<string, string> };
  onClose: () => void;
  onSave: (name: string, emoji: string, members: string[], startDate: string, endDate: string) => void;
}) {
  const { history, homeExpenseCategories, addHomeExpenseCategory, updateHomeExpenseCategory, removeHomeExpenseCategory } = useSplitStore();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🏠');
  const [members, setMembers] = useState<string[]>([]);
  const [newMember, setNewMember] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [newCatInput, setNewCatInput] = useState('');
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [catValue, setCatValue] = useState('');
  const [deleteCatConfirm, setDeleteCatConfirm] = useState<string | null>(null);
  const [catAddPressed, setCatAddPressed] = useState(false);

  useEffect(() => {
    setName(home.name ?? '');
    setEmoji(home.emoji ?? '🏠');
    setMembers([...home.members]);
    setNewMember('');
    setStartDate(isoToDisplay(home.createdAt));
    setEndDate(home.endDate ? isoToDisplay(home.endDate) : '');
    setNewCatInput(''); setEditingCat(null);
  }, []);

  const addMember = (n = newMember) => {
    const t = n.trim();
    if (t && !members.includes(t)) { lightHaptic(); setMembers((p) => [...p, t]); }
    setNewMember('');
  };
  const accounts = useAccountSearch(newMember, members);
  const guestName = useGuestName(newMember, members);
  const { submit, notFound } = useSubmitRat(addMember);
  const [dropOpen, setDropOpen] = useState(false);
  const friends = useSplitStore((s) => s.friends);
  const filteredFriends = friends.filter((f) => !members.includes(f.name) && f.name.toLowerCase().includes(newMember.trim().toLowerCase()));

  const commitCatEdit = () => {
    const oldCat = editingCat;
    const trimmed = catValue.trim();
    setEditingCat(null);
    if (!oldCat) return;
    if (trimmed && trimmed !== oldCat) updateHomeExpenseCategory(oldCat, trimmed);
  };

  const requestDeleteCategory = (cat: string) => {
    const inUse = history.some((r) => r.homeId === home.id && r.expenseCategory === cat);
    if (inUse) { setDeleteCatConfirm(cat); return; }
    lightHaptic();
    removeHomeExpenseCategory(cat);
  };
  const deleteCatCount = deleteCatConfirm
    ? history.filter((r) => r.homeId === home.id && r.expenseCategory === deleteCatConfirm).length
    : 0;

  return (
    <>
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <ModalBackdrop style={s.modalBackdrop} onPress={onClose}>
        <Pressable style={s.modalSheet} onPress={() => {}}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 }}>
            <EditableTitle value={name} onChangeText={setName} placeholder="Home name" fallback="Home" />
            <CircleIconButton variant="close" size={20} color={C.text} onPress={onClose} />
          </View>
          <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

            <FieldLabel style={{ marginBottom: 6 }}>DATES</FieldLabel>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
              <HomeDatePickerRow label="Start" value={startDate} onChange={setStartDate} />
              <Text style={{ color: C.textDim, ...Type.labelMedium }}>–</Text>
              <HomeDatePickerRow label="End" value={endDate} onChange={setEndDate} />
            </View>

            <FieldLabel style={{ marginBottom: 6 }}>MEMBERS</FieldLabel>
            {members.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                {members.map((m, i) => (
                  <PersonChip
                    key={m}
                    name={m}
                    index={i}
                    selected
                    removable
                    onPress={() => { lightHaptic(); setMembers((p) => p.filter((x) => x !== m)); }}
                  />
                ))}
              </View>
            )}
            <View style={{ marginBottom: 16 }}>
              <SearchInput
                value={newMember}
                onChangeText={(v) => { setNewMember(v); setDropOpen(true); }}
                onFocus={() => setDropOpen(true)}
                onPressIn={() => setDropOpen(true)}
                onBlur={() => setTimeout(() => setDropOpen(false), 150)}
                placeholder={RAT_SEARCH_PLACEHOLDER}
                autoCapitalize={newMember.startsWith('@') ? 'none' : 'words'}
                autoCorrect={false}
                onSubmitEditing={() => submit(newMember)}
                returnKeyType="done"
                trailing={newMember.trim() ? (
                  <PressBtn onPress={() => submit(newMember)} hitSlop={8} activeOpacity={0.7}>
                    <PlusCircleIcon color={C.primary} size={15} strokeWidth={1.8} />
                  </PressBtn>
                ) : undefined}
              />
              <Dropdown mode="inline" visible={dropOpen && (filteredFriends.length > 0 || accounts.length > 0 || !!guestName)}
                position={{ top: 4 }} onClose={() => setDropOpen(false)}>
                {filteredFriends.map((f, i) => (
                  <DropdownRow key={f.id} icon={<Avatar name={f.name} index={i} size={24} />} onPress={() => addMember(f.name)}>
                    <FriendLabel friend={f} />
                  </DropdownRow>
                ))}
                <AccountRows accounts={accounts} onPick={addMember} />
                <GuestRow name={guestName} onPick={addMember} />
              </Dropdown>
              <RatSearchNote query={newMember} notFound={notFound} names={members} links={home.personLinks} />
            </View>

            <FieldLabel style={{ marginBottom: 6 }}>CATEGORIES</FieldLabel>
            <Card row={false} padding={0} radius={10} style={{ marginBottom: 16 }}>
              {homeExpenseCategories.map((cat, i) => {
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
              {homeExpenseCategories.length > 0 && <Divider />}
              <View style={s.friendAddRow}>
                <TextInput
                  style={[s.friendAddInput, { outlineWidth: 0 } as any]}
                  value={newCatInput} onChangeText={setNewCatInput}
                  placeholder="Add category…" placeholderTextColor={C.textDim}
                  onSubmitEditing={() => { const t = newCatInput.trim(); if (t) { addHomeExpenseCategory(t); setNewCatInput(''); } }}
                  returnKeyType="done"
                />
                {newCatInput.trim() ? (
                  <PressBtn
                    onPress={() => { const t = newCatInput.trim(); if (t) { addHomeExpenseCategory(t); setNewCatInput(''); } }}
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
          <View style={{ flexDirection: 'row', gap: 10, paddingTop: 8, justifyContent: 'flex-end' }}>
            <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
            <Button variant="primary" size="small" label="Save"
              onPress={() => { if (!name.trim()) return; mediumHaptic(); onSave(name.trim(), emoji, members, displayDateToISO(startDate), endDate ? displayDateToISO(endDate) : ''); onClose(); }}
            />
          </View>
        </Pressable>
      </ModalBackdrop>
    </Modal>
    <ConfirmModal
      visible={!!deleteCatConfirm}
      onClose={() => setDeleteCatConfirm(null)}
      onConfirm={() => {
        if (!deleteCatConfirm) return;
        mediumHaptic();
        removeHomeExpenseCategory(deleteCatConfirm);
        setDeleteCatConfirm(null);
      }}
      title="Delete category?"
      body={`This category is used on ${deleteCatCount} expense${deleteCatCount !== 1 ? 's' : ''} in this home. Deleting it won't remove those expenses.`}
      confirmLabel="Delete"
      confirmVariant="destructive"
    />
    </>
  );
}

const s = StyleSheet.create({

  // Header (matches trip/[id].tsx)



  // Total + person scope dropdown (identical to trip/[id].tsx)



  // Settlement cards (matches trip/[id].tsx)



  // Modal
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  modalSheet: { flexShrink: 1, backgroundColor: C.bg, borderRadius: 20, padding: 20, maxHeight: '88%' },

  // Edit modal — mirrors trip/[id].tsx exactly
  friendAddRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, height: InputMetrics.height, gap: 10 },
  friendAddInput: { flex: 1, minWidth: 0, ...Type.bodySmall, color: C.text },
  friendListName: { flex: 1, ...Type.bodySmall, color: C.text },
  editInput: { ...Type.bodySmall },

  // Actions modal (matches trip/[id].tsx)
});
