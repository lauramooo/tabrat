import { useEffect, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { Button, EditSheet, ConfirmModal, DateRangeField, FieldLabel, KeyboardAwareScrollView, DROPDOWN_REVEAL } from '@/components/design';
import { Text } from '@/components/design/Text';
import { CategoriesField, RatsField } from '@/components/GroupEditFields';
import { HouseholdsField } from '@/components/HouseholdsField';
import { keepHouseholds } from '@/utils/households';
import { GroupNameField } from '@/components/GroupPhotoButton';
import type { PickedPhoto } from '@/components/PhotoSourceModal';
import { saveHomePhoto } from '@/lib/accountPhotos';
import type { HomeKind } from '@/types';
import { homeKind } from '@/utils/groupKinds';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { parseLocalDate } from '@/utils/date';
import { mediumHaptic, lightHaptic } from '@/utils/haptics';

const SCREEN_H = Dimensions.get('window').height;

/** A stored date (a day or a full timestamp) as the calendar's YYYY-MM-DD, in local time. */
function toDay(d: string): string {
  const x = parseLocalDate(d);
  if (isNaN(x.getTime())) return '';
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export function EditHomeModal({
  home,
  onClose,
  onSave,
}: {
  home: { id: string; name: string; emoji: string; kind?: HomeKind; photoUri?: string | null; members: string[]; createdAt: string; endDate?: string; personLinks?: Record<string, string>; households?: string[][] };
  onClose: () => void;
  onSave: (name: string, emoji: string, members: string[], startDate: string, endDate: string, households: string[][]) => void;
}) {
  const { history, homeExpenseCategories, addHomeExpenseCategory, updateHomeExpenseCategory, removeHomeExpenseCategory } = useSplitStore();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🏠');
  const [members, setMembers] = useState<string[]>([]);
  const [households, setHouseholds] = useState<string[][]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deleteCatConfirm, setDeleteCatConfirm] = useState<string | null>(null);
  // A photo picked (or deleted, null) here, kept on Save; undefined = the group's own.
  const [photo, setPhoto] = useState<PickedPhoto | null | undefined>(undefined);

  useEffect(() => {
    setName(home.name ?? '');
    setEmoji(home.emoji ?? '🏠');
    setMembers([...home.members]);
    setHouseholds(home.households ?? []);
    setStartDate(home.createdAt ? toDay(home.createdAt) : '');
    setEndDate(home.endDate ? toDay(home.endDate) : '');
  }, []);

  const changed = photo !== undefined || JSON.stringify([name, emoji, members, startDate, endDate, households]) !== JSON.stringify([
    home.name ?? '', home.emoji ?? '🏠', home.members, home.createdAt ? toDay(home.createdAt) : '', home.endDate ? toDay(home.endDate) : '', home.households ?? [],
  ]);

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
    <EditSheet visible onClose={onClose} title={<Text style={s.title}>Edit group</Text>}>
      <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: SCREEN_H * 0.6 }}>
        <GroupNameField kind={homeKind(home)} photoUri={photo === undefined ? home.photoUri : photo?.uri}
          onPhoto={setPhoto} name={name} onChangeName={setName} />

        <FieldLabel>DATES</FieldLabel>
        <DateRangeField startDate={startDate} endDate={endDate} onChange={(st, en) => { setStartDate(st); setEndDate(en); }} style={s.field} />

        <FieldLabel>MEMBERS</FieldLabel>
        <RatsField names={members} onChange={(next) => { setMembers(next); setHouseholds((prev) => keepHouseholds(prev, next) ?? []); }} links={home.personLinks} />
        <HouseholdsField people={members} households={households} onChange={setHouseholds} />

        <FieldLabel>CATEGORIES</FieldLabel>
        <CategoriesField
          categories={homeExpenseCategories}
          onAdd={addHomeExpenseCategory}
          onRename={updateHomeExpenseCategory}
          onRemove={requestDeleteCategory}
          countUses={(cat) => history.filter((r) => r.expenseCategory === cat).length}
        />
        <View style={{ height: 4 }} />
      </KeyboardAwareScrollView>
      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label="Save" disabled={!changed}
          onPress={() => { if (!name.trim()) return; mediumHaptic(); if (photo !== undefined) saveHomePhoto(home.id, photo); onSave(name.trim(), emoji, members, startDate !== toDay(home.createdAt ?? '') ? startDate : '', endDate, households); onClose(); }}
        />
      </View>
    </EditSheet>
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
      body={`This category is used on ${deleteCatCount} expense${deleteCatCount !== 1 ? 's' : ''} in this group. ${deleteCatCount !== 1 ? "Those expenses won't be deleted — they'll" : "That expense won't be deleted — it'll"} just be uncategorized.`}
      confirmLabel="Delete"
      confirmVariant="destructive"
    />
    </>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text },
  field: { marginBottom: 16 },
});
