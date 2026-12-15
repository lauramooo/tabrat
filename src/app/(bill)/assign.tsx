import { PressBtn } from '@/components/PressBtn';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AddRats } from '@/components/AddRats';
import { Button, Card, DetailsToggle, FieldLabel, ChevronSize, Chevron, DROPDOWN_REVEAL, HELPER_GAP, HelperText, KeyboardAwareScrollView, ProgressSummary } from '@/components/design';
import { BillHeader, BillSheet, BillSwipe, FlowSteps, ReceiptButton, ScanReceiptButton } from '@/components/FlowSteps';
import { WalletPaidIcon } from '@/components/FigmaIcons';
import { PersonChip } from '@/components/PersonChip';
import { RATS_HEAD, RATS_HEAD_GAP } from '@/components/RatBubbles';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { itemDetailLabels } from '@/utils/items';
import { fmt } from '@/utils/calculator';
import { errorHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';
import { meFirst, useMyName } from '@/utils/sortPeople';

type SplitMode = 'item' | 'even';
const SPLIT_MODES: { value: SplitMode; label: string }[] = [
  { value: 'item', label: 'By item' },
  { value: 'even', label: 'Equally' },
];


export default function AssignScreen() {
  const router = useRouter();
  const {
    items, people,
    toggleAssignment, setItemAssignees, splitItemQtyAssigned,
  } = useSplitStore();

  const myName = useMyName();
  // You first, then the order they were added; a rat's color stays with their place in that order.
  const sortedPeople = meFirst(people.map((person, i) => ({ person, i })), (x) => x.person.name, myName);
  // A message that isn't about the items (too few rats); the unassigned warning is worked out live below.
  const [error, setError] = useState<string | null>(null);
  const [warned, setWarned] = useState(false);

  // Local expand state — subAssigns[itemId][unitIdx] = personId[]
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [subAssigns, setSubAssigns] = useState<Record<string, string[][]>>({});

  // The open card (one rat set per unit) and the closed card (one rat set for the whole item)
  // each keep their own picks, and whichever is showing is the one that counts.
  const toggleExpand = (itemId: string, qty: number) => {
    selectionHaptic();
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId); else next.add(itemId);
      return next;
    });
    setSubAssigns((s) => (s[itemId] ? s : { ...s, [itemId]: Array.from({ length: qty }, () => []) }));
  };

  const toggleSubAssign = (itemId: string, unitIdx: number, personId: string) => {
    selectionHaptic();
    setSubAssigns((prev) => {
      const units = [...(prev[itemId] ?? [])];
      const unit = [...(units[unitIdx] ?? [])];
      units[unitIdx] = unit.includes(personId)
        ? unit.filter((id) => id !== personId)
        : [...unit, personId];
      return { ...prev, [itemId]: units };
    });
  };

  const setAllSubUnit = (itemId: string, unitIdx: number, personIds: string[]) => {
    selectionHaptic();
    setSubAssigns((prev) => {
      const units = [...(prev[itemId] ?? [])];
      units[unitIdx] = personIds;
      return { ...prev, [itemId]: units };
    });
  };

  // Progress — expanded items count as assigned only if all sub-units are assigned
  const assignedCount = items.filter((i) => {
    if (expanded.has(i.id) && i.quantity > 1) {
      const subs = subAssigns[i.id];
      return subs ? subs.every((u) => u.length > 0) : false;
    }
    return i.assignedTo.length > 0;
  }).length;
  const progress = items.length > 0 ? assignedCount / items.length : 0;
  const unassignedCount = items.length - assignedCount;
  // The "x items unassigned" warning goes as soon as everything is assigned, and tracks the count while it isn't.
  useEffect(() => { if (unassignedCount === 0) setWarned(false); }, [unassignedCount]);
  const message = error ?? (warned && unassignedCount > 0 ? `${unassignedCount} item(s) unassigned. Tap Pay again to continue anyway.` : null);

  // Bake expanded sub-assignments into the store, then navigate
  const bakeAndPush = () => {
    for (const itemId of Array.from(expanded)) {
      const item = items.find((i) => i.id === itemId);
      if (!item || item.quantity <= 1) continue;
      const unitAssigns = subAssigns[itemId] ?? Array.from({ length: item.quantity }, () => []);
      splitItemQtyAssigned(itemId, unitAssigns);
    }
    mediumHaptic();
    router.replace('/pay');
  };

  const handleSplit = () => {
    if (people.length < 2) { errorHaptic(); setError('Add at least 2 rats to split the bill.'); return; }
    const unassigned = items.filter((i) => {
      if (expanded.has(i.id) && i.quantity > 1) {
        const subs = subAssigns[i.id];
        return !subs || subs.some((u) => u.length === 0);
      }
      return i.assignedTo.length === 0;
    });
    if (unassigned.length > 0) {
      errorHaptic();
      setError(null);
      setWarned(true);
      return;
    }
    setError(null);
    setWarned(false);
    bakeAndPush();
  };

  // Split evenly puts every item on everyone — the whole bill split equally, tax and tip included —
  // so the items themselves aren't shown. It always opens by item.
  const allIds = people.map((p) => p.id);
  const [mode, setMode] = useState<SplitMode>('item');
  // How it's split is one question most bills never need: it stays folded away under More options.
  const [optionsOpen, setOptionsOpen] = useState(false);
  // By item's picks are kept while it's split equally, and put back (and only then) when it's switched back.
  const savedByItem = useRef<{ assigned: Record<string, string[]>; expanded: Set<string>; subAssigns: Record<string, string[][]> } | null>(null);
  const pickMode = (next: SplitMode) => {
    if (next === mode) return;
    if (next === 'even') {
      savedByItem.current = {
        assigned: Object.fromEntries(items.map((i) => [i.id, i.assignedTo])),
        expanded, subAssigns,
      };
      setExpanded(new Set());
      setSubAssigns({});
      for (const item of items) setItemAssignees(item.id, allIds);
    } else {
      const saved = savedByItem.current;
      // A rat who's gone since can't be put back on an item; items added since start unassigned.
      const here = new Set(allIds);
      for (const item of items) setItemAssignees(item.id, (saved?.assigned[item.id] ?? []).filter((id) => here.has(id)));
      setExpanded(saved?.expanded ?? new Set());
      setSubAssigns(saved?.subAssigns ?? {});
    }
    setMode(next);
    setError(null);
    setWarned(false);
  };
  // Folding More options away keeps the split as it was set; the toggle says what it is.
  const toggleOptions = () => setOptionsOpen((o) => !o);
  // A rat added (or taken off) while it's split evenly is on every item too.
  const allKey = allIds.join(',');
  useEffect(() => {
    if (mode !== 'even') return;
    const ids = allKey ? allKey.split(',') : [];
    const { items: now, setItemAssignees: assign } = useSplitStore.getState();
    for (const item of now) {
      if (item.assignedTo.length !== ids.length || ids.some((id) => !item.assignedTo.includes(id))) assign(item.id, ids);
    }
  }, [mode, allKey]);
  const subtotal = items.reduce((sum, i) => sum + i.price, 0);

  const handleSplitForce = () => {
    setError(null);
    setWarned(false);
    bakeAndPush();
  };


  return (
    <BillSheet>
      <BillHeader />
      <FlowSteps active={1} />

      <BillSwipe active={1}>
      {/* Pinned: the rats stay exactly where they are, a set distance under the steps, however the page below scrolls or bounces. */}
      <View style={styles.ratsSection}>
        <AddRats onChange={() => setError(null)} />
      </View>

      <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} style={styles.scroll} keyboardShouldPersistTaps="handled">

      <View style={styles.modeSection}>
        <DetailsToggle noun="options" summary={mode === 'even' ? 'Split equally' : 'Split by item'} open={optionsOpen} onPress={toggleOptions} />
        {optionsOpen && (
          <View style={styles.modeOptions}>
            <FieldLabel>HOW WILL IT BE SPLIT?</FieldLabel>
            <View style={styles.modeRow}>
              {SPLIT_MODES.map((m) => (
                <PersonChip key={m.value} black name={m.label} index={0} selected={mode === m.value} onPress={() => { selectionHaptic(); pickMode(m.value); }} />
              ))}
            </View>
          </View>
        )}
      </View>

      {mode === 'even' ? (
        <HelperText style={styles.evenNote}>
          {people.length > 1
            ? `Everything's split equally between ${people.length} rats: ${fmt(subtotal / people.length)} each before tax and tip.`
            : 'Add the rats to split it between.'}
        </HelperText>
      ) : (
      <>
      <View style={styles.itemsSection}>
        <FieldLabel>WHO HAD WHAT?</FieldLabel>
      </View>
      <View style={styles.content}>
        {items.map((item) => {
          const isExpanded = expanded.has(item.id) && item.quantity > 1;
          const allAssigned = people.length > 0 && item.assignedTo.length === people.length;
          const unitPrice = item.price / item.quantity;

          return (
            <Card key={item.id} padding={11} radius={10} row={false} style={styles.card}>
              {/* Card header */}
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.itemName} numberOfLines={2}>{item.name}</Text>
                    {item.quantity > 1 && (
                      <View style={styles.qtyChip}>
                        <Text style={styles.qtyChipText}>×{item.quantity}</Text>
                      </View>
                    )}
                  </View>
                  {itemDetailLabels(item).length > 0 && (
                    <Text style={styles.itemModifiers} numberOfLines={2}>{itemDetailLabels(item).join(', ')}</Text>
                  )}
                </View>
                {/* The amount and its chevron share a centre line. */}
                <View style={styles.priceRow}>
                  <Text style={styles.itemPrice}>{fmt(item.price)}</Text>
                  {item.quantity > 1 && (
                    <PressBtn
                      onPress={() => toggleExpand(item.id, item.quantity)}
                      hitSlop={8}
                      style={styles.expandBtn}
                      activeOpacity={1}
                      noShadow
                    >
                      {({ pressed }: { pressed: boolean }) => <Chevron open={isExpanded} pressed={pressed} />}
                    </PressBtn>
                  )}
                </View>
              </View>

              {/* Expanded sub-rows */}
              {isExpanded ? (
                <View style={styles.subRows}>
                  {Array.from({ length: item.quantity }, (_, unitIdx) => {
                    const unitAssignees = subAssigns[item.id]?.[unitIdx] ?? [];
                    const allUnitAssigned = people.length > 0 && unitAssignees.length === people.length;
                    return (
                      <View key={unitIdx} style={[styles.subRow, unitIdx === 0 && styles.subRowFirst]}>
                        <Text style={styles.subRowPrice}>{fmt(unitPrice)}</Text>
                        <View style={styles.subMain}>
                        <View style={styles.subChips}>
                          {sortedPeople.map(({ person, i }) => {
                            const selected = unitAssignees.includes(person.id);
                            return (
                              <PersonChip
                                key={person.id}
                                name={person.name}
                                index={i}
                                selected={selected}
                                onPress={() => toggleSubAssign(item.id, unitIdx, person.id)}
                              />
                            );
                          })}
                        </View>
                        {unitAssignees.length > 1 && (
                          <Text style={styles.splitNote}>
                            Split {unitAssignees.length} ways · {fmt(unitPrice / unitAssignees.length)} each
                          </Text>
                        )}
                        </View>
                        <PersonChip yellow name="All" index={0} selected={allUnitAssigned}
                          onPress={() => setAllSubUnit(item.id, unitIdx, allUnitAssigned ? [] : allIds)} />
                      </View>
                    );
                  })}
                </View>
              ) : (
                <>
                  <View style={styles.chipsRow}>
                    <View style={styles.chips}>
                      {sortedPeople.map(({ person, i }) => {
                        const selected = item.assignedTo.includes(person.id);
                        return (
                          <PersonChip
                            key={person.id}
                            name={person.name}
                            index={i}
                            selected={selected}
                            onPress={() => { selectionHaptic(); toggleAssignment(item.id, person.id); }}
                          />
                        );
                      })}
                    </View>
                    <View style={styles.chipSep} />
                    <PersonChip yellow name="All" index={0} selected={allAssigned}
                      onPress={() => { selectionHaptic(); setItemAssignees(item.id, allAssigned ? [] : allIds); }} />
                  </View>
                  {item.assignedTo.length > 1 && (
                    <Text variant="bodySmall" style={styles.splitNote}>
                      Split {item.assignedTo.length} ways · {fmt(item.price / item.assignedTo.length)} each
                    </Text>
                  )}
                </>
              )}
            </Card>
          );
        })}
      </View>
      <ProgressSummary style={styles.progressSection} left={`${assignedCount} of ${items.length} assigned`} right={`${Math.round(progress * 100)}%`} progress={progress} />
      </>
      )}
      </KeyboardAwareScrollView>

      <View style={styles.footer}>
        {/* The warning starts at the screen's left margin, over the whole row of buttons. */}
        {message ? <Text style={styles.errorText}>{message}</Text> : null}
        <View style={styles.footerRow}>
          <ReceiptButton />
          <ScanReceiptButton />
          <View style={{ flex: 1 }}>
            {message ? (
              <Button variant="primary" size="big" label="Pay anyway" icon={<WalletPaidIcon color={C.text} size={ChevronSize.medium} />} onPress={handleSplitForce} />
            ) : (
              <Button variant="primary" size="big" label="Pay" icon={<WalletPaidIcon color={C.text} size={ChevronSize.medium} />} onPress={handleSplit} />
            )}
          </View>
        </View>
      </View>
      </BillSwipe>
    </BillSheet>
  );
}

