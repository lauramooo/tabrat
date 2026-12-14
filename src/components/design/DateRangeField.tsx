import { useState } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { CalendarIcon } from '@/components/FigmaIcons';
import { CloseButton } from './CircleButtons';
import { DateRangeCalendarModal } from './DateRangeCalendarModal';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { InputMetrics } from '@/constants/spacing';
import { fmtDateRange } from '@/utils/date';
import { Text } from './Text';

// The single combined "when" field (trip dates, trip/home expense dates): one box reading
// "Oct. 14, 2026" or "Oct. 14-17, 2026", opening the blue-to-pink range calendar on tap.
// An empty endDate means a single day. With `single`, it is the field for one date (a bill's).
export function DateRangeField({
  startDate, endDate, onChange, single, title, placeholder = single ? 'Set date' : 'Choose date(s)', clearable = true, style,
}: {
  startDate: string;
  endDate?: string;
  onChange: (start: string, end: string) => void;
  /** One date instead of a range; `endDate` stays empty. */
  single?: boolean;
  title?: string;
  placeholder?: string;
  clearable?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PressBtn style={[s.box, style]} onPress={() => setOpen(true)} activeOpacity={0.8}>
        <CalendarIcon size={15} color={C.text} />
        <Text style={[s.text, !startDate && { color: C.textDim }]} numberOfLines={1}>
          {startDate ? fmtDateRange(startDate, endDate) : placeholder}
        </Text>
        {clearable && startDate ? (
          <CloseButton size="medium" color={C.textDim} accessibilityLabel="Clear date" onPress={() => onChange('', '')} />
        ) : null}
      </PressBtn>
      <DateRangeCalendarModal
        visible={open}
        single={single}
        title={title}
        startDate={startDate}
        endDate={endDate}
        onConfirm={(st, en) => { onChange(st, en); setOpen(false); }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const s = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: InputMetrics.radius, height: InputMetrics.height, paddingHorizontal: 14 },
  text: { flex: 1, minWidth: 0, ...Type.bodySmall, color: C.text },
});
