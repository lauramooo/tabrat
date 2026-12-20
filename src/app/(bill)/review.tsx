import { ActionPill } from '@/components/ActionPill';
import { useSwipeGuard } from '@/utils/useSwipeGuard';
import { PressBtn } from '@/components/PressBtn';
import { InfoIcon, MegaphoneIcon, PencilIcon, ReorderIcon, TagIcon, TrashIcon } from '@/components/FigmaIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScaleDecorator, NestableDraggableFlatList, NestableScrollContainer } from '@/vendor/draggable-flatlist';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardOverlap } from '@/utils/keyboard';
import { Swipeable } from 'react-native-gesture-handler';
import { AddOnAmount, baseItemPrice, QtyChip, AddRowButton, Button, Chevron, CopiedToastHost, useShowToast, ChevronSize, FieldLabel, Input, KeyboardAwareScrollView, ModalBackdrop, ModalHeaderRow, modalTitleStyle, NoticeCard, OptionRow, sheetBottomPad, sheetCardStyle, useSheetRise, PaymentMethodChooser, TotalsTotal } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { InputMetrics, Radius, Spacing } from '@/constants/spacing';
import { BillHeader, BillSheet, BillSwipe, FlowSteps, ScanReceiptButton } from '@/components/FlowSteps';
import { ItemSheet } from '@/components/ItemSheet';
import { ReceiptFlight } from '@/components/ReceiptFlight';
import { ReceiptScanner } from '@/components/ReceiptScanner';
import { AddItemsMyself, ScanCard, type ScanPhase } from '@/components/ScanPrompt';
import { ScanPreviewDot } from '@/components/ScanningOverlay';
import { receiptPhotoUri } from '@/lib/receiptPhotos';
import { resolveReceiptUri } from '@/utils/receiptImage';
import { useReceiptFlight, type Rect } from '@/utils/receiptFlight';
import { useSplitStore } from '@/store/useSplitStore';
import { getCurrencySymbol, getDisplayCurrency, chargeLabel, chargesTotal, fmt, isOnBill, isServiceCharge, rateAndAmount, rateOf, sanitizeNumberInput, serviceCharge, serviceChargeName, parseAmount } from '@/utils/calculator';
import { extrasTotal, groupAlike, itemNoteLine } from '@/utils/items';
import { lightHaptic, mediumHaptic, successHaptic } from '@/utils/haptics';
import type { ExtraCharge, ReceiptItem } from '@/types';
import { Text } from '@/components/design/Text';
import { AppInput } from '@/components/design/AppInput';

/** A line as the Items tab lists it: alike lines one after another (the units Assign hands out) are one, with `ids` the lines it stands for. */
type ItemData = ReceiptItem & { ids: string[] };


// -- Item row ------------------------------------------------------------------

// react-native-draggable-flatlist calls findNodeHandle, which react-native-web doesn't support
// (it throws as soon as the list lays out). Web gets a plain list without drag-to-reorder; native
// keeps the draggable one.
const IS_WEB = Platform.OS === 'web';
const ScrollContainer = IS_WEB ? ScrollView : NestableScrollContainer;

function RowDecorator({ children }: { children: React.ReactNode }) {
  return IS_WEB ? <>{children}</> : <ScaleDecorator activeScale={1}>{children}</ScaleDecorator>;
}

function ItemRow({ item, onEdit, drag, isActive, combineTarget, combineArmed, webDragStart }: {
  item: ItemData; onEdit: (i: ItemData) => void; drag: () => void; isActive: boolean;
  /** Another row is being held over this one long enough that dropping it here would combine them. */
  combineTarget?: boolean;
  /** This is the line being dragged, and it's held over one long enough that letting go would combine them. */
  combineArmed?: boolean;
  /** Web only: starts a pointer drag from the handle (the native list drags by long-press instead). */
  webDragStart?: (clientY: number) => void;
}) {
  const { removeItem } = useSplitStore();
  const swipeRef = useRef<Swipeable>(null);
  const { swipeProps, guard } = useSwipeGuard(swipeRef);
  return (
    <RowDecorator>
      <Swipeable
        ref={swipeRef}
        {...swipeProps}
        overshootRight={false}
        enabled={!isActive}
        // The lifted row is tilted and shadowed: the container clips by default, which cropped its corners.
        containerStyle={isActive ? { overflow: 'visible' } : undefined}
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
              onPress={() => { lightHaptic(); swipeRef.current?.close(); item.ids.forEach(removeItem); }}
            />
          </View>
        )}
      >
        <View style={[s.itemRow, isActive && s.itemRowDragging, combineTarget && s.itemRowCombine]}>
          {/* On the line being dragged, not the one under it: that one is painted under the lines after it, which hid the chip. */}
          {combineArmed && !webDragStart && (
            <View style={s.combineChip} pointerEvents="none"><Text style={s.combineChipText}>Drop to combine</Text></View>
          )}
          {webDragStart ? (
            <View
              // @ts-ignore react-native-web pointer events
              onPointerDown={(e: any) => { e.preventDefault?.(); webDragStart(e.clientY ?? e.nativeEvent?.clientY); }}
              style={[{ padding: 8, margin: -8 }, { touchAction: 'none', cursor: 'grab' } as any]}
            >
              <ReorderIcon color={C.textDim} size={14} />
            </View>
          ) : (
            <PressBtn onLongPress={drag} delayLongPress={150} hitSlop={8} activeOpacity={0.4} noShadow>
              <ReorderIcon color={C.textDim} size={14} />
            </PressBtn>
          )}
          <PressBtn
            style={{ flex: 1 }}
            onPress={guard(() => { lightHaptic(); onEdit(item); })}
            activeOpacity={0.6}
            noShadow
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={s.itemName} numberOfLines={1}>{item.name}</Text>
              <QtyChip n={item.quantity} />
              <View style={{ flex: 1 }} />
              {/* The item on its own: what its add-ons added is the blue chip under it. */}
              <Text style={s.itemPrice}>{fmt(baseItemPrice(item))}</Text>
            </View>
            {(!!itemNoteLine(item) || extrasTotal(item) > 0.005) && (
              <View style={s.addOnRow}>
                <Text style={[s.itemModifiers, { flex: 1 }]} numberOfLines={2}>{itemNoteLine(item)}</Text>
                <AddOnAmount item={item} />
              </View>
            )}
          </PressBtn>
        </View>
      </Swipeable>
    </RowDecorator>
  );
}

/**
 * The web's version of the draggable list: react-native-draggable-flatlist can't run on
 * react-native-web, so the handle starts a pointer drag instead. Same contract as the native
 * one — `onSpacerChange` says which index the line would land on, `onDragEnd` the new order.
 */
