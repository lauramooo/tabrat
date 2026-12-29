import { StyleProp, TextStyle, View, ViewStyle } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { SortIcon } from '@/components/FigmaIcons';
import { selectionHaptic } from '@/utils/haptics';

import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { PlusButton } from './CircleButtons';
import { Text } from './Text';

/** The small grey capitals over a section. Under any heading, the first piece of content starts Spacing.sm (8) below it, app-wide —
 * FieldLabel carries that gap itself; a SectionLabel's caller adds `marginBottom: Spacing.sm` (or sits in a parent whose gap is that). */
/** The small grey capitals over a section — the same on a trip's page and everywhere else. */
export function SectionLabel({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase' }, style]}>{children}</Text>;
}

export function FieldLabel({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[{ ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase', marginBottom: Spacing.sm }, style]}>
      {children}
    </Text>
  );
}

/**
 * The bold black heading that splits a page into its big parts — Home's GROUPS and TABS, Settings' Profile, Payment
 * apps, Currency and Notifications. The one bold, black exception to `SectionLabel`; content starts Spacing.sm under it, as under any heading.
 */
export function SectionHeading({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ ...Type.h3, fontSize: 17, color: C.text, letterSpacing: 0 }, style]}>{children}</Text>;
}

/** The + beside a heading, on its own (Home's GROUPS and TABS, Payment apps): the medium plus as its own button. */
export function HeadingAdd({ onPress, accessibilityLabel }: { onPress: () => void; accessibilityLabel: string }) {
  return <PlusButton accessibilityLabel={accessibilityLabel} onPress={() => { selectionHaptic(); onPress(); }} />;
}

/**
 * A `SectionHeading` with "see all" at its right (Home's GROUPS and TABS, a rat's Tabs and Activity), opening the rest,
 * and `onAdd`'s + just after the heading. Without `onSeeAll` (everything's already showing), no "see all".
 */
export function SeeAllHeading({ label, onSeeAll, onAdd, addLabel, style }: {
  label: string; onSeeAll?: () => void; style?: StyleProp<ViewStyle>;
  /** The + beside the heading, starting a new one. */
  onAdd?: () => void; addLabel?: string;
}) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
        <SectionHeading>{label}</SectionHeading>
        {onAdd && <HeadingAdd onPress={onAdd} accessibilityLabel={addLabel ?? 'Add'} />}
      </View>
      {onSeeAll && <PressBtn onPress={() => { selectionHaptic(); onSeeAll(); }} hitSlop={8} activeOpacity={0.7}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text style={{ ...Type.pillLabel, color: C.textDim }}>see all</Text>
        {/* The who-pays-who arrow: SortIcon turned to point right. */}
        <View style={{ transform: [{ rotate: '90deg' }] }}>
          <SortIcon size={12} color={C.textDim} />
        </View>
      </PressBtn>}
    </View>
  );
}
