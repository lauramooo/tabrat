import { PressBtn } from '@/components/PressBtn';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProgressBar } from 'react-native-paper';
import { Button, Card, Chevron } from '@/components/design';
import { BillHeader, BillSwipe, FlowSteps } from '@/components/FlowSteps';
import { ScissorIcon } from '@/components/FigmaIcons';
import { PersonChip } from '@/components/PersonChip';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { itemDetailLabels } from '@/utils/items';
import { useMyName, sortWithMeFirst } from '@/utils/sortPeople';
import { fmt } from '@/utils/calculator';
import { errorHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

const ITEM_CATEGORIES = ['All', 'Drinks', 'Apps', 'Mains', 'Dessert', 'Sides', 'Other'];

export default function AssignScreen() {
  const router = useRouter();
  const {
    items, people,
    toggleAssignment, setItemAssignees, splitItemQtyAssigned,
  } = useSplitStore();

  const myName = useMyName();
  const sortedPeople = sortWithMeFirst(people, myName);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState('All');

  // Local expand state — subAssigns[itemId][unitIdx] = personId[]
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [subAssigns, setSubAssigns] = useState<Record<string, string[][]>>({});

  const toggleExpand = (itemId: string, qty: number) => {
    selectionHaptic();
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
        setSubAssigns((s) => {
          if (s[itemId]) return s;
          return { ...s, [itemId]: Array.from({ length: qty }, () => []) };
        });
      }
      return next;
    });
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

  // Which categories actually appear in the items
  const usedCategories = ['All', ...ITEM_CATEGORIES.slice(1).filter(
    (cat) => items.some((i) => (i.category ?? 'Other') === cat || (cat === 'Other' && !i.category)),
  )];

  const filteredItems = activeCategory === 'All'
    ? items
    : items.filter((i) => (i.category ?? 'Other') === activeCategory);

  // Progress — expanded items count as assigned only if all sub-units are assigned
  const assignedCount = items.filter((i) => {
    if (expanded.has(i.id) && i.quantity > 1) {
      const subs = subAssigns[i.id];
      return subs ? subs.every((u) => u.length > 0) : false;
    }
    return i.assignedTo.length > 0;
  }).length;
  const progress = items.length > 0 ? assignedCount / items.length : 0;

  // Bake expanded sub-assignments into the store, then navigate
  const bakeAndPush = () => {
    for (const itemId of Array.from(expanded)) {
      const item = items.find((i) => i.id === itemId);
      if (!item || item.quantity <= 1) continue;
      const unitAssigns = subAssigns[itemId] ?? Array.from({ length: item.quantity }, () => []);
      splitItemQtyAssigned(itemId, unitAssigns);
    }
    mediumHaptic();
    router.replace('/summary');
  };

  const handleSplit = () => {
    const unassigned = items.filter((i) => {
      if (expanded.has(i.id) && i.quantity > 1) {
        const subs = subAssigns[i.id];
        return !subs || subs.some((u) => u.length === 0);
      }
      return i.assignedTo.length === 0;
    });
    if (unassigned.length > 0) {
      errorHaptic();
      setError(`${unassigned.length} item(s) unassigned. Tap Split again to continue anyway.`);
      return;
    }
    setError(null);
    bakeAndPush();
  };

  // Every item on everyone — the whole bill split equally, tax and tip included.
  const allIds = people.map((p) => p.id);
  const evenlySplit = items.length > 0 && people.length > 0 && expanded.size === 0
    && items.every((i) => i.assignedTo.length === people.length);
  const splitEvenly = () => {
    selectionHaptic();
    setExpanded(new Set());
    setSubAssigns({});
    for (const item of items) setItemAssignees(item.id, evenlySplit ? [] : allIds);
    setError(null);
  };

  const handleSplitForce = () => {
    setError(null);
    bakeAndPush();
  };


  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <BillHeader />
      <FlowSteps active={2} />

      <BillSwipe active={2}>
      <View style={styles.progressSection}>
        <View style={styles.progressHeader}>
          <Text style={styles.progressLabel}>{assignedCount} of {items.length} assigned</Text>
          <Text style={styles.progressPct}>{Math.round(progress * 100)}%</Text>
        </View>
        <ProgressBar progress={progress} color={C.yellow} style={styles.progressBar} />
      </View>

      {/* Category filter */}
      {usedCategories.length > 2 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRow} style={styles.catScroll}>
          {usedCategories.map((cat) => (
            <PressBtn
              key={cat}
              style={[styles.catChip, activeCategory === cat && styles.catChipActive]}
              onPress={() => { selectionHaptic(); setActiveCategory(cat); }}
              activeOpacity={0.7}
            >
              <Text style={[styles.catChipText, activeCategory === cat && styles.catChipTextActive]}>{cat}</Text>
            </PressBtn>
          ))}
        </ScrollView>
      )}

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* First row of the list itself, so the item cards can never end up drawn over it. */}
        <View style={{ flexDirection: 'row' }}>
          <Button variant="filter" size="small" active={evenlySplit} label="Split evenly" onPress={splitEvenly} />
        </View>
        {filteredItems.map((item) => {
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
                        <View style={styles.subChips}>
                          {sortedPeople.map((person, i) => {
                            const selected = unitAssignees.includes(person.id);
                            return (
                              <PersonChip
                                key={person.id}
                                name={person.name}
                                index={i}
                                selected={selected}
                                size="sm"
                                onPress={() => toggleSubAssign(item.id, unitIdx, person.id)}
                              />
                            );
                          })}
                        </View>
                        <PressBtn
                          style={[styles.allBtn, allUnitAssigned && styles.allBtnActive]}
                          onPress={() => setAllSubUnit(item.id, unitIdx, allUnitAssigned ? [] : allIds)}
                        >
                          <Text style={[styles.allBtnText, allUnitAssigned && styles.allBtnTextActive]}>All</Text>
                        </PressBtn>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <>
                  <View style={styles.chipsRow}>
                    <View style={styles.chips}>
                      {sortedPeople.map((person, i) => {
                        const selected = item.assignedTo.includes(person.id);
                        return (
                          <PersonChip
                            key={person.id}
                            name={person.name}
                            index={i}
                            selected={selected}
                            size="sm"
                            onPress={() => { selectionHaptic(); toggleAssignment(item.id, person.id); }}
                          />
                        );
                      })}
                    </View>
                    <View style={styles.chipSep} />
                    <PressBtn
                      style={[styles.allBtn, allAssigned && styles.allBtnActive]}
                      onPress={() => { selectionHaptic(); setItemAssignees(item.id, allAssigned ? [] : allIds); }}
                    >
                      <Text style={[styles.allBtnText, allAssigned && styles.allBtnTextActive]}>All</Text>
                    </PressBtn>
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
      </ScrollView>

      <View style={styles.footer}>
        {error ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.errorText}>{error}</Text>
            <Button variant="primary" size="big" label="Split Anyway" icon={<ScissorIcon color={C.text} size={18} />} onPress={handleSplitForce} />
          </View>
        ) : (
          <Button variant="primary" size="big" label="Split" icon={<ScissorIcon color={C.text} size={18} />} onPress={handleSplit} />
        )}
      </View>
      </BillSwipe>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  progressSection: { paddingHorizontal: Spacing.screen, paddingTop: 14, paddingBottom: 10, gap: 8 },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  // group-expense.tsx's exact-amounts bar uses the same two.
  progressLabel: { ...Type.labelMedium, color: C.textSub },
  progressPct: { ...Type.labelMedium, color: C.text, fontFamily: 'Poppins_700Bold' },
  progressBar: { height: 6, borderRadius: 3, backgroundColor: C.border },

  catScroll: { maxHeight: 46 },
  catRow: { flexDirection: 'row', gap: 8, paddingHorizontal: Spacing.screen, paddingBottom: 10, alignItems: 'center' },
  catChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, backgroundColor: C.card, borderWidth: 1.5, borderColor: C.border },
  catChipActive: { backgroundColor: C.primary, borderColor: C.primary },
  catChipText: { ...Type.labelMedium, color: C.textSub },
  catChipTextActive: { color: '#fff', fontFamily: 'Poppins_600SemiBold' },

  scroll: { flex: 1 },
  content: { padding: 12, gap: 8, paddingBottom: 8 },
  card: { gap: 10 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  itemName: { color: C.text, ...Type.cardTitle },
  itemModifiers: { color: C.textDim, ...Type.caption, marginTop: 2 },
  itemPrice: { color: C.text, ...Type.cardTitle },
  qtyChip: { backgroundColor: C.tripBg, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, flexShrink: 0 },
  qtyChipText: { color: C.tripFg, ...Type.pillLabel },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  expandBtn: { paddingLeft: 4 },

  chipsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipSep: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(0,0,0,0.12)', marginHorizontal: 2 },
  allBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: 'transparent' },
  allBtnActive: { backgroundColor: C.yellow, borderColor: '#1A1A1A' },
  allBtnText: { ...Type.pillLabel, color: C.textSub },
  allBtnTextActive: { color: C.text },
  splitNote: { color: C.textSub },

  // Sub-rows (expanded qty view)
  subRows: { gap: 0 },
  subRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderTopWidth: 1, borderTopColor: C.border,
    paddingTop: 10, paddingBottom: 4,
  },
  subRowFirst: { marginTop: -4 },
  subRowNum: { ...Type.cardTitle, color: C.textDim, width: 14, textAlign: 'center' },
  subRowPrice: { fontFamily: 'Poppins_500Medium', fontSize: 11, color: C.textSub, minWidth: 36 },
  subChips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },

  footer: { paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingTop: 8 },
  errorText: { color: C.error, ...Type.cardDesc, textAlign: 'center' },
});
