import { useEffect, useRef, useState } from 'react';
import { Animated, LayoutAnimation, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressBtn } from '@/components/PressBtn';
import {
  Button, FieldLabel, useShowToast, Input, KeyboardAwareScrollView, OptionRow,
  ModalBackdrop, ModalHeaderRow, modalTitleStyle, sheetBottomPad, sheetCardStyle, useSheetRise,
  PriceInput, PlusButton, DottedChip, EditableChip, RemovableChip, useShowToast as useSheetToast,
} from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { InputMetrics, Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt, sanitizeNumberInput, parseAmount } from '@/utils/calculator';
import { extraLabel, extrasTotal, itemDetailLabels } from '@/utils/items';
import { lightHaptic } from '@/utils/haptics';
import { useKeyboardOverlap } from '@/utils/keyboard';
import type { ReceiptItem } from '@/types';

// Price fields edit the item's own price only; anything added to it (extras) is listed separately
// and its price is added back on save.
const baseUnitPrice = (item: ReceiptItem) =>
  (item.price - extrasTotal(item)) / (item.quantity > 0 ? item.quantity : 1);

/** What an item opens with as add-ons: the notes it carried before there was only the one kind (the user's own, or what the receipt printed under it) as free ones, then its priced add-ons. */
const startAddOns = (item: ReceiptItem | null): ReceiptItem[] => {
  if (!item) return [];
  const notes = item.description?.trim() ? [item.description.trim()] : item.description === undefined ? (item.modifiers ?? []) : [];
  return [
    ...notes.map((name, i) => ({ id: `note-${item.id}-${i}`, name, price: 0, quantity: 1, assignedTo: [] as string[] })),
    ...(item.extras ?? []),
  ];
};

/**
 * A line item, added or opened again to change: a sheet rising from the bottom, set like the Add expense
 * one. Editing, it can be flipped to "Part of another" — a list of the bill's other items to fold this
 * one into, the one right above it chosen first — for a modifier or side that was printed on its own line.
 * Mount it to open it; it drops away and calls `onClose` when it's done.
 */
