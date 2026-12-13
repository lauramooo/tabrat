import { useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { BigAmountInput, Chevron, ChevronSize, FieldLabel, Input } from '@/components/design';
import { CloseCircleIcon } from '@/components/FigmaIcons';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { InputMetrics } from '@/constants/spacing';
import { Type } from '@/constants/typography';

/**
 * The top of adding an expense: the amount, then name and category side by side. The quick add and
 * the full add-expense page both draw it, the same size in the same place on the same width card, so
 * Show more / Show less only grow or shrink the card around it. `still` draws a copy for that animation.
 */
export function ExpenseBasics({
  amount, onChangeAmount, currency, amountTrailing, trailingReveal, autoFocus,
  name, onChangeName, onSubmitName, category, categoryOpen, onPressCategory, onClearCategory, categoryRef,
}: {
  amount: string; onChangeAmount: (v: string) => void; currency: string;
  /** Beside the amount (a trip's other currencies). */
  amountTrailing?: React.ReactNode;
  /** 0–1: how far `amountTrailing` has slid in, widening from nothing so the amount (centred) eases aside. Unset = in. */
  trailingReveal?: Animated.Value | Animated.AnimatedInterpolation<number>;
  autoFocus?: boolean;
  name: string; onChangeName: (v: string) => void; onSubmitName?: () => void;
  category: string | null; categoryOpen: boolean; onPressCategory: () => void;
  /** Takes the category off: the field's chevron turns into an X once one is picked. */
  onClearCategory: () => void;
  /** The category field, to open its list under it. */
  categoryRef?: React.Ref<View>;
}) {
  return (
    <View style={s.wrap}>
      <BigAmountInput value={amount} onChangeText={onChangeAmount} currency={currency} autoFocus={autoFocus}
        trailing={amountTrailing && (trailingReveal ? <Reveal progress={trailingReveal}>{amountTrailing}</Reveal> : amountTrailing)} />
      <View style={s.row}>
        <View style={s.field}>
          <FieldLabel>NAME</FieldLabel>
          <Input value={name} onChangeText={onChangeName} placeholder="Expense name"
            returnKeyType="done" onSubmitEditing={onSubmitName} />
        </View>
        <View style={s.field}>
          <FieldLabel>CATEGORY</FieldLabel>
          <View ref={categoryRef} collapsable={false}>
            <PressBtn style={s.catBtn} noShadow activeOpacity={1} onPress={onPressCategory} accessibilityLabel="Category">
              {({ pressed }: { pressed: boolean }) => (
                <>
                  <Text style={[s.catText, !category && { color: C.textDim }]} numberOfLines={1}>{category ?? 'Category'}</Text>
                  {category ? (
                    // One tap clears it, in the chevron's place and at its size.
                    <PressBtn onPress={onClearCategory} hitSlop={10} noShadow activeOpacity={1} accessibilityLabel="Clear category">
                      {({ pressed: xPressed }: { pressed: boolean }) => (
                        <CloseCircleIcon size={ChevronSize.medium} color={C.text} filled={xPressed} fillColor={C.yellow} />
                      )}
                    </PressBtn>
                  ) : (
                    <Chevron open={categoryOpen} pressed={pressed} />
                  )}
                </>
              )}
            </PressBtn>
          </View>
        </View>
      </View>
    </View>
  );
}

/** Its child at its own size, but only `progress` of its width taken up (and as faded), so what's beside it slides over. */
function Reveal({ progress, children }: { progress: Animated.Value | Animated.AnimatedInterpolation<number>; children: React.ReactNode }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  return (
    <Animated.View pointerEvents={size.w ? 'box-none' : 'none'}
      style={{ height: size.h, width: progress.interpolate({ inputRange: [0, 1], outputRange: [0, size.w] }), opacity: progress }}>
      <View style={s.revealInner} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {children}
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  revealInner: { position: 'absolute', left: 0, top: 0 },
  // The pop-up card's own gap, so the block sits as its rows did.
  wrap: { gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, minWidth: 0 },
  // Drawn as the Input beside it.
  catBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4,
    height: InputMetrics.height, paddingHorizontal: 14, borderRadius: InputMetrics.radius, backgroundColor: C.card,
  },
  catText: { ...Type.bodySmall, color: C.text, flexShrink: 1 },
});
