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
const LEGEND_ROW = 23;

function PieDonut({ data, currency }: {
  data: { value: number; color: string; textColor: string; label: string }[];
  currency?: string;
}) {
  const [tooltip, setTooltip] = useState<{ label: string; value: number; color: string } | null>(null);
  const wasLongPress = useRef(false);
  const toggleTooltip = (d: { label: string; value: number; color: string }) =>
    setTooltip((prev) => (prev?.label === d.label ? null : { label: d.label, value: d.value, color: d.color }));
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
                  onLongPress: () => { wasLongPress.current = true; lightHaptic(); setTooltip({ label: d.label, value: d.value, color: d.color }); },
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
            <Text style={s.pieTooltipAmt}>{fmtWhole(tooltip.value, currency)}</Text>
            {/* The slice's dot before its category, as in the legend. */}
            <View style={s.tooltipLabelRow}>
              <View style={[s.legendDot, { backgroundColor: tooltip.color }]} />
              <Text style={s.pieTooltipLabel} numberOfLines={1}>{tooltip.label}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

// A trip or home dashboard's spending by category: the donut on the left, towards the middle (the
// total is the page's, above it), and the legend taking the rest: the categories, muted, then their
// amounts in a column of their own. Amounts are whole numbers.
export function SpendingPie({ data, currency }: {
  data: { value: number; color: string; textColor: string; label: string }[];
  currency: string;
}) {
  return (
    <View style={s.pieRow}>
      <View style={s.donutSide}><PieDonut data={data} currency={currency} /></View>
      {/* Two columns, the categories and then their amounts, each left-aligned. */}
      <View style={s.pieLegend}>
        <View style={s.legendColumn}>
          {data.map(({ label, color }) => (
            <View key={label} style={s.legendRow}>
              <View style={[s.legendDot, { backgroundColor: color }]} />
              <Text style={s.legendLabel} numberOfLines={1}>{label}</Text>
            </View>
          ))}
        </View>
        <View>
          {data.map(({ label, value }) => (
            <View key={label} style={s.legendRow}>
              <Text style={s.legendAmt} numberOfLines={1}>{fmtWhole(value, currency)}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

// An empty spending donut: the chart's ring, empty, with a note beside it, laid out exactly like the
// real chart + legend so nothing jumps when the first expense arrives.
export function EmptyPie({ text }: { text: string }) {
  return (
    <View style={s.pieRow}>
      <View style={s.donutSide}><View style={s.emptyRing} /></View>
      <Text style={[s.pieLegend, s.emptyText]}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  // Nudged right as a whole, but not far.
  pieRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.md, paddingLeft: Spacing.md },
  // The donut against the legend, a little left of the middle; the legend gets the rest.
  donutSide: { flex: 2, alignItems: 'flex-end', paddingRight: Spacing.xxxl },
  pieLegend: { flex: 3, flexDirection: 'row', alignItems: 'center', gap: Spacing.xxxl },
  // As wide as its longest category (up to what fits), so the amounts sit just after it.
  legendColumn: { flexShrink: 1 },
  // A fixed height, so a category and its amount line up across the two columns.
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, height: LEGEND_ROW },
  legendDot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  // The expense rows' muted small print for the category, and their amount's style.
  legendLabel: { ...Type.caption, color: C.textDim, flexShrink: 1 },
  legendAmt: { ...Type.cardTitle, color: C.text },
  emptyRing: { width: PIE_SIZE, height: PIE_SIZE, borderRadius: PIE_SIZE / 2, borderWidth: PIE_RING, borderColor: C.card },
  emptyText: { ...Type.note, color: C.textDim },
  // pointerEvents none: the overlay covers the whole chart and would swallow taps on the slices.
  pieCenterOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', pointerEvents: 'none' },
  pieTooltip: { alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, boxShadow: '0px 3px 8px rgba(0,0,0,0.15)', elevation: 5 },
  pieTooltipAmt: { fontFamily: 'Poppins_900Black', fontSize: 13, color: C.text },
  tooltipLabelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  pieTooltipLabel: { fontFamily: 'Poppins_500Medium', fontSize: 10, color: C.textSub, maxWidth: 80 },
});