function WebItemList({ items, onEdit, combineTarget, onDragBegin, onHover, onDragEnd }: {
  items: ItemData[]; onEdit: (i: ItemData) => void; combineTarget: string | null;
  onDragBegin: (index: number) => void; onHover: (index: number | null) => void;
  onDragEnd: (order: ItemData[], from: number) => void;
}) {
  const layouts = useRef<Record<string, { y: number; h: number }>>({});
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number; h: number; ys: Record<string, number> } | null>(null);
  const live = useRef<typeof drag>(null);
  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; }, [items]);
  const dragging = useRef(false);

  const start = (from: number, startY: number) => {
    onDragBegin(from);
    const ys: Record<string, number> = {};
    for (const id in layouts.current) ys[id] = layouts.current[id].y;
    const first = { from, to: from, dy: 0, h: layouts.current[itemsRef.current[from].id]?.h ?? 0, ys };
    live.current = first;
    dragging.current = true;
    setDrag(first);
    const move = (e: PointerEvent) => {
      const cur = live.current;
      if (!cur) return;
      const list = itemsRef.current;
      const dy = e.clientY - startY;
      const src = layouts.current[list[from].id];
      if (!src) return;
      const centre = src.y + src.h / 2 + dy;
      // The middle of a neighbour is for combining: nothing moves while the dragged line is over it, so
      // there's something to rest on. Only once it's past the neighbour's far quarter does it reorder.
      let to = from;
      let over: number | null = null;
      list.forEach((it, i) => {
        const l = layouts.current[it.id];
        if (!l || i === from || centre < l.y || centre >= l.y + l.h) return;
        const rel = (centre - l.y) / l.h;
        if (i > from) { to = rel >= 0.75 ? i : i - 1; if (rel < 0.75) over = i; }
        else { to = rel <= 0.25 ? i : i + 1; if (rel > 0.25) over = i; }
      });
      onHover(over);
      const next = { ...cur, to, dy };
      live.current = next;
      setDrag(next);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const cur = live.current;
      live.current = null;
      dragging.current = false;
      setDrag(null);
      if (!cur) return;
      const order = [...itemsRef.current];
      const [moved] = order.splice(cur.from, 1);
      order.splice(cur.to, 0, moved);
      onDragEnd(order, cur.from);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <View>
      {/* The chip is drawn here, over the whole list, because inside the row it explains it would sit
          behind the line being dragged. */}
      {!!drag && !!combineTarget && drag.ys[combineTarget] !== undefined && (
        <View pointerEvents="none" style={[s.combineChip, { top: drag.ys[combineTarget] - 16, zIndex: 40 }]}>
          <Text style={s.combineChipText}>Drop to combine</Text>
        </View>
      )}
      {items.map((item, i) => {
        let shift = 0;
        const dragged = drag?.from === i;
        if (drag && !dragged) {
          const h = drag.h;
          if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -h;
          if (drag.from > drag.to && i >= drag.to && i < drag.from) shift = h;
        }
        return (
          <View
            key={item.id}
            onLayout={(e) => { if (!dragging.current) layouts.current[item.id] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height }; }}
            style={[
              { transform: [{ translateY: dragged ? drag!.dy : shift }], zIndex: dragged ? 20 : combineTarget === item.id ? 5 : 0 },
              !dragged && !!drag && ({ transitionProperty: 'transform', transitionDuration: '150ms' } as any),
              !!drag && ({ userSelect: 'none' } as any),
            ]}
          >
            <ItemRow item={item} onEdit={onEdit} drag={() => {}} isActive={dragged} combineTarget={combineTarget === item.id}
              webDragStart={(y) => start(i, y)} />
          </View>
        );
      })}
    </View>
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
/**
 * Was this bill read off a receipt? The scan's own figures aren't kept once a bill is reopened, but
 * the photo is, and so is each charge's own note of where it came from.
 */
function useBillScanned() {
  const { subtotal, imageUri, imageUrl, extraCharges } = useSplitStore();
  return subtotal > 0 || !!imageUri || !!imageUrl || extraCharges.some((c) => c.onBill);
}

/**
 * The widest rate and the widest amount on the breakdown so far. Every line sets its two figures in
 * columns that wide, right-aligned, so one long amount (a big discount) doesn't push its own rate
 * left of everyone else's: the rates, and the amounts, stay in line down the page.
 */
const ChargeColumns = createContext<{ pct: number; amount: number; report: (kind: 'pct' | 'amount', width: number) => void }>({
  pct: 0, amount: 0, report: () => {},
});

/** One figure of a line, held to its column's width. */
function Cell({ kind, style, children }: { kind: 'pct' | 'amount'; style: any; children: string }) {
  const cols = useContext(ChargeColumns);
  return (
    <View style={{ minWidth: cols[kind], alignItems: 'flex-end' }}>
      <Text style={style} onLayout={(e) => cols.report(kind, e.nativeEvent.layout.width)}>{children}</Text>
    </View>
  );
}

function ChargeLine({ label, chip, onBill, pct, amount, credit, onPress }: {
  label: string;
  /** A word about the charge that isn't on the receipt — "Included" on a service charge. */
  chip?: string;
  /** The chip is about the receipt's own charge ("On bill"), in a colour of its own; a plain one is just a note. */
  onBill?: boolean;
  /** The rate it works out at, or '' when there's no subtotal to measure it against. */
  pct: string;
  amount: number;
  /** Money coming off the bill: shown in the success colour, as a minus. */
  credit?: boolean;
  /** Left out for a line that's only read: the subtotal, the card surcharge. */
  onPress?: () => void;
}) {
  const Row: any = onPress ? PressBtn : View;
  return (
    <Row style={s.chargeLine} {...(onPress ? { onPress: () => { lightHaptic(); onPress(); }, activeOpacity: 0.6, noShadow: true } : {})}>
      {/* The name and anything said about it travel together, so the chip sits against the word
          it qualifies rather than out by the figures. */}
      <View style={s.chargeNameGroup}>
        <Text style={s.chargeName} numberOfLines={1}>{label}</Text>
        {!!chip && <View style={[s.chargeChip, onBill && s.chargeChipBill]}><Text style={[s.chargeChipText, onBill && s.chargeChipTextBill]}>{chip}</Text></View>}
      </View>
      <Cell kind="pct" style={s.fieldRate}>{pct}</Cell>
      <Cell kind="amount" style={[s.chargeValue, credit && { color: C.success }]}>{credit ? `−${fmt(amount)}` : fmt(amount)}</Cell>
    </Row>
  );
}

/** The tip pop-up's "how is this worked out", closed until asked. Set like Show details: the label in the small grey caps, the chevron against it. */
function TipMath({ subtotal, discounts, pct, amount }: { subtotal: number; discounts: number; pct: string; amount: number }) {
  const [open, setOpen] = useState(false);
  const base = Math.max(0, subtotal - discounts);
  return (
    <View>
      <PressBtn style={s.mathToggle} onPress={() => { lightHaptic(); setOpen((o) => !o); }} activeOpacity={0.6} noShadow>
        {({ pressed }: { pressed: boolean }) => (
          <>
            <InfoIcon size={14} color={C.textSub} />
            <Text style={s.mathToggleText}>HOW IT&apos;S CALCULATED</Text>
            <Chevron open={open} pressed={pressed} color={C.textSub} size="small" />
          </>
        )}
      </PressBtn>
      {open && (
        <View style={s.mathBody}>
          <Text style={s.mathLine}>
            {pct || 0}% <Text style={s.mathNote}>(tip)</Text> of {fmt(base)} <Text style={s.mathNote}>({discounts > 0 ? 'subtotal after discounts' : 'subtotal'})</Text> = {fmt(amount)}
          </Text>
        </View>
      )}
    </View>
  );
}

// -- Charge modal ----------------------------------------------------------------

/**
 * A charge or discount, added or opened again to change. One pop-up for both, laid out like the
 * item one — the same fields side by side, the same Save — since a charge is a line of the bill
 * the same way an item is.
 */
function ChargeModal({ visible, ...rest }: Parameters<typeof ChargeSheet>[0] & { visible: boolean }) {
  return visible ? <ChargeSheet {...rest} /> : null;
}

function ChargeSheet({ subtotal, tipMath, billNote, charge, figure, onClose: closeSheet }: {
  /** What the percentage is a percentage of. */
  subtotal: number;
  /** Set on the tip's pop-up: how its base was reached, to show under the figure. */
  tipMath?: { subtotal: number; discounts: number };
  /** Said at the top when the receipt itself already charged this figure (the tax). */
  billNote?: string;
  /** Set to edit one of the bill's own figures (tax, tip) instead of a charge. */
  figure?: { title: string; amount: number; save: (amount: number) => void };
  /** The charge being opened, or null to add a new one. */
  charge?: ExtraCharge | null;
  onClose: () => void;
}) {
  const scanned = useBillScanned();
  const { items, currency, addExtraChargeWithDetails, updateExtraCharge, removeExtraCharge } = useSplitStore();
  const overlap = useKeyboardOverlap();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { enter, close: drop } = useSheetRise(true);
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });
  const onClose = () => drop(closeSheet);
  const current = figure ? figure.amount : charge?.amount;
  const [name, setName] = useState(charge && !(charge && isServiceCharge(charge)) ? charge.name : '');
  const [pct, setPct] = useState(current ? rateOf(current, subtotal).replace('%', '') : '');
  const [amount, setAmount] = useState(current && current > 0 ? current.toFixed(2) : '');
  const [focused, setFocused] = useState<'pct' | 'amount' | null>(null);
  // Which of the two this is, asked here rather than outside: the page has one way in, and the
  // answer changes nothing but this pop-up's own wording and the sign on what it adds. A charge
  // already on the bill keeps what it is — that was settled when it was added or read off paper.
  const [isDiscount, setIsDiscount] = useState(!!charge?.isDiscount);
  // A service charge is named by the app from the receipt's own wording, so its name isn't a
  // field here; everything else about it is edited like any other charge.
  const named = !!charge && isServiceCharge(charge);

  // A discount can come off one item instead of the bill, picked from the items, as an item is
  // folded into another one: its percentage is then a percentage of that item.
  const [pickItem, setPickItem] = useState(!!charge?.itemId);
  const [itemId, setItemId] = useState<string | null>(charge?.itemId ?? null);
  const picked = pickItem ? items.find((i) => i.id === itemId) : undefined;
  const base = picked ? picked.price : subtotal;
  const canPickItem = isDiscount && !named && !figure && items.length > 0 && !charge?.personIds?.length;

  const parsedAmount = parseAmount(amount) || 0;
  // Save waits for a change when opening one that's already there.
  const snapshot = JSON.stringify([name, amount, pickItem ? itemId : null]);
  const [opened] = useState(snapshot);
  const changed = !(charge || figure) || snapshot !== opened;

  const onPctChange = (raw: string) => {
    const v = sanitizeNumberInput(raw);
    setPct(v);
    const d = base * (parseAmount(v) || 0) / 100;
    setAmount(d > 0 ? d.toFixed(2) : '');
  };
  const onAmountChange = (raw: string) => {
    const v = sanitizeNumberInput(raw);
    setAmount(v);
    const p = base > 0 ? (parseAmount(v) || 0) / base * 100 : 0;
    setPct(p > 0 ? String(Math.round(p * 100) / 100) : '');
  };

  const submit = () => {
    if (figure) { lightHaptic(); figure.save(parsedAmount); onClose(); return; }
    if (parsedAmount <= 0) return;
    lightHaptic();
    const label = named ? charge!.name : name.trim() || (isDiscount ? 'Discount' : 'Charge');
    const target = isDiscount && picked ? { itemId: picked.id } : undefined;
    if (charge) updateExtraCharge(charge.id, label, parsedAmount, { itemId: target?.itemId, personIds: charge.personIds });
    else addExtraChargeWithDetails(label, parsedAmount, isDiscount || undefined, target);
    onClose();
  };
  const remove = () => { lightHaptic(); if (figure) figure.save(0); else removeExtraCharge(charge!.id); onClose(); };

  const title = figure ? figure.title : charge
    ? (named ? chargeLabel(charge) : isDiscount ? 'Edit discount' : 'Edit charge')
    : isDiscount ? 'Add discount' : 'Add charge';

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <ModalBackdrop style={s.sheetBackdrop} onPress={() => {}} lift={false}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose}>
          <Animated.View style={[StyleSheet.absoluteFill, s.sheetDim, { opacity: enter }]} />
        </Pressable>
        <Animated.View style={{ width: '100%', transform: [{ translateY: rise }] }} pointerEvents="box-none">
          <View style={[sheetCardStyle, { paddingBottom: sheetBottomPad(overlap, insets.bottom), maxHeight: win.height - insets.top - Spacing.md }]}>
            <ModalHeaderRow title={<Text style={modalTitleStyle} numberOfLines={1}>{title}</Text>} onClose={onClose} />
            <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.section }}>
      {/* Set like PayModal's two tabs — the same pair of chips picking which of two things the
          sheet under them is about. Only when adding: what a charge already on the bill is was
          settled when it was added, or printed on the receipt it was read from. */}
      {(billNote || (charge && isOnBill(charge, scanned))) && (
        <NoticeCard
          icon={<MegaphoneIcon size={18} color={C.text} filled fillColor={C.yellow} />}
          text={billNote ?? `${chargeLabel(charge!)} of ${rateAndAmount(charge!.amount, subtotal, currency)} is already charged on the bill.`}
        />
      )}
      {!charge && !figure && (
        <View style={s.modalTabs}>
          <Button variant="filter" size="small" active={!isDiscount} label="Charge"
            onPress={() => { lightHaptic(); setIsDiscount(false); }} />
          <Button variant="filter" size="small" active={isDiscount} label="Discount"
            onPress={() => { lightHaptic(); setIsDiscount(true); }} />
        </View>
      )}
      {!named && !figure && (
        <Input
          style={[s.modalInput, { outlineWidth: 0 } as any]}
          placeholder={isDiscount ? 'Discount' : 'Charge'} placeholderTextColor={C.textDim} value={name} onChangeText={setName}
          autoFocus={!charge}
        />
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <FieldLabel>PERCENT</FieldLabel>
          <AppInput
            leading={<Text style={s.modalPriceDollar}>%</Text>} style={s.modalPriceBox}
            value={pct} onChangeText={onPctChange} keyboardType="decimal-pad"
            placeholder="0" placeholderTextColor={C.textDim}
            onFocus={() => setFocused('pct')} onBlur={() => setFocused(null)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <FieldLabel>AMOUNT</FieldLabel>
          <AppInput
            leading={<Text style={s.modalPriceDollar}>{isDiscount ? `-${getCurrencySymbol(getDisplayCurrency())}` : getCurrencySymbol(getDisplayCurrency())}</Text>} style={s.modalPriceBox}
            value={amount} onChangeText={onAmountChange} keyboardType="decimal-pad"
            placeholder="0.00" placeholderTextColor={C.textDim}
            onFocus={() => setFocused('amount')} onBlur={() => setFocused(null)}
          />
        </View>
      </View>
      {!!tipMath && parsedAmount > 0 && <TipMath subtotal={tipMath.subtotal} discounts={tipMath.discounts} pct={pct} amount={parsedAmount} />}
      {/* Taking a charge off the bill is the other thing you open one for, so it's here rather
          than behind a swipe on a line that's only two words wide — in the same right-hand
          corner every pop-up in the app keeps its buttons, Save last. */}
      {canPickItem && pickItem && (
        <>
          <FieldLabel style={s.tightLabel}>TAKE IT OFF…</FieldLabel>
          <ScrollView style={{ maxHeight: 200 }} showsVerticalScrollIndicator={false} nestedScrollEnabled>
            {items.map((i) => (
              <OptionRow key={i.id} selected={i.id === itemId} onPress={() => {
                setItemId(i.id);
                // The percentage was of the bill; now it's of this item, so the amount follows.
                const d = i.price * (parseAmount(pct) || 0) / 100;
                if (pct && d > 0) setAmount(d.toFixed(2));
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
                  <Text style={s.itemOptionName} numberOfLines={1}>{i.name}</Text>
                  <Text style={s.itemOptionPrice}>{fmt(i.price)}</Text>
                </View>
              </OptionRow>
            ))}
          </ScrollView>
        </>
      )}
      {/* A sub-option sits over the buttons, never in line with them. */}
      {canPickItem && (
        <PressBtn onPress={() => { lightHaptic(); setPickItem(!pickItem); if (pickItem) setItemId(null); }} activeOpacity={0.7} noShadow hitSlop={8} style={{ alignSelf: 'flex-start' }}>
          <Text style={s.toggleText}>{pickItem ? 'APPLIES TO THE WHOLE BILL' : 'APPLIES TO ONE ITEM?'}</Text>
        </PressBtn>
      )}
      <View style={s.modalBtns}>
        {((!!charge && !charge.cardOnly) || (!!figure && figure.amount > 0)) && <Button variant="destructive" size="small" label="Remove" onPress={remove} />}
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label={charge || figure ? 'Save' : 'Add'} onPress={submit} disabled={!changed || (!figure && parsedAmount <= 0) || (pickItem && isDiscount && !itemId)} />
      </View>
            </KeyboardAwareScrollView>
          </View>
        </Animated.View>
      </ModalBackdrop>
    </Modal>
  );
}

// -- Tip ---------------------------------------------------------------------------

/**
 * The round percentage buttons in the middle of the tip line. Only the one in force is filled —
 * the rest are the figure alone, so they read as a set of options rather than four buttons sat
 * in a line. They go straight into `FieldLine`'s middle, which is the row they sit in.
 */
function TipPresets({ pcts, active, custom, onPick, onClearCustom }: {
  pcts: number[]; active: number; onPick: (pct: number) => void;
  /** A tip that's none of the round percentages, as its rate to the whole percent ("17%"): a fifth, chosen option. */
  custom?: string; onClearCustom: () => void;
}) {
  return (
    <>
      {pcts.map((pct) => (
        <PressBtn key={pct} style={[s.ttPreset, active === pct && s.ttPresetActive]} onPress={() => onPick(pct)}>
          <Text style={[s.ttPresetText, active === pct && s.ttPresetTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{pct}%</Text>
        </PressBtn>
      ))}
      {!!custom && (
        <PressBtn style={[s.ttPreset, s.ttPresetCustom, s.ttPresetActive]} onPress={onClearCustom}>
          <Text style={[s.ttPresetText, s.ttPresetTextActive]}>{custom}</Text>
        </PressBtn>
      )}
    </>
  );
}

const TIP_PRESETS = [15, 18, 20, 22];
// Over what the restaurant has already charged for service.
const EXTRA_TIP_PRESETS = [3, 5, 7];

// -- Main screen ---------------------------------------------------------------

export default function ReviewScreen() {
  return (
    <CopiedToastHost>
      <ReviewContent />
    </CopiedToastHost>
  );
}

// How long a line is held over another before dropping it there would combine the two.
// Long enough that settling a line into its new place (just reordering) isn't taken for combining.
const COMBINE_DWELL_MS = 700;

function ReviewContent() {
  const router = useRouter();
  const {
    items, tax, tip, extraCharges, subtotal: printedSubtotal, currency, scanDoubt,
    setTax, setTip, setItemOrder, setPaymentMethod, combineItems, joinItemUnits,
  } = useSplitStore();
  // Listed as the receipt prints them; Assign still hands out each unit on its own.
  const rows = useMemo<ItemData[]>(() => groupAlike(items).map(({ item, ids }) => ({ ...item, ids })), [items]);
  const showToast = useShowToast();

  // Drag a line over another and hold: the one under it lights up as the thing to combine into.
  // `spacer` is where the dragged line would land, which is the index of the line it just moved past.
  const [combineTarget, setCombineTarget] = useState<string | null>(null);
  // Bumped when a combine is made or undone: the draggable list keeps each line's measured place, so it's
  // rebuilt rather than left holding a gap where a line used to be.
  const [listKey, setListKey] = useState(0);
  const targetRef = useRef<string | null>(null);
  const dragFrom = useRef(-1);
  const dwell = useRef<ReturnType<typeof setTimeout>>(undefined);
  const setTarget = (id: string | null) => { targetRef.current = id; setCombineTarget(id); };
  useEffect(() => () => clearTimeout(dwell.current), []);
  const onDragBegin = (index: number) => { dragFrom.current = index; hovered.current = null; setTarget(null); };
  // The line held over (by index, or null for none): arms after the dwell, and moving to another line or off it disarms.
  const hovered = useRef<number | null>(null);
  const onHover = (index: number | null) => {
    if (hovered.current === index) return;
    hovered.current = index;
    clearTimeout(dwell.current);
    setTarget(null);
    const over = index === null ? undefined : rows[index];
    if (!over) return;
    dwell.current = setTimeout(() => { mediumHaptic(); setTarget(over.id); }, COMBINE_DWELL_MS);
  };
  // The native list says which line the dragged one is held over the middle of; over the gap between lines it says none, and that's a reorder.
  const onCombineIndexChange = (index: number) => onHover(index < 0 ? null : index);
  const onItemsDragEnd = (order: ItemData[], from: number, combineTo?: number) => {
    clearTimeout(dwell.current);
    hovered.current = null;
    // Dropped over the middle of the line it armed on; on the web the list has already decided, so `combineTo` is unset.
    const target = combineTo === undefined || rows[combineTo]?.id === targetRef.current ? targetRef.current : null;
    const dragged = rows[from];
    setTarget(null);
    if (target && dragged && target !== dragged.id) {
      const before = useSplitStore.getState().items;
      // A line standing for several is made one first, so all of it goes in, and into all of the other.
      joinItemUnits(dragged.ids);
      joinItemUnits(rows.find((r) => r.id === target)?.ids ?? []);
      combineItems(dragged.id, target);
      setListKey((k) => k + 1);
      successHaptic();
      showToast({
        action: { label: 'Undo', onPress: () => { lightHaptic(); useSplitStore.setState({ items: before }); setListKey((k) => k + 1); } },
      });
      return;
    }
    setItemOrder(order.flatMap((i) => i.ids));
  };

  // Tax / Tip
  const subtotal = items.reduce((s, i) => s + i.price, 0);
  // `printedSubtotal` is the subtotal read off the scanned receipt (0 for manual entry). If the
  // items don't add up to it, an item was missed or misread — say so rather than let a quietly
  // wrong split through. Clears itself once the user fixes the items.
  const scanned = useBillScanned();
  // Some receipts print the subtotal after a comp or discount (the comp is listed above the bill
  // breakdown), so items less the discounts matching it is just as right.
  const discounts = extraCharges.reduce((n, c) => (c.isDiscount && !c.skipped ? n + c.amount : n), 0);
  const itemsMismatch = printedSubtotal > 0
    && Math.abs(subtotal - printedSubtotal) >= 0.01
    && Math.abs(subtotal - discounts - printedSubtotal) >= 0.01;
  // Both are held as they're typed, not as numbers, so a half-finished figure ("12.") stays on
  // screen the way it was entered.
  const parsedTax = tax;
  const parsedTip = tip;
  const extraTotal = chargesTotal(extraCharges);
  const total = subtotal + parsedTax + parsedTip + extraTotal;
  // A service charge is the tip under another name, so it takes the tip line's place below rather
  // than sitting with the other charges. The card surcharge is driven by the Paying-with chooser,
  // not edited as a charge of its own.
  const service = serviceCharge(extraCharges);
  const ownCharges = extraCharges.filter((c) => !c.cardOnly && c.id !== service?.id);
  // The tip is always worked out on the subtotal after discounts, before tax: what was actually
  // charged for the food, not the menu price of it.
  const discountsTotal = extraCharges.reduce((sum, c) => (c.isDiscount && !c.skipped ? sum + c.amount : sum), 0);
  const tipBase = Math.max(0, subtotal - discountsTotal);
  const baseTotal = subtotal + parsedTax + parsedTip + chargesTotal(extraCharges.filter((c) => !c.cardOnly));
  // Both are committed as they're typed, not held until "Assign" — a figure shouldn't be lost
  // by swiping to the next tab instead of tapping through.
  // The quick percentages on the tip line: tapping the one already in force clears it.
  // A preset is in force only when the tip is exactly its percentage (to the cent); any other tip
  // gets a chip of its own, which clears it when tapped.
  const tipPcts = service ? EXTRA_TIP_PRESETS : TIP_PRESETS;
  const activeTipPct = tipBase > 0 && parsedTip > 0
    ? tipPcts.find((p) => Math.round(parsedTip * 100) === Math.round(tipBase * p)) ?? 0
    : 0;
  const customTip = parsedTip > 0 && tipBase > 0 && !activeTipPct ? `${Math.round((parsedTip / tipBase) * 100)}%` : '';
  const pickTipPreset = (pct: number) => {
    lightHaptic();
    setTip(activeTipPct === pct ? 0 : Math.round(tipBase * pct) / 100);
  };

  // Modals
  const [itemModalVisible, setItemModalVisible] = useState(false);
  const [editItem, setEditItem] = useState<ReceiptItem | null>(null);
  // Shut, adding a new charge, or opened on one of the bill's own.
  const [chargeModal, setChargeModal] = useState<{ charge: ExtraCharge | null } | null>(null);
  const [figureModal, setFigureModal] = useState<'tax' | 'tip' | null>(null);
  // How wide the breakdown's rate and amount columns need to be (see ChargeColumns).
  const [cols, setCols] = useState({ pct: 0, amount: 0 });
  const reportColumn = (kind: 'pct' | 'amount', width: number) =>
    setCols((c) => (width > c[kind] + 0.5 ? { ...c, [kind]: Math.ceil(width) } : c));
  // The service-charge notice is news once; waving it away leaves the bill alone.
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The receipt: scanned from this tab. A bill with nothing on it opens on a card to scan one; "Add
  // items myself" folds the card into a Scan receipt button at the top of the page; scanning swaps the
  // list for the scanner, and a finished scan sends the photo flying up to the header's receipt button.
  const { imageUri, imageUrl } = useSplitStore();
  const receiptUri = receiptPhotoUri(resolveReceiptUri(imageUri), imageUrl);
  // Asked to scan from Assign or the receipt's viewer: the param changes each time, so it opens each time.
  const { scan, again } = useLocalSearchParams<{ scan?: string; again?: string }>();
  const [scanOpen, setScanOpen] = useState(!!scan);
  useEffect(() => { if (scan) setScanOpen(true); }, [scan]);
  // The scanner has a photo to crop: until then the page stays as it is, under the camera / library choice.
  const [scanPhoto, setScanPhoto] = useState(false);
  const [manual, setManual] = useState(false);
  // Development only (the dot): the scanner plays a scan of a random saved receipt.
  const [simulating, setSimulating] = useState(false);
  const [flight, setFlight] = useState<{ from: Rect; uri: string } | null>(null);
  const setFlying = useReceiptFlight((f) => f.setFlying);
  const [folding, setFolding] = useState(false);
  const showPrompt = !manual && items.length === 0 && !receiptUri;
  const scanPhase: ScanPhase = showPrompt ? (folding ? 'folding' : 'prompt') : 'manual';
  const onScanned = (from: Rect | null) => {
    setScanOpen(false);
    setScanPhoto(false);
    setSimulating(false);
    setManual(true);
    const uri = receiptPhotoUri(resolveReceiptUri(useSplitStore.getState().imageUri), useSplitStore.getState().imageUrl);
    if (uri) {
      // If the photo's place on screen wasn't measured, it flies from the middle of the screen.
      const win = Dimensions.get('window');
      setFlying(true);
      setFlight({ from: from ?? { x: win.width / 2 - 90, y: win.height / 2 - 130, w: 180, h: 260 }, uri });
    }
  };

  // A line standing for several is edited as the one line it reads as: they're joined while it's open, and
  // closed with nothing changed, put back as they were — so who had each unit on Assign isn't lost by a look.
  const unjoin = useRef<{ before: ReceiptItem[]; joined: ReceiptItem[] } | null>(null);
  const openEdit = (item: ItemData | null) => {
    unjoin.current = null;
    if (item && item.ids.length > 1) {
      const before = useSplitStore.getState().items;
      joinItemUnits(item.ids);
      unjoin.current = { before, joined: useSplitStore.getState().items };
    }
    setEditItem(item && (useSplitStore.getState().items.find((i) => i.id === item.id) ?? item));
    setItemModalVisible(true);
  };
  const closeEdit = () => {
    const u = unjoin.current;
    unjoin.current = null;
    if (u && useSplitStore.getState().items === u.joined) useSplitStore.setState({ items: u.before });
    setItemModalVisible(false);
  };

  const handleNext = () => {
    if (items.length === 0) { setError('Add at least one item to continue.'); return; }
    setError(null);
    mediumHaptic();
    router.replace('/assign');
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
        <ChargeLine label="Tax" chip={scanned && parsedTax > 0 ? 'On bill' : undefined} onBill pct={rateOf(parsedTax, subtotal)} amount={parsedTax} onPress={() => setFigureModal('tax')} />
      ),
    },
    ...ownCharges.map((c) => ({
      key: c.id,
      node: (
        <ChargeLine label={chargeLabel(c)} chip={c.itemId ? items.find((i) => i.id === c.itemId)?.name : isOnBill(c, scanned) ? 'On bill' : undefined} onBill={isOnBill(c, scanned)}
          pct={rateOf(c.amount, c.itemId ? items.find((i) => i.id === c.itemId)?.price ?? subtotal : subtotal)} amount={c.amount}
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
        <ChargeLine label={chargeLabel(service)} chip={isOnBill(service, scanned) ? 'On bill' : 'Included'} onBill pct={rateOf(service.amount, subtotal)} amount={service.amount}
          onPress={() => setChargeModal({ charge: service })} />
      ),
    });
  }
  // On a bill the restaurant has already charged service on, what's left is anything extra on top:
  // the same line, called "Additional tip", with smaller round numbers to match.
  chargeLines.push({
    key: 'tip',
    node: (
      <View style={s.chargeLine}>
        <View style={s.chargeNameGroup}><Text style={s.chargeName} numberOfLines={1}>{service ? 'Additional tip' : 'Tip'}</Text></View>
        <View style={s.ttPresetRow}>
          <TipPresets pcts={tipPcts} active={activeTipPct} onPick={pickTipPreset} custom={customTip}
            onClearCustom={() => { lightHaptic(); setTip(0); }} />
        </View>
        <PressBtn style={s.tipAmount} activeOpacity={0.6} noShadow hitSlop={8} onPress={() => { lightHaptic(); setFigureModal('tip'); }}>
          <Cell kind="amount" style={s.chargeValue}>{fmt(parsedTip)}</Cell>
        </PressBtn>
      </View>
    ),
  });
  chargeLines.push({
    key: 'add',
    node: (
      // Last, and the one thing here that isn't on the receipt at all: a dotted grey outline, so it
      // never competes with the solid Add item above.
      <AddRowButton card label="Add a charge or discount" style={{ marginTop: Spacing.sm }}
        onPress={() => { lightHaptic(); setChargeModal({ charge: null }); }} />
    ),
  });

  return (
    <BillSheet>
      <BillHeader />
      <FlowSteps active={0} />

      {/* -- Main scroll -- */}
      <BillSwipe active={0} enabled={!scanPhoto}>
      {!scanOpen && (
        <ScanPreviewDot onPress={() => { setSimulating(true); setScanOpen(true); }} style={s.scanPreviewDot} />
      )}
      {scanOpen && (
        <ReceiptScanner simulate={simulating} reuse={!!again} onScanned={onScanned} onPhoto={setScanPhoto}
          onCancel={() => { setScanOpen(false); setScanPhoto(false); setSimulating(false); }} />
      )}
      {!scanPhoto && (
      <View style={{ flex: 1 }}>
        {/* One card throughout: big on a bill with nothing on it, shrinking into the row at the top
            of the page when the items are added by hand. */}
        {scanPhase !== 'manual' && (
          <ScanCard phase={scanPhase} onPress={() => { lightHaptic(); setScanOpen(true); }}
            onFolded={() => { setManual(true); setFolding(false); }} />
        )}
        {scanPhase !== 'manual' ? (
          <AddItemsMyself folding={folding} onPress={() => { lightHaptic(); setFolding(true); }} />
        ) : (
        <>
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
            onChange={setPaymentMethod} style={s.paymentBlock} />

          {/* Line items */}
          <Text style={s.sectionLabel}>LINE ITEMS</Text>
          <View style={s.itemList}>
            {IS_WEB ? (
              <WebItemList items={rows} onEdit={openEdit} combineTarget={combineTarget}
                onDragBegin={onDragBegin} onHover={onHover} onDragEnd={onItemsDragEnd} />
            ) : <NestableDraggableFlatList
              key={listKey}
              data={rows}
              keyExtractor={(item) => item.id}
              onDragBegin={onDragBegin}
              onCombineIndexChange={onCombineIndexChange}
              onDragEnd={({ data, from, combineTo }) => onItemsDragEnd(data, from, combineTo)}
              renderItem={({ item, drag, isActive }) => (
                <ItemRow item={item} onEdit={openEdit} drag={drag} isActive={isActive} combineTarget={combineTarget === item.id}
                  combineArmed={isActive && !!combineTarget} />
              )}
              extraData={combineTarget}
              // No activationDistance override — its internal drag-tracking pan gesture uses that
              // value as its own activation threshold for ANY vertical movement in the list, not
              // just while actually dragging a cell (drag only starts via the reorder handle's
              // long-press below). A low value made that gesture win the race against the parent
              // scroll view on every touch, which is exactly what was blocking normal scrolling.
              // The library's own default threshold is tuned to coexist with nested scrolling.
            />}
            {/* The dotted row for the next item: it stays under the list, the way to keep adding. */}
            <AddRowButton bold label="Add item" onPress={() => { lightHaptic(); setError(null); openEdit(null); }} />
          </View>

          {/* Everything on top of the items — tax, whatever the receipt already charges, the tip,
              anything added here — as one list of lines, each opening in its own pop-up. Tax
              first, then the receipt's own charges, then the tip (or, where the restaurant has
              charged for service, that charge and the extra on top of it), and last the offer to
              add something the receipt didn't print. */}
          <Text style={[s.sectionLabel, { marginTop: Spacing.section }]}>BILL BREAKDOWN</Text>
          <ChargeColumns.Provider value={{ ...cols, report: reportColumn }}>
          <View>
            {itemsMismatch && (
              <Text style={s.mismatchText}>
                Items add up to {fmt(subtotal)}, but the receipt says {fmt(printedSubtotal)}. Check for a missing or misread item.
              </Text>
            )}
            {/* The scan added up but couldn't be confirmed (its readings disagreed, or its totals didn't
                reconcile): said once, until an item is changed. */}
            {!itemsMismatch && !!scanDoubt && (
              <Text style={s.mismatchText}>
                This receipt was hard to read. Check each price against the photo.
              </Text>
            )}
            <ChargeLine label="Subtotal" pct="" amount={subtotal} />
            {chargeLines.filter((line) => line.key !== 'add').map((line) => <View key={line.key}>{line.node}</View>)}
            {/* A charge that only applies when paying by card — shown as a plain figure while it's being
                paid, and not at all on a bill settled in cash. */}
            {extraCharges.filter((c) => c.cardOnly && !c.skipped).map((c) => (
              <ChargeLine key={c.id} label={chargeLabel(c)} chip="On bill" onBill pct={rateOf(c.amount, subtotal)} amount={c.amount} credit={c.isDiscount}
                onPress={() => setChargeModal({ charge: c })} />
            ))}
            {chargeLines.filter((line) => line.key === 'add').map((line) => <View key={line.key}>{line.node}</View>)}
          </View>
          </ChargeColumns.Provider>
          <View style={s.totalsSection}>
            <TotalsTotal amount={total} />
          </View>

          <View style={{ height: 8 }} />
        </KeyboardAwareScrollView>

        {error ? <Text style={s.errorText}>{error}</Text> : null}

        {/* -- Footer -- */}
        <View style={s.footer}>
          {/* Items added by hand: the other way in, still here at the bottom. */}
          <ScanReceiptButton />
          {/* The rat's artboard is wide and short (18×13), so `sizeFor` — which scales on the
              longest edge — draws it shorter than a square-ish icon at the same `size`. Sized up
              until its height matches the Add Item plus beside it. */}
          <Button
            variant="primary"
            size="big"
            // Nothing to assign until there's an item on the bill.
            disabled={items.length === 0}
            label="Assign"
            icon={<TagIcon color={C.text} size={ChevronSize.medium} />}
            onPress={handleNext}
            style={{ flex: 1 }}
          />
        </View>
        </>
        )}
      </View>
      )}
      </BillSwipe>

      {flight && (
        <ReceiptFlight from={flight.from} uri={flight.uri} onDone={() => { setFlight(null); setFlying(false); }} />
      )}

      {itemModalVisible && <ItemSheet key={editItem?.id ?? 'new'} editItem={editItem} onClose={closeEdit} />}
      <ChargeModal visible={figureModal !== null} subtotal={figureModal === 'tip' ? tipBase : subtotal}
        tipMath={figureModal === 'tip' ? { subtotal, discounts: discountsTotal } : undefined}
        billNote={figureModal === 'tax' && scanned && parsedTax > 0 ? `Tax of ${rateAndAmount(parsedTax, subtotal, currency)} is already charged on the bill.` : undefined} onClose={() => setFigureModal(null)}
        figure={figureModal === 'tax'
          ? { title: 'Edit tax', amount: parsedTax, save: setTax }
          : { title: 'Edit tip', amount: parsedTip, save: setTip }} />
      <ChargeModal visible={chargeModal !== null} subtotal={subtotal} charge={chargeModal?.charge}
        onClose={() => setChargeModal(null)} />
    </BillSheet>
  );
}

// The tip's box and the percentages beside it: shorter than a standing form field, since this
// one sits inside a list row.
// The same height as the amount field in the balance's settle pop-up (WhoOwesWho's `input`).
const TIP_FIELD_HEIGHT = 36;
const ROW_HEIGHT = 36;


const s = StyleSheet.create({

  // Scroll
  scroll: { flex: 1 },
  // Development only (see ScanPreviewDot).
  scanPreviewDot: { position: 'absolute', top: 6, right: Spacing.screen, zIndex: 50 },
  content: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.xl, paddingBottom: 8, gap: 0 },

  sectionLabel: { color: C.textSub, ...Type.fieldLabel, marginBottom: Spacing.sm },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  addItemBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: C.primaryDim },
  addItemBtnText: { ...Type.pillLabel, color: C.primary },
  addBtn: { borderColor: C.border, borderRadius: 8 },

  // No gap of its own: every row already has Spacing.sm under it (the gap between cards on the home page), so the
  // Add item row sits the same distance below the last one as the rows do from each other.
  itemList: { zIndex: 1 },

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

  subLabel: { color: C.text, ...Type.pillLabel, marginTop: 10, marginBottom: 6 },

  // The charges list under the items: tax, the receipt's own charges, the tip. Lines rather than
  // cards — they're the tail of the bill, read down in one go, and a stack of boxes down there
  // competed with the items it's a footnote to. Inset by the same `Spacing.md` a line item's card
  // puts round its own contents, so the figures stand in roughly the item prices' column.
  // Flush to the page on both sides: the names start where LINE ITEMS starts over the list, and
  // what ends each line — a figure, a pencil, a box — closes on the same edge as the cards.
  chargeLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, height: ROW_HEIGHT },
  // The typed lines stand off each other — tax, the service charge, the tip — rather than
  // stacking straight onto the line above: each is a box to fill in, not a figure to read down.
  addCharge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, marginTop: Spacing.md },
  addChargeText: { ...Type.fieldLabel, color: C.textSub },
  // Subtotal, tax, service charge, tip: one height whatever sits in the row, so they space evenly.
  evenRow: { height: ROW_HEIGHT, paddingVertical: 0 },
  chargeNameGroup: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  // What a charge is called is set exactly like LINE ITEMS over the items: these are the names of
  // parts of the bill, not entries in it — the figure beside each is the entry. Their rows sit
  // close together, since the whole block is one short list of what's already been charged.
  chargeName: { color: C.text, ...Type.lineItem, flexShrink: 1 },
  // Set exactly like a line item's price.
  chargeValue: { color: C.text, ...Type.cardTitle, textAlign: 'right' },
  tipAmount: { height: 36, alignItems: 'flex-end', justifyContent: 'center' },
  // Set like BalanceChip's settled pill — the same quiet word-in-a-pill, so a chip is one shape
  // app-wide however small the word in it.
  chargeChip: { borderRadius: Radius.pill, backgroundColor: C.card, paddingHorizontal: Spacing.sm, paddingVertical: 2 },
  chargeChipText: { ...Type.caption, color: C.textSub },
  // Said by the receipt, not by the app: the bill's own colour.
  chargeChipBill: { backgroundColor: C.successSoft, borderWidth: 1.5, borderColor: C.billBg, paddingVertical: 0 },
  chargeChipTextBill: { color: C.billFg },
  // The box every typed figure on these lines goes in — tax's and tip's alike, so the two close
  // on one column. Wide enough for a bill's worth of money and no wider, since the percentages
  // beside it want the rest of the line; and shorter than a standing form field, because it sits
  // in a list row rather than under a label of its own.
  tipBox: {
    flexDirection: 'row', alignItems: 'center', gap: 4, width: 122,
    backgroundColor: C.bg, borderRadius: InputMetrics.radius, height: TIP_FIELD_HEIGHT,
    borderWidth: 1.5, borderColor: C.border, paddingHorizontal: 10,
  },
  tipInput: { flex: 1, minWidth: 0, color: C.text, ...Type.bodySmall, padding: 0, textAlign: 'right' },
  // Same height as the $ box beside them, so the circles sit centered on its midline. Gathered at
  // the right-hand end of what's left, against the box they fill in rather than against the name:
  // they're a way of answering the field, so they belong with it.
  ttPresetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, height: TIP_FIELD_HEIGHT, flexShrink: 1 },
  // Wide enough that the fill clears the figure on every side rather than sitting against it.
  // They shrink rather than overflow where the line is narrower than the four of them want.
  ttPreset: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent', flexShrink: 1 },
  ttPresetCustom: { width: undefined, minWidth: 36, paddingHorizontal: 8, flexShrink: 0 },
  ttPresetActive: { backgroundColor: C.yellow },
  // The same small capitals as TIP at the head of the line — the percentages are part of that
  // same label, not figures on the bill.
  ttPresetText: { color: C.textSub, ...Type.fieldLabel },
  ttPresetTextActive: { color: C.text },
  // A rate in that same column that isn't an option to tap — tax's or the service charge's,
  // worked out from the figure beside it. Dimmer than the percentages, so nothing about it
  // invites a tap, and held off the box by the same air a percentage has inside its circle.
  // The percentage column: right-aligned, its edge level with the last tip chip's text (the chip's circle is 36 wide, its text centred).
  fieldRate: { color: C.textDim, ...Type.pillLabel, textAlign: 'right' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(0,0,0,0.07)' },
  emptyText: { color: C.textDim, textAlign: 'center', padding: 20, ...Type.cardDesc },

  // Item row — each row is its own rounded card so swipe actions aren't clipped. The same box as
  // the shared `Card`, down to the numbers: card fill, Radius.sm, Spacing.md of padding inside a
  // 2pt stroke that stays transparent until something needs to show on it (here, the row being
  // dragged). No standing outline, so a line item and a who-owes-who card are one shape.
  itemRow: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, gap: Spacing.md, backgroundColor: C.card, borderRadius: Radius.sm, borderWidth: 2, borderColor: 'transparent', marginBottom: Spacing.sm },
  // Picked up: tilted a little, outlined in black, with a shadow under it, so it reads as lifted off the list.
  itemRowDragging: { borderColor: C.text, transform: [{ rotate: '-2deg' }], shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  itemRowCombine: { borderStyle: 'dashed', borderColor: C.yellowPressed, backgroundColor: C.yellowSoft },
  combineChip: { position: 'absolute', top: -16, right: 0, zIndex: 10, backgroundColor: C.text, borderRadius: Radius.pill, paddingHorizontal: 14, height: 32, justifyContent: 'center' },
  combineChipText: { ...Type.pillLabel, color: C.bg },
  combineRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, backgroundColor: C.card, borderRadius: Radius.sm, borderWidth: 2, borderColor: 'transparent' },
  // The same size as the Split tab's copy of these rows (assign.tsx) and the person rows on
  // Summary, over the same muted `caption` line. The bill is one list of items read across three
  // screens, so it can't change size between them. The name is a medium weight: a step over the muted lines round it,
  // short of the bold the price has.
  itemName: { flexShrink: 1, color: C.text, ...Type.lineItem },
  itemModifiers: { color: C.textDim, ...Type.caption },
  itemPrice: { color: C.text, ...Type.cardTitle, minWidth: 52, textAlign: 'right' },
  // The user's own note on the item: a shade darker than what the receipt printed, and in quotes.
  // The add-on chips at the left, what they added to the price at the right, under the item's own amount.
  addOnRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, marginTop: 4 },

  // No rule over the totals: the gap does the separating, and it's the same gap that sits above
  // the button, so the button reads as the end of the list rather than the start of the totals.
  // One card for the figures that make up the total: subtotal, what's been charged on top, and the offer to add more.
  breakdown: { backgroundColor: C.card, borderRadius: Radius.sm, padding: Spacing.md },
  totalsSection: { marginTop: Spacing.section, paddingBottom: 8 },

  // The two notices over the line items — what's already included, and what paying by card would
  // add — are one box (`NoticeCard`); all that's set here is how they sit on this page.
  serviceNotice: { marginBottom: Spacing.sm },
  paymentBlock: { marginBottom: Spacing.section },

  // Footer
  footer: { paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingTop: 8, flexDirection: 'row', gap: 10 },
  receiptBtn: {
    width: 48, height: 48, borderRadius: 14,
    backgroundColor: C.primaryDim, justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: C.border,
  },

  errorText: { color: C.error, paddingHorizontal: Spacing.screen, paddingBottom: 4, fontSize: 13 },
  mismatchText: { color: C.error, fontSize: 13, paddingBottom: 8 },

  // Modals
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { backgroundColor: C.bg, borderRadius: 20, padding: 24, width: '100%', maxWidth: 400, gap: 12 },
  modalTitle: { color: C.text, ...Type.h3, letterSpacing: 0.5 },
  // Set like PayModal's tab row, so a pair of chips at the top of a pop-up is one thing app-wide.
  mathToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, alignSelf: 'flex-start' },
  mathToggleText: { ...Type.fieldLabel, color: C.textSub },
  mathBody: { gap: 2, paddingTop: Spacing.xs },
  mathLine: { ...Type.cardDesc, color: C.textSub },
  mathNote: { ...Type.cardDesc, color: C.textDim },
  toggleText: { ...Type.fieldLabel, color: C.textSub },
  tightLabel: { marginBottom: -6 },
  itemOptionName: { flex: 1, color: C.text, ...Type.lineItem },
  itemOptionPrice: { color: C.text, ...Type.cardTitle, minWidth: 52, textAlign: 'right' },
  modalInput: {},
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheetDim: { backgroundColor: 'rgba(0,0,0,0.45)' },
  modalInputFocused: { borderColor: C.primary },
  modalPriceBox: { gap: 4 },
  modalTabs: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  modalPriceDollar: { color: C.textSub, fontSize: 15, fontFamily: 'Poppins_400Regular' },
  addRowFocused: { borderColor: C.primary, borderStyle: 'solid' },
  inputBoxFocused: { borderColor: C.primary },
  modalNote: { ...Type.cardDesc, color: C.textSub },
  modalSubtotal: { color: C.textSub, fontSize: 13, textAlign: 'right', fontFamily: 'Poppins_400Regular' },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 4, justifyContent: 'flex-end' },

});
