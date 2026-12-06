import { useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmtWhole } from '@/utils/calculator';
import { lightHaptic } from '@/utils/haptics';
import { layoutPieSegments, roundedSegmentPath } from '@/utils/pieLayout';
import { Text } from './Text';

const PIE_SIZE = 128;
const PIE_RING = 24;
// Small fixed visual gap between segments — kept deliberately tiny so it can't distort how
// big a segment reads relative to its true share of the total.
const PIE_GAP = 3;
// Just enough length that a near-zero category still renders as a visible hairline rather
// than a literal 0-length (invisible) dash — not a "readable minimum," since inflating tiny
// slices misrepresents how small they actually are. Segments are otherwise sized exactly
// proportional to value/total, which is the whole point of the chart.
const PIE_MIN_SWEEP = 3;
// Slight rounding on each segment's 4 corners — purely cosmetic, computed as an actual small
// corner radius on the segment's own shape rather than a stroke line-cap, so it never eats
// into (or extends past) the segment's true angular sweep the way a "round" cap does.
const PIE_CORNER = 4;

function PieDonut({ data, centerText, currency }: {
  data: { value: number; color: string; textColor: string; label: string }[];
  centerText?: string;
  currency?: string;
}) {
  const [tooltip, setTooltip] = useState<{ label: string; value: number; textColor: string } | null>(null);
  const wasLongPress = useRef(false);
  const toggleTooltip = (d: { label: string; value: number; textColor: string }) =>
    setTooltip((prev) => (prev?.label === d.label ? null : { label: d.label, value: d.value, textColor: d.textColor }));
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0 || data.length === 0) return null;
  const radius = (PIE_SIZE - PIE_RING) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = PIE_SIZE / 2;
  // Each segment's length comes straight from its true share of the total — PIE_MIN_SWEEP
  // only keeps a near-zero share from disappearing entirely, it doesn't inflate anything
  // already big enough to see. Positions are laid out slot-by-slot (see pieLayout.ts) rather
  // than by raw cumulative value, because several near-zero categories in a row would
  // otherwise all land at virtually the same angle and stack invisibly on top of each other.
  const segments = layoutPieSegments(data, circumference, PIE_GAP, PIE_MIN_SWEEP);
  const paintOrder = [...segments].sort((a, b) => b.len - a.len);
  const outerR = radius + PIE_RING / 2;
  const innerR = radius - PIE_RING / 2;
  return (
    <View style={{ width: PIE_SIZE, height: PIE_SIZE }}>
      <Svg width={PIE_SIZE} height={PIE_SIZE} viewBox={`0 0 ${PIE_SIZE} ${PIE_SIZE}`}>
        <G transform={`rotate(-90, ${center}, ${center})`}>
          {paintOrder.map((d) => {
            const startAngle = -d.offset / radius;
            const endAngle = (-d.offset + d.len) / radius;
            return (
              <Path
                key={d.label}
                d={roundedSegmentPath(center, center, innerR, outerR, startAngle, endAngle, PIE_CORNER)}
                fill={d.color}
                // react-native-svg's web shapes are plain DOM elements: RN press/responder props
                // aren't valid on them (each logs "Unknown event handler property" and never
                // fires), so web gets a DOM click that toggles the tooltip instead. onPress must
                // be an explicit null there — the web shim otherwise overwrites onClick with it.
                {...(Platform.OS === 'web' ? {
                  onPress: null as any,
                  onClick: () => toggleTooltip(d),
                } : {
                  onPressIn: () => { wasLongPress.current = false; },
                  onPress: () => { lightHaptic(); toggleTooltip(d); },
                  onLongPress: () => { wasLongPress.current = true; lightHaptic(); setTooltip({ label: d.label, value: d.value, textColor: d.textColor }); },
                  onPressOut: () => { if (wasLongPress.current) { setTooltip(null); wasLongPress.current = false; } },
                })}
              />
            );
          })}
        </G>
      </Svg>
      <View style={s.pieCenterOverlay}>
        {tooltip ? (
          <View style={s.pieTooltip}>
            <Text style={[s.pieTooltipAmt, { color: tooltip.textColor }]}>{fmtWhole(tooltip.value, currency)}</Text>
            <Text style={s.pieTooltipLabel} numberOfLines={1}>{tooltip.label}</Text>
          </View>
        ) : centerText ? <Text style={s.pieCenterText}>{centerText}</Text> : null}
      </View>
    </View>
  );
}

// A trip or home dashboard's spending by category: the donut on the left with the total in the
// middle, and the legend taking the rest of the width. Amounts are whole numbers.
export function SpendingPie({ data, total, currency }: {
  data: { value: number; color: string; textColor: string; label: string }[];
  total: number;
  currency: string;
}) {
  return (
    <View style={s.pieRow}>
      <PieDonut data={data} centerText={fmtWhole(total, currency)} currency={currency} />
      <View style={s.pieLegend}>
        {data.map(({ label, value, color, textColor }) => (
          <View key={label} style={s.legendRow}>
            <View style={[s.legendDot, { backgroundColor: color }]} />
            <Text style={[s.legendAmt, { color: textColor }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{fmtWhole(value, currency)}</Text>
            <Text style={[s.legendLabel, { color: textColor }]} numberOfLines={1}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// An empty spending donut: the chart's gray ring with 0 in the middle and a note beside it, laid
// out exactly like the real chart + legend so nothing jumps when the first expense arrives.
export function EmptyPie({ currency, text }: { currency: string; text: string }) {
  return (
    <View style={s.pieRow}>
      <View style={s.emptyRing}>
        <Text style={s.emptyCenter}>{fmtWhole(0, currency)}</Text>
      </View>
      <Text style={s.emptyText}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  pieRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingLeft: Spacing.xxxl * 2 + Spacing.md, marginRight: -Spacing.sm, paddingVertical: Spacing.md },
  pieLegend: { flex: 1, gap: 3 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  legendDot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  legendAmt: { ...Type.cardTitle, color: C.text, width: 58 },
  legendLabel: { flex: 1, fontFamily: 'Poppins_500Medium', fontSize: 11, color: C.text },
  emptyRing: { width: PIE_SIZE, height: PIE_SIZE, borderRadius: PIE_SIZE / 2, borderWidth: PIE_RING, borderColor: C.card, alignItems: 'center', justifyContent: 'center' },
  emptyCenter: { ...Type.cardTitle, color: C.textDim },
  emptyText: { ...Type.note, color: C.textDim, flex: 1 },
  pieCenterText: { fontFamily: 'Poppins_900Black', fontSize: 12, color: C.text, textAlign: 'center' },
  // pointerEvents none: the overlay covers the whole chart and would swallow taps on the slices.
  pieCenterOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', pointerEvents: 'none' },
  pieTooltip: { alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, boxShadow: '0px 3px 8px rgba(0,0,0,0.15)', elevation: 5 },
  pieTooltipAmt: { fontFamily: 'Poppins_900Black', fontSize: 13 },
  pieTooltipLabel: { fontFamily: 'Poppins_500Medium', fontSize: 10, color: C.textSub, maxWidth: 80 },
});