export function ItemSheet({ editItem, onClose }: { editItem: ReceiptItem | null; onClose: () => void }) {
  const { items, addItemWithDetails, setItemDetails, updateItem, combineItems } = useSplitStore();
  const overlap = useKeyboardOverlap();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The page's own toast chip, not the pop-up's: separating or combining closes this, and the chip stays for Undo.
  const showToast = useShowToast();
  const { enter, close: drop } = useSheetRise(true);
  const close = () => drop(onClose);

  const isEdit = !!editItem;
  // The live item, not the snapshot it was opened with — separating an extra changes it.
  const liveItem = editItem ? items.find((i) => i.id === editItem.id) ?? editItem : null;
  const targets = editItem ? items.filter((i) => i.id !== editItem.id) : [];

  const [mode, setMode] = useState<'own' | 'part'>('own');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [name, setName] = useState(editItem?.name ?? '');
  const [qty, setQty] = useState(editItem ? String(editItem.quantity || 1) : '1');
  const [unitPrice, setUnitPrice] = useState(editItem ? baseUnitPrice(editItem).toFixed(2) : '');
  // What's added to the item ("extra egg", +2.50), kept here until Save like the name and price are. The form that adds
  // or changes one is `composer`, its fields `draftText` and `draftPrice`.
  const [addOns, setAddOns] = useState<ReceiptItem[]>(() => startAddOns(editItem));
  const [addOnsChanged, setAddOnsChanged] = useState(false);
  const [composer, setComposerNow] = useState<null | { id?: string }>(null);
  // While an add-on is open the sheet drops down to it: the quantity, price and the sheet's own buttons go,
  // so the only Cancel / Add showing are the add-on's.
  const setComposer = (next: null | { id?: string }) => {
    if (!!next !== !!composer) LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
    setComposerNow(next);
  };
  const [draftText, setDraftText] = useState('');
  const [draftPrice, setDraftPrice] = useState('');

  const parsedQty = Math.max(1, parseInt(qty) || 1);
  const parsedUnit = parseAmount(unitPrice) || 0;
  const total = parsedQty * parsedUnit;
  const target = targets.find((t) => t.id === targetId) ?? null;

  // $0 is valid — receipts print free items (water, refills) that still need to be assignable.
  const amountChanged = !isEdit || qty !== String(editItem!.quantity || 1) || unitPrice !== baseUnitPrice(editItem!).toFixed(2);
  const changed = amountChanged || name !== editItem!.name;
  const canSave = !!name.trim() && parsedUnit >= 0 && (changed || addOnsChanged || !!composer && !!draftText.trim());
  const undoable = (change: () => void) => {
    const before = useSplitStore.getState().items;
    change();
    showToast({ action: { label: 'Undo', onPress: () => { lightHaptic(); useSplitStore.setState({ items: before }); } } });
    close();
  };
  /** The form's words put into the add-ons, as they'd be; what they already are if the form is closed or empty. */
  const applyComposer = (list: ReceiptItem[]): ReceiptItem[] => {
    const text = draftText.trim();
    if (!composer || !text) return list;
    const price = Math.round((parseAmount(draftPrice) || 0) * 100) / 100;
    if (composer.id) return list.map((a) => a.id === composer.id ? { ...a, name: text, price } : a);
    return [...list, { id: `${Date.now().toString(36)}-${list.length}`, name: text, price, quantity: 1, assignedTo: [] }];
  };
  const openComposer = (next: NonNullable<typeof composer>) => {
    lightHaptic();
    setComposer(next);
    const a = addOns.find((x) => x.id === next.id);
    setDraftText(a?.name ?? ''); setDraftPrice(a && a.price > 0 ? a.price.toFixed(2) : '');
  };
  const commitComposer = () => {
    const list = applyComposer(addOns);
    lightHaptic();
    if (list !== addOns) { setAddOns(list); setAddOnsChanged(true); }
    setComposer(null); setDraftText(''); setDraftPrice('');
  };
  const save = () => {
    if (!canSave) return;
    lightHaptic();
    // An add-on typed but not yet added is added with it.
    const finalAddOns = applyComposer(addOns);
    if (isEdit && liveItem) {
      // The line's own total and quantity are only worked out again when one of those two fields was changed:
      // the unit price shown is rounded (three tacos for 10.00 read 3.33), so saving a rename through
      // it lost a cent, and a quantity that isn't a whole number (1.5 lb) came back as 1.
      const own = liveItem.price - extrasTotal(liveItem);
      updateItem(liveItem.id, name.trim(), (amountChanged ? total : own) + extrasTotal(liveItem), amountChanged ? parsedQty : liveItem.quantity);
      setItemDetails(liveItem.id, '', finalAddOns);
    } else addItemWithDetails(name.trim(), total, parsedQty, undefined, finalAddOns.map((a) => ({ name: a.name, price: a.price })));
    close();
  };
  const combine = () => {
    if (!editItem || !target) return;
    lightHaptic();
    undoable(() => combineItems(editItem.id, target.id));
  };

  // The line as it will read once combined: the item chosen, with this one added to its details. Until one
  // is chosen, this item as it stands.
  const preview = target
    ? { name: target.name, quantity: target.quantity, price: target.price + (liveItem?.price ?? 0) }
    : { name: liveItem?.name ?? '', quantity: liveItem?.quantity ?? 1, price: liveItem?.price ?? 0 };
  const previewLabels = target && liveItem
    ? [...itemDetailLabels(target), extraLabel({ ...liveItem, price: liveItem.price - extrasTotal(liveItem) }),
       ...itemDetailLabels({ ...liveItem, modifiers: [] })]
    : liveItem ? itemDetailLabels(liveItem) : [];
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });
  const canJoin = isEdit && targets.length > 0;

  return (
    <Modal visible transparent animationType="none" onRequestClose={close}>
      <ModalBackdrop style={s.backdrop} onPress={() => {}} lift={false}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close}>
          <Animated.View style={[StyleSheet.absoluteFill, s.dim, { opacity: enter }]} />
        </Pressable>
        <Animated.View style={[s.column, { transform: [{ translateY: rise }] }]} pointerEvents="box-none">
          <View style={[sheetCardStyle, { paddingBottom: sheetBottomPad(overlap, insets.bottom), maxHeight: win.height - insets.top - Spacing.md }]}>
            <ModalHeaderRow title={<Text style={modalTitleStyle} numberOfLines={1}>{isEdit ? 'Edit item' : 'Add item'}</Text>} onClose={close} />
            <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
              contentContainerStyle={s.body}>
              {/* The name, quantity and price stay while choosing what to add it to. */}
              {/* The add-ons sit right under the name, with no label of their own. */}
              <View style={{ gap: 10 }}>
                <Input placeholder="Item name" placeholderTextColor={C.textDim} value={name} onChangeText={setName}
                  autoFocus={!isEdit} />
                {mode === 'own' && (
                  <DetailChips
                    addOns={addOns} composer={composer}
                    draftText={draftText} draftPrice={draftPrice} onDraftText={setDraftText} onDraftPrice={setDraftPrice}
                    onOpen={openComposer} onCommit={commitComposer} onCancel={() => setComposer(null)}
                    onAddOns={(list) => { setAddOns(list); setAddOnsChanged(true); }} />
                )}
              </View>
              {!composer && <>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <FieldLabel>QTY</FieldLabel>
                  <Input value={qty} onChangeText={(v) => setQty(sanitizeNumberInput(v))} keyboardType="number-pad"
                    placeholder="1" placeholderTextColor={C.textDim} />
                </View>
                <View style={{ flex: 2 }}>
                  <FieldLabel>UNIT PRICE</FieldLabel>
                  <PriceInput value={unitPrice} onChangeText={setUnitPrice} />
                </View>
              </View>
              {parsedQty > 1 && parsedUnit > 0 && <Text style={s.subtotal}>Total: {fmt(total)}</Text>}
              </>}

              {composer ? null : mode === 'own' ? (
                <>
                  {/* A sub-option sits over the buttons, never in line with them. */}
                  {canJoin && (
                    <PressBtn onPress={() => { lightHaptic(); setMode('part'); }} activeOpacity={0.7} noShadow hitSlop={8} style={s.subOption}>
                      <Text style={s.toggleText}>PART OF ANOTHER ITEM?</Text>
                    </PressBtn>
                  )}
                  <View style={s.btns}>
                    <Button variant="secondary" size="small" label="Cancel" onPress={close} />
                    <Button variant="primary" size="small" label={isEdit ? 'Save' : 'Add'} onPress={save} disabled={!canSave} />
                  </View>
                </>
              ) : (
                <>
                  <FieldLabel style={s.tightLabel}>WHAT IT WILL LOOK LIKE</FieldLabel>
                  <View style={s.row}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={s.rowName} numberOfLines={1}>{preview.name}</Text>
                        <Text style={s.rowQty}>×{preview.quantity}</Text>
                        <Text style={s.rowPrice}>{fmt(preview.price)}</Text>
                      </View>
                      {previewLabels.length > 0 && <Text style={s.rowDetails} numberOfLines={2}>{previewLabels.join(', ')}</Text>}
                    </View>
                  </View>
                  <FieldLabel style={s.tightLabel}>ADD IT TO…</FieldLabel>
                  <ScrollView style={{ maxHeight: 220 }} showsVerticalScrollIndicator={false}>
                    {targets.map((t) => {
                      const on = t.id === targetId;
                      return (
                        <OptionRow key={t.id} selected={on} onPress={() => setTargetId(t.id)}>
                          <View style={s.optionLine}>
                            <Text style={s.rowName} numberOfLines={1}>{t.name}</Text>
                            <Text style={s.rowPrice}>{fmt(t.price)}</Text>
                          </View>
                        </OptionRow>
                      );
                    })}
                  </ScrollView>
                  <PressBtn onPress={() => { lightHaptic(); setMode('own'); }} activeOpacity={0.7} noShadow hitSlop={8} style={s.subOption}>
                    <Text style={s.toggleText}>KEEP AS ITS OWN ITEM</Text>
                  </PressBtn>
                  <View style={s.btns}>
                    <Button variant="primary" size="small" label="Combine" onPress={combine} disabled={!target} />
                  </View>
                </>
              )}
            </KeyboardAwareScrollView>
          </View>
        </Animated.View>
      </ModalBackdrop>
    </Modal>
  );
}

