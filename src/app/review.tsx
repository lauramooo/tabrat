import { ActionPill } from '@/components/ActionPill';
import { PressBtn } from '@/components/PressBtn';
import { MegaphoneIcon, PencilIcon, PlusCircleIcon, RatIcon, ReorderIcon, TrashIcon } from '@/components/FigmaIcons';
import { useRouter } from 'expo-router';
import { ScaleDecorator, NestableDraggableFlatList, NestableScrollContainer } from 'react-native-draggable-flatlist';
import { useRef, useState } from 'react';
import { Platform, ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AddRowButton, Button, CenteredModal, FieldLabel, Input, KeyboardAwareScrollView, NoticeCard, PaymentMethodChooser, TotalsRow, TotalsTotal } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { InputMetrics, Radius, Spacing } from '@/constants/spacing';
import { BillHeader, BillSwipe, FlowSteps } from '@/components/FlowSteps';
import { useSplitStore } from '@/store/useSplitStore';
import { chargeLabel, chargesTotal, fmt, isServiceCharge, rateAndAmount, rateOf, sanitizeNumberInput, serviceCharge, serviceChargeName } from '@/utils/calculator';
import { extrasTotal, itemDetailLabels } from '@/utils/items';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import type { ExtraCharge, ReceiptItem } from '@/types';
import { Text, TextInput } from '@/components/design/Text';

type ItemData = ReceiptItem;


// -- Item row ------------------------------------------------------------------

// react-native-draggable-flatlist calls findNodeHandle, which react-native-web doesn't support
// (it throws as soon as the list lays out). Web gets a plain list without drag-to-reorder; native
// keeps the draggable one.
const IS_WEB = Platform.OS === 'web';
const ScrollContainer = IS_WEB ? ScrollView : NestableScrollContainer;

function RowDecorator({ children }: { children: React.ReactNode }) {
  return IS_WEB ? <>{children}</> : <ScaleDecorator activeScale={1}>{children}</ScaleDecorator>;
}

function ItemRow({ item, onEdit, drag, isActive }: {
  item: ItemData; onEdit: (i: ItemData) => void; drag: () => void; isActive: boolean;
}) {
  const { removeItem } = useSplitStore();
  const swipeRef = useRef<Swipeable>(null);
  return (
    <RowDecorator>
      <Swipeable
        ref={swipeRef}
        overshootRight={false}
        enabled={!isActive}
        // Swipeable only constrains itself to horizontal movement (activeOffsetX) — without also
        // telling it to fail fast on vertical movement, it can hang onto the touch briefly on iOS
        // before handing off to the parent scroll view, which is exactly what blocked scrolling
        // when a drag started on top of a row.
        failOffsetY={[-10, 10]}
        renderRightActions={(progress) => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <ActionPill
              progress={progress} iconNode={(c) => <PencilIcon color={c} size={15} />} label="Edit" color={C.pillInfo}
              onPress={() => { lightHaptic(); swipeRef.current?.close(); onEdit(item); }}
            />
            <ActionPill
              progress={progress} iconNode={(c) => <TrashIcon color={c} size={15} />} label="Delete" color={C.error}
              onPress={() => { lightHaptic(); swipeRef.current?.close(); removeItem(item.id); }}
            />
          </View>
        )}
      >
        <View style={[s.itemRow, isActive && s.itemRowDragging]}>
          <PressBtn onLongPress={drag} delayLongPress={150} hitSlop={8} activeOpacity={0.4} noShadow>
            <ReorderIcon color={C.textDim} size={14} />
          </PressBtn>
          <PressBtn
            style={{ flex: 1 }}
            onPress={() => { lightHaptic(); onEdit(item); }}
            activeOpacity={0.6}
            noShadow
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={s.itemName} numberOfLines={1}>{item.name}</Text>
              <Text style={s.itemQty}>×{item.quantity}</Text>
              <Text style={s.itemPrice}>{fmt(item.price)}</Text>
            </View>
            {itemDetailLabels(item).length > 0 && (
              <Text style={s.itemModifiers} numberOfLines={2}>{itemDetailLabels(item).join(', ')}</Text>
            )}
          </PressBtn>
        </View>
      </Swipeable>
    </RowDecorator>
  );
}

// -- Charge lines --------------------------------------------------------------

/**
 * One line of the charges list under the items: what it is on the left, what it comes to on the
 * right — the rate it works out at in grey, then the money, then the pencil that opens it. Set
 * exactly like a line item, down to the column the figure sits in, because that's what it is:
 * another line of the same bill, which happens to be printed under the total rather than above it.
 *
 * Every one of them is set in a pop-up rather than typed in place: a rate and an amount are two
 * ways of saying one figure, and a bill with tax, a service charge and a discount on it had six
 * boxes standing open under the items, which made the bottom of the page longer than the bill.
 */