const styles = StyleSheet.create({
  ratsSection: { ...RATS_HEAD },
  // The split's two chips, over the progress bar.
  modeSection: { paddingHorizontal: Spacing.screen, paddingTop: RATS_HEAD_GAP },
  modeOptions: { marginTop: Spacing.optionsGap },
  modeRow: { flexDirection: 'row', gap: 8 },
  itemsSection: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.section },
  evenNote: { paddingHorizontal: Spacing.screen, marginTop: Spacing.section },
  progressSection: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.sm, paddingBottom: 10 },

  scroll: { flex: 1 },
  content: { padding: 12, paddingTop: 0, gap: 8, paddingBottom: 8 },
  card: { gap: 10 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  itemName: { color: C.text, ...Type.lineItem },
  itemModifiers: { color: C.textDim, ...Type.caption, marginTop: 2 },
  itemPrice: { color: C.text, ...Type.cardTitle },
  qtyChip: { backgroundColor: C.tripBg, borderRadius: 999, paddingHorizontal: 6, marginVertical: -4, flexShrink: 0 },
  qtyChipText: { color: C.tripFg, ...Type.pillLabel, lineHeight: 18 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  expandBtn: { paddingLeft: 4 },

  chipsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipSep: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(0,0,0,0.12)', marginHorizontal: 2 },
  splitNote: { ...Type.cardDesc, color: C.textSub, marginTop: HELPER_GAP - 10 },

  // Sub-rows (expanded qty view)
  subRows: { gap: 0 },
  subRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderTopWidth: 1, borderTopColor: C.border,
    paddingTop: 10, paddingBottom: 4,
  },
  subRowFirst: { marginTop: -4 },
  subRowNum: { ...Type.cardTitle, color: C.textDim, width: 14, textAlign: 'center' },
  subRowPrice: { ...Type.cardDesc, color: C.textSub, minWidth: 52 },
  subMain: { flex: 1, gap: 6 },
  subChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },

  footer: { paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingTop: 8, gap: 8 },
  footerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  errorText: { color: C.error, ...Type.cardDesc, textAlign: 'left', alignSelf: 'stretch' },
});