/**
 * What an item carries besides its name and price: add-ons, all one kind of dotted chip — a free one is just its words, a
 * priced one has what it adds in a small chip inside. Tap to change and × to take off (with Undo); "+ Add on" opens the form.
 * Lives inside the pop-up's backdrop so its Undo chip shows over the sheet.
 */
function DetailChips({ addOns, composer, draftText, draftPrice, onDraftText, onDraftPrice, onOpen, onCommit, onCancel, onAddOns }: {
  addOns: ReceiptItem[];
  composer: null | { id?: string };
  draftText: string; draftPrice: string; onDraftText: (v: string) => void; onDraftPrice: (v: string) => void;
  onOpen: (c: NonNullable<typeof composer>) => void; onCommit: () => void; onCancel: () => void;
  onAddOns: (list: ReceiptItem[]) => void;
}) {
  const showToast = useSheetToast();
  const undoable = (undo: () => void) => showToast({ action: { label: 'Undo', onPress: () => { lightHaptic(); undo(); } } });
  const removeAddOn = (id: string) => { const before = addOns; onAddOns(addOns.filter((a) => a.id !== id)); undoable(() => onAddOns(before)); };
  // Tapping away from the form, still inside the pop-up, drops what's typed like Cancel. Moving between its own two
  // fields, or touching its buttons, isn't away: a touch inside it is noted, and a focus that lands again cancels the wait.
  const touchedAt = useRef(0);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  const focusIn = () => clearTimeout(leaveTimer.current);
  const focusOut = () => {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => { if (Date.now() - touchedAt.current > 600) onCancel(); }, 250);
  };
  const noteTouch = () => { touchedAt.current = Date.now(); return false; };
  // The add-on being added or changed: typed into in its own chip, where it sits in the row.
  const editor = composer && (
    <View key={composer.id ?? 'new'} style={s.editorWrap} onStartShouldSetResponderCapture={noteTouch}>
      <EditableChip text={draftText} price={draftPrice} onText={onDraftText} onPrice={onDraftPrice} placeholder="e.g. extra egg"
        onFocus={focusIn} onBlur={focusOut} onSubmit={() => { if (draftText.trim()) onCommit(); }} />
    </View>
  );
  return (
    <View style={{ gap: 10 }}>
      <View style={s.chipRow}>
        {addOns.map((a) => composer?.id === a.id ? editor : (
          <RemovableChip key={a.id} dashed
            label={`${a.quantity > 1 ? `${a.quantity}× ` : ''}${a.name}`}
            badge={a.price > 0.005 ? `+${fmt(a.price)}` : undefined}
            onPress={() => onOpen({ id: a.id })} onRemove={() => removeAddOn(a.id)} />
        ))}
        {composer && !composer.id && editor}
        {!composer && <DottedChip label="Add on" icon={(pressed) => <PlusButton color={C.textSub} pressed={pressed} />} onPress={() => onOpen({})} />}
      </View>
      {composer && (
        <View style={{ marginTop: 4 }} onStartShouldSetResponderCapture={noteTouch}>
          <View style={s.btns}>
            <Button variant="secondary" size="small" label="Cancel" onPress={onCancel} />
            <Button variant="primary" size="small" label={composer.id ? 'Save' : 'Add'} onPress={onCommit} disabled={!draftText.trim()} />
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: 'rgba(0,0,0,0.45)' },
  column: { width: '100%' },
  body: { gap: Spacing.section },
  // The sheet's gap plus the label's own bottom margin is more than a line item's label leaves: take it back to 6.
  tightLabel: { marginBottom: -6 },

  // A definite full width: growing into the rest of a wrapped line made the new chip's row stretch tall.
  editorWrap: { width: '100%' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  subtotal: { color: C.textSub, fontSize: 13, textAlign: 'right', fontFamily: 'Poppins_400Regular' },
  btns: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10 },
  subOption: { alignSelf: 'flex-start', marginBottom: -Spacing.md },
  toggleText: { ...Type.fieldLabel, color: C.textSub },

  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, backgroundColor: C.card, borderRadius: Radius.sm },
  optionLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  rowName: { flex: 1, color: C.text, ...Type.lineItem },
  rowQty: { color: C.textDim, ...Type.pillLabel },
  rowPrice: { color: C.text, ...Type.cardTitle, minWidth: 52, textAlign: 'right' },
  rowDetails: { color: C.textDim, ...Type.caption, marginTop: 3 },
});
