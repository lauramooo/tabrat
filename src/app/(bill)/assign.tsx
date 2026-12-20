import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AddRats } from '@/components/AddRats';
import { AddOnAmount, baseItemPrice, Button, Card, DetailsToggle, FieldLabel, ChevronSize, DROPDOWN_REVEAL, HELPER_GAP, HelperText, KeyboardAwareScrollView, ProgressSummary } from '@/components/design';
import { BillHeader, BillSheet, BillSwipe, FlowSteps, ScanReceiptButton } from '@/components/FlowSteps';
import { WalletPaidIcon } from '@/components/FigmaIcons';
import { PersonChip } from '@/components/PersonChip';
import { RATS_HEAD, RATS_HEAD_GAP } from '@/components/RatBubbles';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';

import { fmt } from '@/utils/calculator';
import { itemNoteLine, splitIntoUnits, unitCount } from '@/utils/items';
import type { ReceiptItem } from '@/types';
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

  // An item bought more than once (qty chip on the Items tab) is handed out one unit at a time here:
  // each unit is its own row, and Pay bakes them into individual items. Until then the store keeps the
  // grouped item, so going back to Items shows it as the receipt printed it. subAssigns[itemId][unitIdx] = personId[]
  const [subAssigns, setSubAssigns] = useState<Record<string, string[][]>>({});

  // `lineId` is the store's line the row belongs to: a unit's own `item.id` is `lineId:unit`, which the store doesn't know.
  type Row = { key: string; lineId: string; item: ReceiptItem; unitIdx: number | null; assignedTo: string[] };
  const rows: Row[] = items.flatMap((item): Row[] => {
    if (unitCount(item) === 1) return [{ key: item.id, lineId: item.id, item, unitIdx: null, assignedTo: item.assignedTo }];
    // Each unit carries its even share of the line and of its add-ons — the same units Pay bakes in.
    return splitIntoUnits(item).map((unit, u) => ({
      key: `${item.id}:${u}`,
      lineId: item.id,
      item: unit,
      unitIdx: u,
      assignedTo: subAssigns[item.id]?.[u] ?? [],
    }));
  });

  const unitsIn = (id: string) => { const item = items.find((i) => i.id === id); return item ? unitCount(item) : 0; };
  const unitsOf = (id: string, from: Record<string, string[][]>) =>
    Array.from({ length: unitsIn(id) }, (_, k) => from[id]?.[k] ?? []);

  const toggleRow = (row: Row, personId: string) => {
    selectionHaptic();
    if (row.unitIdx === null) { toggleAssignment(row.lineId, personId); return; }
    const u = row.unitIdx;
    setSubAssigns((prev) => {
      const units = unitsOf(row.lineId, prev);
      units[u] = units[u].includes(personId) ? units[u].filter((id) => id !== personId) : [...units[u], personId];
      return { ...prev, [row.lineId]: units };
    });
  };

  const setRowAll = (row: Row, personIds: string[]) => {
    selectionHaptic();
    if (row.unitIdx === null) { setItemAssignees(row.lineId, personIds); return; }
    const u = row.unitIdx;
    setSubAssigns((prev) => {
      const units = unitsOf(row.lineId, prev);
      units[u] = personIds;
      return { ...prev, [row.lineId]: units };
    });
  };

  const assignedCount = rows.filter((r) => r.assignedTo.length > 0).length;
  const progress = rows.length > 0 ? assignedCount / rows.length : 0;
  const unassignedCount = rows.length - assignedCount;
  // The "x items unassigned" warning goes as soon as everything is assigned, and tracks the count while it isn't.
  useEffect(() => { if (unassignedCount === 0) setWarned(false); }, [unassignedCount]);
  const message = error ?? (warned && unassignedCount > 0 ? `${unassignedCount} item(s) unassigned. Tap Pay again to continue anyway.` : null);

  // Bake every grouped item into its units (with who had each), then navigate
  const bakeAndPush = () => {
    for (const item of items) {
      if (unitCount(item) === 1) continue;
      splitItemQtyAssigned(item.id, Array.from({ length: unitCount(item) }, (_, u) => subAssigns[item.id]?.[u] ?? []));
    }
    mediumHaptic();
    router.replace('/pay');
  };

  const handleSplit = () => {
    if (people.length < 2) { errorHaptic(); setError('Add at least 2 rats to split the bill.'); return; }
    if (unassignedCount > 0) {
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
  const savedByItem = useRef<{ assigned: Record<string, string[]>; subAssigns: Record<string, string[][]> } | null>(null);
  const pickMode = (next: SplitMode) => {
    if (next === mode) return;
    if (next === 'even') {
      savedByItem.current = {
        assigned: Object.fromEntries(items.map((i) => [i.id, i.assignedTo])),
        subAssigns,
      };
      setSubAssigns(Object.fromEntries(items.filter((i) => i.quantity > 1).map((i) => [i.id, Array.from({ length: i.quantity }, () => allIds)])));
      for (const item of items) setItemAssignees(item.id, allIds);
    } else {
      const saved = savedByItem.current;
      // A rat who's gone since can't be put back on an item; items added since start unassigned.
      const here = new Set(allIds);
      for (const item of items) setItemAssignees(item.id, (saved?.assigned[item.id] ?? []).filter((id) => here.has(id)));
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
    setSubAssigns(Object.fromEntries(now.filter((i) => i.quantity > 1).map((i) => [i.id, Array.from({ length: i.quantity }, () => ids)])));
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
        {rows.map((row) => {
          const { item, assignedTo } = row;
          const allAssigned = people.length > 0 && assignedTo.length === people.length;

          return (
            <Card key={row.key} padding={11} radius={10} row={false} style={styles.card}>
              {/* Card header */}
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.itemName} numberOfLines={2}>{item.name}</Text>
                  </View>
                  {!!itemNoteLine(item) && <Text style={styles.itemModifiers} numberOfLines={2}>{itemNoteLine(item)}</Text>}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.itemPrice}>{fmt(baseItemPrice(item))}</Text>
                  <AddOnAmount item={item} />
                </View>
              </View>

              <View style={styles.chipsRow}>
                <View style={styles.chips}>
                  {sortedPeople.map(({ person, i }) => (
                    <PersonChip
                      key={person.id}
                      name={person.name}
                      index={i}
                      selected={assignedTo.includes(person.id)}
                      onPress={() => toggleRow(row, person.id)}
                    />
                  ))}
                </View>
                <View style={styles.chipSep} />
                <PersonChip yellow name="All" index={0} selected={allAssigned}
                  onPress={() => setRowAll(row, allAssigned ? [] : allIds)} />
              </View>
              {assignedTo.length > 1 && (
                <Text variant="bodySmall" style={styles.splitNote}>
                  Split {assignedTo.length} ways · {fmt(item.price / assignedTo.length)} each
                </Text>
              )}
            </Card>
          );
        })}
      </View>
      <ProgressSummary style={styles.progressSection} left={`${assignedCount} of ${rows.length} assigned`} right={`${Math.round(progress * 100)}%`} progress={progress} />
      </>
      )}
      </KeyboardAwareScrollView>

      <View style={styles.footer}>
        {/* The warning starts at the screen's left margin, over the whole row of buttons. */}
        {message ? <Text style={styles.errorText}>{message}</Text> : null}
        <View style={styles.footerRow}>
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

  chipsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipSep: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(0,0,0,0.12)', marginHorizontal: 2 },
  splitNote: { ...Type.cardDesc, color: C.textSub, marginTop: HELPER_GAP - 10 },

  footer: { paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingTop: 8, gap: 8 },
  footerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  errorText: { color: C.error, ...Type.cardDesc, textAlign: 'left', alignSelf: 'stretch' },
});