function ChargeLine({ label, chip, pct, amount, credit, onPress }: {
  label: string;
  /** A word about the charge that isn't on the receipt — "Included" on a service charge. */
  chip?: string;
  /** The rate it works out at, or '' when there's no subtotal to measure it against. */
  pct: string;
  amount: number;
  /** Money coming off the bill: shown in the success colour, as a minus. */
  credit?: boolean;
  onPress: () => void;
}) {
  return (
    <PressBtn style={s.chargeLine} onPress={() => { lightHaptic(); onPress(); }} activeOpacity={0.6} noShadow>
      {/* The name and anything said about it travel together, so the chip sits against the word
          it qualifies rather than out by the figures. */}
      <View style={s.chargeNameGroup}>
        <Text style={s.chargeName} numberOfLines={1}>{label}</Text>
        {!!chip && <View style={s.chargeChip}><Text style={s.chargeChipText}>{chip}</Text></View>}
      </View>
      {!!pct && <Text style={s.itemQty}>{pct}</Text>}
      <Text style={[s.itemPrice, credit && { color: C.success }]}>
        {credit ? `−${fmt(amount)}` : fmt(amount)}
      </Text>
      <PencilIcon color={C.textDim} size={14} />
    </PressBtn>
  );
}

/**
 * A line of the list that's answered on the spot rather than opened: the name, then whatever says
 * how the figure was arrived at — the rate it comes to, or the percentages to tap — and then the
 * box the figure itself goes in. Tax, the service charge and the tip all work this way, so all
 * three are this component, and what sits in the middle of them shares one column.
 *
 * They're typed in place because each is one figure with one name: there's nothing to open a
 * pop-up for. A charge added by hand still opens one — it has a name and a sign to set as well.
 */
function FieldLine({ label, chip, middle, value, onChange, style }: {
  label: string;
  /** A word about the figure that isn't on the receipt — "Included" on a service charge. */
  chip?: string;
  /** What sits between the name and the box, right-aligned against it. */
  middle?: React.ReactNode;
  /** The figure in dollars, as typed. */
  value: string;
  onChange: (text: string) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[s.chargeLine, style]}>
      <View style={s.chargeNameGroup}>
        <Text style={s.chargeName} numberOfLines={1}>{label}</Text>
        {!!chip && <View style={s.chargeChip}><Text style={s.chargeChipText}>{chip}</Text></View>}
      </View>
      {/* The middle sits at the box end of what's left — so a rate on one line lands under the
          last percentage on the other. */}
      <View style={s.ttPresetRow}>{middle}</View>
      <View style={[s.tipBox, focused && s.inputBoxFocused]}>
        <Text style={s.modalPriceDollar}>$</Text>
        <TextInput
          style={[s.tipInput, { outlineWidth: 0 } as any]}
          value={value} onChangeText={onChange} keyboardType="decimal-pad"
          placeholder="0.00" placeholderTextColor={C.textDim}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        />
      </View>
    </View>
  );
}

// -- Inline add row ------------------------------------------------------------

function InlineAddRow({ onAdd }: { onAdd: (name: string, price: number, qty: number) => void }) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [focused, setFocused] = useState(false);
  const canAdd = name.trim().length > 0 && parseFloat(price) > 0;

  const submit = () => {
    if (!canAdd) return;
    lightHaptic();
    onAdd(name.trim(), parseFloat(price) * (parseInt(qty) || 1), parseInt(qty) || 1);
    setName(''); setQty('1'); setPrice('');
  };

  return (
    <View style={[s.addRow, focused && s.addRowFocused]}>
      <TextInput
        style={[s.addNameInput, { outlineWidth: 0 } as any]}
        placeholder="Item name"
        placeholderTextColor={C.textDim}
        value={name}
        onChangeText={setName}
        returnKeyType="next"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      />
      <Text style={s.addSep}>·</Text>
      <TextInput
        style={[s.addQtyInput, { outlineWidth: 0 } as any]}
        value={qty}
        onChangeText={(v) => setQty(sanitizeNumberInput(v))}
        keyboardType="number-pad"
        selectTextOnFocus
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      />
      <Text style={s.addSep}>$</Text>
      <TextInput
        style={[s.addPriceInput, { outlineWidth: 0 } as any]}
        value={price}
        onChangeText={(v) => setPrice(sanitizeNumberInput(v))}
        keyboardType="decimal-pad"
        placeholder="0.00"
        placeholderTextColor={C.textDim}
        onSubmitEditing={submit}
        returnKeyType="done"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      />
      <PressBtn
        style={[s.addPlusBtn, canAdd && s.addPlusBtnActive]}
        onPress={submit}
        disabled={!canAdd}
        activeOpacity={0.7}
      >
        <PlusCircleIcon color={canAdd ? '#fff' : C.textDim} size={18} />
      </PressBtn>
    </View>
  );
}

// -- Item modal ----------------------------------------------------------------

// Price fields edit the item's own price only; anything added to it (extras) is listed separately
// below and its price is added back on save.
const baseUnitPrice = (item: ItemData) =>
  (item.price - extrasTotal(item)) / (item.quantity > 0 ? item.quantity : 1);

