import { StyleSheet, View } from 'react-native';
import { CheckCircleIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { ChevronSize } from './Chevron';

/** The tick beside the chosen option in every dropdown — the same size as the dropdown's chevron. */
export function DropdownCheck() {
  return <CheckCircleIcon size={ChevronSize.medium} color={C.text} filled fillColor={C.yellow} />;
}

/**
 * One option in a dropdown: no lines between them; the chosen one (`selected`) is filled pale yellow, with
 * the yellow tick at its right.
 */
export function DropdownRow({
  icon, children, trailing, onPress, selected,
}: {
  icon?: React.ReactNode;
  children: React.ReactNode;
  trailing?: React.ReactNode;
  onPress: () => void;
  selected?: boolean;
}) {
  return (
    <PressBtn style={[styles.row, selected && styles.selected]} onPress={onPress} activeOpacity={0.7} noShadow>
      {icon}
      <View style={styles.content}>{children}</View>
      {trailing ?? (selected ? <DropdownCheck /> : null)}
    </PressBtn>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, minHeight: 44, borderRadius: 10, marginVertical: 2 },
  selected: { backgroundColor: C.yellowSoft },
  // Centered on the icon whatever the caller's text styles are — a `flex: 1` on the text used to
  // stretch it to the row's height on native, pinning the name to the top while the icon sat centered.
  content: { flex: 1, justifyContent: 'center' },
});
