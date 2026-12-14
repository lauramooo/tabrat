import { useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressBtn } from '@/components/PressBtn';
import {
  Button, FieldLabel, useShowToast, Input, KeyboardAwareScrollView, OptionRow,
  ModalBackdrop, ModalHeaderRow, modalTitleStyle, sheetBottomPad, sheetCardStyle, useSheetRise,
  PriceInput,
} from '@/components/design';
import { Text, TextInput } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { InputMetrics, Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt, sanitizeNumberInput, parseAmount } from '@/utils/calculator';
import { extrasTotal, itemDetailLabels } from '@/utils/items';
import { lightHaptic } from '@/utils/haptics';
import { useKeyboardOverlap } from '@/utils/keyboard';
import type { ReceiptItem } from '@/types';

// Price fields edit the item's own price only; anything added to it (extras) is listed separately
// and its price is added back on save.
const baseUnitPrice = (item: ReceiptItem) =>
  (item.price - extrasTotal(item)) / (item.quantity > 0 ? item.quantity : 1);

/**
 * A line item, added or opened again to change: a sheet rising from the bottom, set like the Add expense
 * one. Editing, it can be flipped to "Part of another" — a list of the bill's other items to fold this
 * one into, the one right above it chosen first — for a modifier or side that was printed on its own line.
 * Mount it to open it; it drops away and calls `onClose` when it's done.
 */
export function ItemSheet({ editItem, onClose }: { editItem: ReceiptItem | null; onClose: () => void }) {
  const { items, addItemWithDetails, updateItem, combineItems, separateExtra } = useSplitStore();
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
  const extras = liveItem?.extras ?? [];
  const targets = editItem ? items.filter((i) => i.id !== editItem.id) : [];

  const [mode, setMode] = useState<'own' | 'part'>('own');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [name, setName] = useState(editItem?.name ?? '');
  const [qty, setQty] = useState(editItem ? String(editItem.quantity || 1) : '1');
  const [unitPrice, setUnitPrice] = useState(editItem ? baseUnitPrice(editItem).toFixed(2) : '');

  const parsedQty = Math.max(1, parseInt(qty) || 1);
  const parsedUnit = parseAmount(unitPrice) || 0;
  const total = parsedQty * parsedUnit;
  const target = targets.find((t) => t.id === targetId) ?? null;

  // $0 is valid — receipts print free items (water, refills) that still need to be assignable.
  const changed = !isEdit || name !== editItem!.name || qty !== String(editItem!.quantity || 1) || unitPrice !== baseUnitPrice(editItem!).toFixed(2);
  const canSave = !!name.trim() && parsedUnit >= 0 && changed;
  const undoable = (change: () => void) => {
    const before = useSplitStore.getState().items;
    change();
    showToast({ action: { label: 'Undo', onPress: () => { lightHaptic(); useSplitStore.setState({ items: before }); } } });
    close();
  };
  const save = () => {
    if (!canSave) return;
    lightHaptic();
    if (isEdit && liveItem) updateItem(liveItem.id, name.trim(), total + extrasTotal(liveItem), parsedQty);
    else addItemWithDetails(name.trim(), total, parsedQty);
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
    ? [...itemDetailLabels(target), liveItem.quantity > 1 ? `${liveItem.quantity}× ${liveItem.name}` : liveItem.name,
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
              <Input placeholder="Item name" placeholderTextColor={C.textDim} value={name} onChangeText={setName}
                autoFocus={!isEdit} />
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

              {mode === 'own' ? (
                <>
                  {extras.length > 0 && (
                    <View style={{ gap: 6 }}>
                      <FieldLabel>ADDED TO THIS ITEM</FieldLabel>
                      {extras.map((e) => (
                        <View key={e.id} style={s.row}>
                          <Text style={s.rowName} numberOfLines={1}>{e.quantity > 1 ? `${e.quantity}× ${e.name}` : e.name}</Text>
                          <Text style={s.rowPrice}>+{fmt(e.price)}</Text>
                          <Button variant="secondary" size="small" label="Separate"
                            onPress={() => { lightHaptic(); undoable(() => separateExtra(liveItem!.id, e.id)); }} />
                        </View>
                      ))}
                    </View>
                  )}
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

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: 'rgba(0,0,0,0.45)' },
  column: { width: '100%' },
  body: { gap: Spacing.section },
  // The sheet's gap plus the label's own bottom margin is more than a line item's label leaves: take it back to 6.
  tightLabel: { marginBottom: -6 },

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