function ItemModal({ visible, editItem, onClose }: { visible: boolean; editItem: ItemData | null; onClose: () => void }) {
  const { items, addItemWithDetails, updateItem, combineItems, separateExtra } = useSplitStore();
  const isEdit = !!editItem;
  // Read the live item, not the snapshot it was opened with — separating an extra changes it.
  const liveItem = editItem ? items.find((i) => i.id === editItem.id) ?? editItem : null;
  const extras = liveItem?.extras ?? [];
  const [combining, setCombining] = useState(false);
  const combineTargets = editItem ? items.filter((i) => i.id !== editItem.id) : [];
  const [name, setName] = useState(editItem?.name ?? '');
  const [qty, setQty] = useState(editItem ? String(editItem.quantity || 1) : '1');
  const [unitPrice, setUnitPrice] = useState(editItem ? baseUnitPrice(editItem).toFixed(2) : '');
  const [focused, setFocused] = useState<string | null>(null);

  const prevKey = useRef<string | null>(null);
  const key = visible ? (editItem ? editItem.id : 'new') : null;
  if (visible && prevKey.current !== key) {
    prevKey.current = key;
    setCombining(false);
    if (editItem) {
      setName(editItem.name);
      setQty(String(editItem.quantity || 1));
      setUnitPrice(baseUnitPrice(editItem).toFixed(2));
    } else { setName(''); setQty('1'); setUnitPrice(''); }
  } else if (!visible && prevKey.current !== null) {
    prevKey.current = null;
  }

  const parsedQty = Math.max(1, parseInt(qty) || 1);
  const parsedUnit = parseFloat(unitPrice) || 0;
  const total = parsedQty * parsedUnit;

  // $0 is valid — receipts print free items (water, refills) that still need to be assignable.
  const submit = () => {
    if (!name.trim() || parsedUnit < 0) return;
    lightHaptic();
    if (isEdit && liveItem) updateItem(liveItem.id, name.trim(), total + extrasTotal(liveItem), parsedQty);
    else addItemWithDetails(name.trim(), total, parsedQty);
    onClose();
  };

  return (
    <CenteredModal visible={visible} onClose={onClose} maxWidth={400} radius={20} padding={24} title={<Text style={s.modalTitle}>{isEdit ? 'Edit item' : 'Add item'}</Text>}>
          <Input
            style={[s.modalInput, { outlineWidth: 0 } as any]}
            placeholder="Item name" placeholderTextColor={C.textDim} value={name} onChangeText={setName}
            autoFocus={!isEdit}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <FieldLabel>QTY</FieldLabel>
              <Input
                style={[s.modalInput, { outlineWidth: 0 } as any]}
                value={qty} onChangeText={(v) => setQty(sanitizeNumberInput(v))} keyboardType="number-pad" placeholder="1" placeholderTextColor={C.textDim}
              />
            </View>
            <View style={{ flex: 2 }}>
              <FieldLabel>UNIT PRICE</FieldLabel>
              <View style={[s.modalPriceBox, focused === 'price' && s.modalInputFocused]}>
                <Text style={s.modalPriceDollar}>$</Text>
                <TextInput
                  style={[s.modalPriceInput, { outlineWidth: 0 } as any]}
                  value={unitPrice} onChangeText={(v) => setUnitPrice(sanitizeNumberInput(v))} keyboardType="decimal-pad"
                  placeholder="0.00" placeholderTextColor={C.textDim}
                  onFocus={() => setFocused('price')} onBlur={() => setFocused(null)}
                />
              </View>
            </View>
          </View>
          {parsedQty > 1 && parsedUnit > 0 && <Text style={s.modalSubtotal}>Total: {fmt(total)}</Text>}
          <View style={s.modalBtns}>
            <Button
              variant="primary"
              size="small"
              label={isEdit ? 'Save' : 'Add'}
              onPress={submit}
              disabled={!name.trim() || parsedUnit < 0}
            />
          </View>
          {extras.length > 0 && (
            <View style={{ gap: 6 }}>
              <FieldLabel>ADDED TO THIS ITEM</FieldLabel>
              {extras.map((e) => (
                <View key={e.id} style={s.combineRow}>
                  <Text style={s.itemName} numberOfLines={1}>{e.quantity > 1 ? `${e.quantity}× ${e.name}` : e.name}</Text>
                  <Text style={s.itemPrice}>+{fmt(e.price)}</Text>
                  <Button
                    variant="secondary"
                    size="small"
                    label="Separate"
                    onPress={() => { lightHaptic(); separateExtra(liveItem!.id, e.id); }}
                  />
                </View>
              ))}
            </View>
          )}
          {isEdit && combineTargets.length > 0 && (
            combining ? (
              <View style={{ gap: 6 }}>
                <FieldLabel>{`ADD ${editItem?.name} TO…`}</FieldLabel>
                <ScrollView style={{ maxHeight: 220 }} contentContainerStyle={{ gap: 6 }}>
                  {combineTargets.map((t) => (
                    <PressBtn
                      key={t.id}
                      style={s.combineRow}
                      activeOpacity={0.6}
                      noShadow
                      onPress={() => { lightHaptic(); combineItems(editItem!.id, t.id); onClose(); }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={s.itemName} numberOfLines={1}>{t.name}</Text>
                        {itemDetailLabels(t).length > 0 && (
                          <Text style={s.itemModifiers} numberOfLines={2}>{itemDetailLabels(t).join(', ')}</Text>
                        )}
                      </View>
                      <Text style={s.itemPrice}>{fmt(t.price)}</Text>
                    </PressBtn>
                  ))}
                </ScrollView>
              </View>
            ) : (
              <Button variant="tertiary" size="small" label="Add to another item" onPress={() => { lightHaptic(); setCombining(true); }} />
            )
          )}
    </CenteredModal>
  );
}

// -- Charge modal ----------------------------------------------------------------

/**
 * A charge or discount, added or opened again to change. One pop-up for both, laid out like the
 * item one — the same fields side by side, the same Save — since a charge is a line of the bill
 * the same way an item is.
 */
function ChargeModal({ visible, subtotal, charge, onClose }: {
  visible: boolean; subtotal: number;
  /** The charge being opened, or null to add a new one. */
  charge?: ExtraCharge | null;
  onClose: () => void;
}) {
  const { addExtraChargeWithDetails, updateExtraCharge, removeExtraCharge } = useSplitStore();
  const [name, setName] = useState('');
  const [pct, setPct] = useState('');
  const [amount, setAmount] = useState('');
  const [focused, setFocused] = useState<'pct' | 'amount' | null>(null);
  // Which of the two this is, asked here rather than outside: the page has one way in, and the
  // answer changes nothing but this pop-up's own wording and the sign on what it adds. A charge
  // already on the bill keeps what it is — that was settled when it was added or read off paper.
  const [isDiscount, setIsDiscount] = useState(false);
  // A service charge is named by the app from the receipt's own wording, so its name isn't a
  // field here; everything else about it is edited like any other charge.
  const named = !!charge && isServiceCharge(charge);

  const prevVisible = useRef(false);
  if (visible && !prevVisible.current) {
    prevVisible.current = true;
    // Opened on a charge: its figures, said both ways, the way the bill has them.
    setName(charge && !named ? charge.name : '');
    setPct(charge ? rateOf(charge.amount, subtotal).replace('%', '') : '');
    setAmount(charge && charge.amount > 0 ? charge.amount.toFixed(2) : '');
    setIsDiscount(!!charge?.isDiscount);
  } else if (!visible && prevVisible.current) {
    prevVisible.current = false;
    setName(''); setPct(''); setAmount(''); setIsDiscount(false);
  }

  const parsedAmount = parseFloat(amount) || 0;

  const onPctChange = (raw: string) => {
    const v = sanitizeNumberInput(raw);
    setPct(v);
    const d = subtotal * (parseFloat(v) || 0) / 100;
    setAmount(d > 0 ? d.toFixed(2) : '');
  };
  const onAmountChange = (raw: string) => {
    const v = sanitizeNumberInput(raw);
    setAmount(v);
    const p = subtotal > 0 ? (parseFloat(v) || 0) / subtotal * 100 : 0;
    setPct(p > 0 ? p.toFixed(2) : '');
  };

  const submit = () => {
    if (parsedAmount <= 0) return;
    lightHaptic();
    const label = named ? charge!.name : name.trim() || (isDiscount ? 'Discount' : 'Charge');
    if (charge) updateExtraCharge(charge.id, label, parsedAmount);
    else addExtraChargeWithDetails(label, parsedAmount, isDiscount || undefined);
    onClose();
  };
  const remove = () => { lightHaptic(); removeExtraCharge(charge!.id); onClose(); };

  const title = charge
    ? (named ? chargeLabel(charge) : isDiscount ? 'Edit discount' : 'Edit charge')
    : isDiscount ? 'Add discount' : 'Add charge';

  return (
    <CenteredModal visible={visible} onClose={onClose} maxWidth={400} radius={20} padding={24} title={<Text style={s.modalTitle}>{title}</Text>}>
      {/* Set like PayModal's two tabs — the same pair of chips picking which of two things the
          sheet under them is about. Only when adding: what a charge already on the bill is was
          settled when it was added, or printed on the receipt it was read from. */}
      {!charge && (
        <View style={s.modalTabs}>
          <Button variant="filter" size="small" active={!isDiscount} label="Charge"
            onPress={() => { lightHaptic(); setIsDiscount(false); }} />
          <Button variant="filter" size="small" active={isDiscount} label="Discount"
            onPress={() => { lightHaptic(); setIsDiscount(true); }} />
        </View>
      )}
      {!named && (
        <Input
          style={[s.modalInput, { outlineWidth: 0 } as any]}
          placeholder={isDiscount ? 'Discount' : 'Charge'} placeholderTextColor={C.textDim} value={name} onChangeText={setName}
          autoFocus={!charge}
        />
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <FieldLabel>PERCENT</FieldLabel>
          <View style={[s.modalPriceBox, focused === 'pct' && s.modalInputFocused]}>
            <Text style={s.modalPriceDollar}>%</Text>
            <TextInput
              style={[s.modalPriceInput, { outlineWidth: 0 } as any]}
              value={pct} onChangeText={onPctChange} keyboardType="decimal-pad"
              placeholder="0" placeholderTextColor={C.textDim}
              onFocus={() => setFocused('pct')} onBlur={() => setFocused(null)}
            />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <FieldLabel>AMOUNT</FieldLabel>
          <View style={[s.modalPriceBox, focused === 'amount' && s.modalInputFocused]}>
            <Text style={s.modalPriceDollar}>{isDiscount ? '-$' : '$'}</Text>
            <TextInput
              style={[s.modalPriceInput, { outlineWidth: 0 } as any]}
              value={amount} onChangeText={onAmountChange} keyboardType="decimal-pad"
              placeholder="0.00" placeholderTextColor={C.textDim}
              onFocus={() => setFocused('amount')} onBlur={() => setFocused(null)}
            />
          </View>
        </View>
      </View>
      {/* Taking a charge off the bill is the other thing you open one for, so it's here rather
          than behind a swipe on a line that's only two words wide — in the same right-hand
          corner every pop-up in the app keeps its buttons, Save last. */}
      <View style={s.modalBtns}>
        {!!charge && <Button variant="destructive" size="small" label="Remove" onPress={remove} />}
        <Button variant="primary" size="small" label={charge ? 'Save' : 'Add'} onPress={submit} disabled={parsedAmount <= 0} />
      </View>
    </CenteredModal>
  );
}

// -- Tip ---------------------------------------------------------------------------

/**
 * The round percentage buttons in the middle of the tip line. Only the one in force is filled —
 * the rest are the figure alone, so they read as a set of options rather than four buttons sat
 * in a line. They go straight into `FieldLine`'s middle, which is the row they sit in.
 */
function TipPresets({ pcts, active, onPick }: { pcts: number[]; active: number; onPick: (pct: number) => void }) {
  return (
    <>
      {pcts.map((pct) => (
        <PressBtn key={pct} style={[s.ttPreset, active === pct && s.ttPresetActive]} onPress={() => onPick(pct)}>
          <Text style={[s.ttPresetText, active === pct && s.ttPresetTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{pct}%</Text>
        </PressBtn>
      ))}
    </>
  );
}

const TIP_PRESETS = [15, 18, 20, 22];

// -- Main screen ---------------------------------------------------------------

export default function ReviewScreen() {
  const router = useRouter();
  const {
    items, tax, tip, extraCharges, subtotal: printedSubtotal, currency,
    setTax, setTip, updateExtraCharge, addItemWithDetails, setItemOrder, setPaymentMethod, paymentAsked, markPaymentAsked,
  } = useSplitStore();

  // Tax / Tip
  const subtotal = items.reduce((s, i) => s + i.price, 0);
  // `printedSubtotal` is the subtotal read off the scanned receipt (0 for manual entry). If the
  // items don't add up to it, an item was missed or misread — say so rather than let a quietly
  // wrong split through. Clears itself once the user fixes the items.
  const itemsMismatch = printedSubtotal > 0 && Math.abs(subtotal - printedSubtotal) >= 0.01;
  // Both are held as they're typed, not as numbers, so a half-finished figure ("12.") stays on
  // screen the way it was entered.
  const [taxText, setTaxText] = useState(tax > 0 ? tax.toFixed(2) : '');
  const [tipText, setTipText] = useState(tip > 0 ? tip.toFixed(2) : '');
  const [serviceText, setServiceText] = useState(() => {
    const c = serviceCharge(extraCharges);
    return c && c.amount > 0 ? c.amount.toFixed(2) : '';
  });
  const parsedTax = parseFloat(taxText) || 0;
  const parsedTip = parseFloat(tipText) || 0;
  const extraTotal = chargesTotal(extraCharges);
  const total = subtotal + parsedTax + parsedTip + extraTotal;
  // A service charge is the tip under another name, so it takes the tip line's place below rather
  // than sitting with the other charges. The card surcharge is driven by the Paying-with chooser,
  // not edited as a charge of its own.
  const service = serviceCharge(extraCharges);
  const ownCharges = extraCharges.filter((c) => !c.cardOnly && c.id !== service?.id);
  const baseTotal = subtotal + parsedTax + parsedTip + chargesTotal(extraCharges.filter((c) => !c.cardOnly));
  // Both are committed as they're typed, not held until "Add rats" — a figure shouldn't be lost
  // by swiping to the next tab instead of tapping through.
  const onTaxChange = (raw: string) => {
    const v = sanitizeNumberInput(raw);
    setTaxText(v); setTax(parseFloat(v) || 0);
  };
  const saveTip = (text: string) => { setTipText(text); setTip(parseFloat(text) || 0); };
  const onTipChange = (raw: string) => saveTip(sanitizeNumberInput(raw));
  // The service charge is typed on its line too: it's one figure under one name the receipt
  // printed, so there's nothing in a pop-up for it that the line can't hold. Its name stays the
  // receipt's own — that's what makes the figure checkable against the paper.
  const onServiceChange = (raw: string) => {
    const v = sanitizeNumberInput(raw);
    setServiceText(v);
    if (service) updateExtraCharge(service.id, service.name, parseFloat(v) || 0);
  };
  // The quick percentages on the tip line: tapping the one already in force clears it.
  const activeTipPct = subtotal > 0 && parsedTip > 0 ? Math.round((parsedTip / subtotal) * 100) : 0;
  const pickTipPreset = (pct: number) => {
    lightHaptic();
    saveTip(activeTipPct === pct ? '' : (subtotal * pct / 100).toFixed(2));
  };

  // Modals
  const [itemModalVisible, setItemModalVisible] = useState(false);
  const [editItem, setEditItem] = useState<ItemData | null>(null);
  // Shut, adding a new charge, or opened on one of the bill's own.
  const [chargeModal, setChargeModal] = useState<{ charge: ExtraCharge | null } | null>(null);
  // The service-charge notice is news once; waving it away leaves the bill alone.
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openEdit = (item: ItemData) => { setEditItem(item); setItemModalVisible(true); };

  const handleNext = () => {
    if (items.length === 0) { setError('Add at least one item to continue.'); return; }
    setError(null);
    mediumHaptic();
    router.replace('/people');
  };

  // The charges list, in the order the bill is read: what's owed on it, then what the restaurant
  // added, then what's being left on top. No rules between them: it's one short block, and a
  // line between every two of four entries draws more attention to the gaps than to what's in them.
  const chargeLines: { key: string; node: React.ReactNode }[] = [
    {
      key: 'tax',
      // The rate it works out at, in the percentages' own column and their own grey — it's read
      // off the figure beside it, not set, so it never reads as something to tap.
      node: (
        <FieldLine label="Tax" value={taxText} onChange={onTaxChange}
          middle={<Text style={s.fieldRate}>{rateOf(parsedTax, subtotal)}</Text>} />
      ),
    },
    ...ownCharges.map((c) => ({
      key: c.id,
      node: (
        <ChargeLine label={chargeLabel(c)} pct={rateOf(c.amount, subtotal)} amount={c.amount}
          credit={c.isDiscount} onPress={() => setChargeModal({ charge: c })} />
      ),
    })),
  ];
  // The one thing about a service charge that isn't on the receipt: that it's in the total
  // already, so nothing below adds it a second time.
  if (service) {
    chargeLines.push({
      key: service.id,
      node: (
        <FieldLine label={chargeLabel(service)} chip="Included" value={serviceText} onChange={onServiceChange}
          style={s.fieldGap} middle={<Text style={s.fieldRate}>{rateOf(service.amount, subtotal)}</Text>} />
      ),
    });
  }
  // No tip line at all on a bill the restaurant has already charged service on: there the usual
  // answer is "nothing", and anyone who does want to leave more can add it as a charge, which is
  // what it is. A tip the receipt itself printed still shows, so it stays editable.
  if (!service || parsedTip > 0) {
    chargeLines.push({
      key: 'tip',
      // The percentages are only hidden on a bill that printed a tip of its own alongside a
      // service charge, where a row of them would read like more is expected on top of what's
      // been charged.
      node: (
        <FieldLine label={service ? 'Extra tip' : 'Tip'} value={tipText} onChange={onTipChange} style={s.fieldGap}
          middle={!service && <TipPresets pcts={TIP_PRESETS} active={activeTipPct} onPick={pickTipPreset} />} />
      ),
    });
  }
  chargeLines.push({
    key: 'add',
    node: (
      // Last, and the one thing here that isn't on the receipt at all: an empty dashed outline
      // the width of the page, saying there's room for something that isn't on the bill yet —
      // the same offer, in the same box, as the inline add-item row above the list.
      <AddRowButton label="Add a charge or discount" style={{ marginTop: CHARGES_GAP }}
        onPress={() => { lightHaptic(); setChargeModal({ charge: null }); }} />
    ),
  });

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <BillHeader />
      <FlowSteps active={0} />

      {/* -- Main scroll -- */}
      <BillSwipe active={0}>
      <View style={{ flex: 1 }}>
        <KeyboardAwareScrollView component={ScrollContainer} style={s.scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">

          {/* What the bill already covers, before anything on it is read — in the receipt's own
              word for it, since "gratuity" and "service charge" are the same thing to everyone
              except the person holding their own receipt. Said once, here, so no label further
              down has to carry it; dismissable, because it's news exactly once. */}
          {!!service && !noticeDismissed && (
            <NoticeCard
              style={s.serviceNotice}
              icon={<MegaphoneIcon size={18} color={C.text} filled fillColor={C.yellow} />}
              text={`${serviceChargeName(service)} of ${rateAndAmount(service.amount, subtotal, currency)} included`}
              onDismiss={() => { lightHaptic(); setNoticeDismissed(true); }}
            />
          )}

          {/* Which total of the receipt's two this bill is being read as — over the items, because
              it changes every figure under it. */}
          <PaymentMethodChooser charges={extraCharges} baseTotal={baseTotal} currency={currency}
            ask={!paymentAsked} onAsked={markPaymentAsked} onChange={setPaymentMethod} style={s.paymentBlock} />

          {/* Line items */}
          <Text style={s.sectionLabel}>LINE ITEMS</Text>
          <View style={s.itemList}>
            {IS_WEB ? items.map((item) => (
              <ItemRow key={item.id} item={item} onEdit={openEdit} drag={() => {}} isActive={false} />
            )) : <NestableDraggableFlatList
              data={items}
              keyExtractor={(item) => item.id}
              onDragEnd={({ data }) => setItemOrder(data.map((i) => i.id))}
              renderItem={({ item, drag, isActive }) => (
                <ItemRow item={item} onEdit={openEdit} drag={drag} isActive={isActive} />
              )}
              // No activationDistance override — its internal drag-tracking pan gesture uses that
              // value as its own activation threshold for ANY vertical movement in the list, not
              // just while actually dragging a cell (drag only starts via the reorder handle's
              // long-press below). A low value made that gesture win the race against the parent
              // scroll view on every touch, which is exactly what was blocking normal scrolling.
              // The library's own default threshold is tuned to coexist with nested scrolling.
            />}
          </View>

          {/* Everything on top of the items — tax, whatever the receipt already charges, the tip,
              anything added here — as one list of lines, each opening in its own pop-up. Tax
              first, then the receipt's own charges, then the tip (or, where the restaurant has
              charged for service, that charge and the extra on top of it), and last the offer to
              add something the receipt didn't print. */}
          <View style={s.chargeList}>
            {chargeLines.map((line) => <View key={line.key}>{line.node}</View>)}
          </View>

          {/* Totals summary */}
          <View style={s.totalsSection}>
            {itemsMismatch && (
              <Text style={s.mismatchText}>
                Items add up to {fmt(subtotal)}, but the receipt says {fmt(printedSubtotal)}. Check for a missing or misread item.
              </Text>
            )}
            <TotalsRow label="Subtotal" amount={subtotal} />
            <TotalsRow label="Tax" amount={parsedTax} />
            {/* On a bill with a service charge the tip line is the extra on top of it, and there's
                nothing to say while that's nothing. */}
            {(!service || parsedTip > 0) && <TotalsRow label={service ? 'Extra tip' : 'Tip'} amount={parsedTip} />}
            {/* A charge that isn't being paid — the card surcharge on a bill settled in cash —
                isn't part of this bill, so it isn't listed at all. */}
            {extraCharges.filter((c) => !c.skipped).map((c) => (
              <TotalsRow key={c.id} label={chargeLabel(c)} amount={c.isDiscount ? -c.amount : c.amount} credit={c.isDiscount} />
            ))}
            <TotalsTotal amount={total} />
          </View>

          <View style={{ height: 8 }} />
        </KeyboardAwareScrollView>

        {error ? <Text style={s.errorText}>{error}</Text> : null}

        {/* -- Footer -- */}
        <View style={s.footer}>
          <Button
            variant="secondary"
            size="big"
            label="Add Item"
            icon={<PlusCircleIcon color={C.text} size={18} />}
            onPress={() => { lightHaptic(); setEditItem(null); setItemModalVisible(true); }}
            style={{ flex: 1 }}
          />
          {/* The rat's artboard is wide and short (18×13), so `sizeFor` — which scales on the
              longest edge — draws it shorter than a square-ish icon at the same `size`. Sized up
              until its height matches the Add Item plus beside it. */}
          <Button
            variant="primary"
            size="big"
            label="Add Rats"
            icon={<RatIcon color={C.text} size={24} />}
            onPress={handleNext}
            style={{ flex: 1 }}
          />
        </View>
      </View>
      </BillSwipe>

      <ItemModal visible={itemModalVisible} editItem={editItem} onClose={() => setItemModalVisible(false)} />
      <ChargeModal visible={chargeModal !== null} subtotal={subtotal} charge={chargeModal?.charge}
        onClose={() => setChargeModal(null)} />
    </SafeAreaView>
  );
}

// The tip's box and the percentages beside it: shorter than a standing form field, since this
// one sits inside a list row.
const TIP_FIELD_HEIGHT = 38;

// What's left between the charges list, the button under it and the totals below that.
const CHARGES_GAP = 28;

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },

  // Scroll
  scroll: { flex: 1 },
  content: { paddingHorizontal: Spacing.screen, paddingTop: 8, paddingBottom: 8, gap: 0 },

  sectionLabel: { color: C.textSub, ...Type.fieldLabel, marginBottom: 6 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  addItemBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: C.primaryDim },
  addItemBtnText: { ...Type.pillLabel, color: C.primary },
  addBtn: { borderColor: C.border, borderRadius: 8 },

  itemList: { gap: 6, paddingBottom: 2 },

  // Inline add row
  addRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1.5, borderColor: C.border, borderStyle: 'dashed',
    borderRadius: InputMetrics.radius, height: InputMetrics.height, paddingHorizontal: 14,
    backgroundColor: C.card,
  },
  addNameInput: { flex: 1, minWidth: 0, color: C.text, ...Type.bodySmall, padding: 0 },
  addSep: { color: C.textDim, ...Type.cardDesc },
  addQtyInput: { width: 28, color: C.text, ...Type.bodySmall, textAlign: 'center', padding: 0 },
  addPriceInput: { width: 52, color: C.text, ...Type.bodySmall, textAlign: 'right', padding: 0 },
  addPlusBtn: {
    width: 30, height: 30, borderRadius: 15,
    backgroundColor: C.border, justifyContent: 'center', alignItems: 'center',
  },
  addPlusBtnActive: { backgroundColor: C.primary },

  subLabel: { color: C.text, ...Type.pillLabel, marginTop: 10, marginBottom: 6 },

  // The charges list under the items: tax, the receipt's own charges, the tip. Lines rather than
  // cards — they're the tail of the bill, read down in one go, and a stack of boxes down there
  // competed with the items it's a footnote to. Inset by the same `Spacing.md` a line item's card
  // puts round its own contents, so the figures stand in roughly the item prices' column.
  chargeList: { marginTop: Spacing.sm },
  // Flush to the page on both sides: the names start where LINE ITEMS starts over the list, and
  // what ends each line — a figure, a pencil, a box — closes on the same edge as the cards.
  chargeLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 34 },
  // The typed lines stand off each other — tax, the service charge, the tip — rather than
  // stacking straight onto the line above: each is a box to fill in, not a figure to read down.
  fieldGap: { marginTop: Spacing.sm },
  chargeNameGroup: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  // What a charge is called is set exactly like LINE ITEMS over the items: these are the names of
  // parts of the bill, not entries in it — the figure beside each is the entry. Their rows sit
  // close together, since the whole block is one short list of what's already been charged.
  chargeName: { color: C.textSub, ...Type.fieldLabel, textTransform: 'uppercase', flexShrink: 1 },
  // Set like BalanceChip's settled pill — the same quiet word-in-a-pill, so a chip is one shape
  // app-wide however small the word in it.
  chargeChip: { borderRadius: Radius.pill, backgroundColor: C.card, paddingHorizontal: Spacing.sm, paddingVertical: 2 },
  chargeChipText: { ...Type.caption, color: C.textSub },
  // The box every typed figure on these lines goes in — tax's and tip's alike, so the two close
  // on one column. Wide enough for a bill's worth of money and no wider, since the percentages
  // beside it want the rest of the line; and shorter than a standing form field, because it sits
  // in a list row rather than under a label of its own.
  tipBox: {
    flexDirection: 'row', alignItems: 'center', gap: 4, width: 122,
    backgroundColor: C.card, borderRadius: InputMetrics.radius, height: TIP_FIELD_HEIGHT,
    borderWidth: 1.5, borderColor: 'transparent', paddingHorizontal: 10,
  },
  tipInput: { flex: 1, minWidth: 0, color: C.text, ...Type.bodySmall, padding: 0, textAlign: 'right' },
  // Same height as the $ box beside them, so the circles sit centered on its midline. Gathered at
  // the right-hand end of what's left, against the box they fill in rather than against the name:
  // they're a way of answering the field, so they belong with it.
  ttPresetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10, height: TIP_FIELD_HEIGHT, flexShrink: 1 },
  // Wide enough that the fill clears the figure on every side rather than sitting against it.
  // They shrink rather than overflow where the line is narrower than the four of them want.
  ttPreset: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent', flexShrink: 1 },
  ttPresetActive: { backgroundColor: C.yellow },
  // The same small capitals as TIP at the head of the line — the percentages are part of that
  // same label, not figures on the bill.
  ttPresetText: { color: C.textSub, ...Type.fieldLabel },
  ttPresetTextActive: { color: C.text },
  // A rate in that same column that isn't an option to tap — tax's or the service charge's,
  // worked out from the figure beside it. Dimmer than the percentages, so nothing about it
  // invites a tap, and held off the box by the same air a percentage has inside its circle.
  fieldRate: { color: C.textDim, ...Type.fieldLabel, paddingRight: Spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(0,0,0,0.07)' },
  emptyText: { color: C.textDim, textAlign: 'center', padding: 20, ...Type.cardDesc },

  // Item row — each row is its own rounded card so swipe actions aren't clipped. The same box as
  // the shared `Card`, down to the numbers: card fill, Radius.sm, Spacing.md of padding inside a
  // 2pt stroke that stays transparent until something needs to show on it (here, the row being
  // dragged). No standing outline, so a line item and a who-owes-who card are one shape.
  itemRow: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, gap: Spacing.md, backgroundColor: C.card, borderRadius: Radius.sm, borderWidth: 2, borderColor: 'transparent', marginBottom: 6 },
  itemRowDragging: { borderColor: C.yellow },
  combineRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, backgroundColor: C.card, borderRadius: Radius.sm, borderWidth: 2, borderColor: 'transparent' },
  // The same size as the Split tab's copy of these rows (assign.tsx) and the person rows on
  // Summary, over the same muted `caption` line. The bill is one list of items read across three
  // screens, so it can't change size between them. The name itself is set in the body weight —
  // on a page that's nothing but item names, bolding every one of them emphasises nothing.
  itemName: { flex: 1, color: C.text, ...Type.cardDesc },
  itemQty: { color: C.textDim, ...Type.pillLabel },
  itemPrice: { color: C.text, ...Type.cardTitle, minWidth: 52, textAlign: 'right' },
  itemModifiers: { color: C.textDim, ...Type.caption, marginTop: 3 },

  // No rule over the totals: the gap does the separating, and it's the same gap that sits above
  // the button, so the button reads as the end of the list rather than the start of the totals.
  totalsSection: { marginTop: CHARGES_GAP, paddingBottom: 8 },

  // The two notices over the line items — what's already included, and what paying by card would
  // add — are one box (`NoticeCard`); all that's set here is how they sit on this page.
  serviceNotice: { marginBottom: Spacing.sm },
  paymentBlock: { marginBottom: Spacing.lg },

  // Footer
  footer: { paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingTop: 8, flexDirection: 'row', gap: 10 },
  receiptBtn: {
    width: 48, height: 48, borderRadius: 14,
    backgroundColor: C.primaryDim, justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: C.border,
  },

  errorText: { color: C.error, textAlign: 'center', paddingHorizontal: Spacing.screen, paddingBottom: 4, fontSize: 13 },
  mismatchText: { color: C.error, fontSize: 13, paddingBottom: 8 },

  // Modals
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { backgroundColor: C.bg, borderRadius: 20, padding: 24, width: '100%', maxWidth: 400, gap: 12 },
  modalTitle: { color: C.text, ...Type.h3, letterSpacing: 0.5 },
  // Set like PayModal's tab row, so a pair of chips at the top of a pop-up is one thing app-wide.
  modalTabs: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  modalInput: {},
  modalInputFocused: { borderColor: C.primary },
  modalPriceBox: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.card, borderRadius: InputMetrics.radius, height: InputMetrics.height, borderWidth: 1.5, borderColor: 'transparent', paddingHorizontal: 14 },
  modalPriceDollar: { color: C.textSub, fontSize: 15, fontFamily: 'Poppins_400Regular' },
  modalPriceInput: { flex: 1, minWidth: 0, color: C.text, fontSize: 15, fontFamily: 'Poppins_400Regular', padding: 0 },
  addRowFocused: { borderColor: C.primary, borderStyle: 'solid' },
  inputBoxFocused: { borderColor: C.primary },
  modalNote: { ...Type.cardDesc, color: C.textSub },
  modalSubtotal: { color: C.textSub, fontSize: 13, textAlign: 'right', fontFamily: 'Poppins_400Regular' },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 4, justifyContent: 'flex-end' },

});
