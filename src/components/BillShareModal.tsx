import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Button, Divider, ShareCardHeader, ShareImageModal, shareCardStyles } from '@/components/design';
import { SendIcon } from '@/components/FigmaIcons';
import { TabCodeRow, useSendText } from '@/components/ShareCodeModal';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import type { PersonSplit } from '@/types';
import { applyGifts, calculateSplits, fmt } from '@/utils/calculator';
import { fmtDate } from '@/utils/date';
import { itemDetailLabels } from '@/utils/items';
import { generateJoinCode, joinInviteMessage } from '@/utils/joinCode';
import { useMyName } from '@/utils/sortPeople';

// A person's split with any gift applied: `total` is what they actually pay, `giftDelta` how far
// that is from their own items (negative when treated, positive when covering someone).
export type BillSplit = PersonSplit & { giftNote?: string; giftDelta?: number };

/** The open bill's split for each person (me first), before gifts and after. */
export function useBillSplits() {
  const { items, people, tax, tip, extraCharges, coveredPeople, coveredBy } = useSplitStore();
  const extraTotal = extraCharges.reduce((s, c) => s + c.amount, 0);
  const total = items.reduce((s, i) => s + i.price, 0) + tax + tip + extraTotal;
  const myName = useMyName();
  const rawSplits = useMemo(
    () => {
      const lo = myName?.toLowerCase();
      const raw = calculateSplits(items, people, tax, tip, extraTotal);
      return [...raw].sort((a, b) => {
        if (lo && a.person.name.toLowerCase() === lo) return -1;
        if (lo && b.person.name.toLowerCase() === lo) return 1;
        return a.person.name.localeCompare(b.person.name);
      });
    },
    [items, people, tax, tip, extraTotal, myName],
  );
  // What everyone actually pays once any gift is applied — the same math the saved bill uses.
  const splits = useMemo(() => {
    const gifted = applyGifts(rawSplits.map((sp) => ({ name: sp.person.name, amount: sp.total })), coveredPeople, coveredBy);
    const treated = coveredPeople.filter((n) => gifted.some((g) => g.name === n));
    return rawSplits.map((sp, i): BillSplit => {
      const total = gifted[i].amount;
      const giftDelta = total - sp.total;
      if (Math.abs(giftDelta) < 0.005) return sp;
      return {
        ...sp,
        total,
        giftDelta,
        giftNote: treated.includes(sp.person.name) ? `Treated by ${coveredBy.join(' & ')}` : `Covering ${treated.join(' & ')}`,
      };
    });
  }, [rawSplits, coveredPeople, coveredBy]);
  return { rawSplits, splits, total };
}

function ShareCardContent({ splits, total, restaurantName, date, mode, colorOffset = 0, joinCode }: {
  splits: BillSplit[]; total: number; restaurantName?: string; date?: string; mode: 'short' | 'full'; colorOffset?: number; joinCode?: string;
}) {
  return (
    <>
      <ShareCardHeader title={restaurantName} subtitle={date ? fmtDate(date) || date : undefined} code={joinCode} />
      {splits.map((s, i) => (
        <View key={s.person.id}>
          <View style={shareCardStyles.row}>
            <Avatar name={s.person.name} index={colorOffset + i} size={32} twoLetter />
            <Text style={shareCardStyles.personName}>{s.person.name}</Text>
            {mode === 'short' && <Text style={shareCardStyles.bigAmount}>{fmt(s.total)}</Text>}
          </View>
          {mode === 'full' && s.itemShares.length > 0 && (
            <View style={st.shareItems}>
              {s.itemShares.map(({ item, share }) => (
                <View key={item.id}>
                  <View style={st.lineRow}>
                    <Text style={st.lineName} numberOfLines={1}>{item.name}</Text>
                    {item.assignedTo.length > 1 && (
                      <View style={st.lineSplitBadge}>
                        <Text style={st.lineSplitText}>÷{item.assignedTo.length}</Text>
                      </View>
                    )}
                    <Text style={st.lineAmt}>{fmt(share)}</Text>
                  </View>
                  {itemDetailLabels(item).length > 0 && (
                    <Text style={st.lineModifiers} numberOfLines={1}>{itemDetailLabels(item).join(', ')}</Text>
                  )}
                </View>
              ))}
              <Divider style={st.divider} />
              {s.taxShare > 0 && (
                <View style={st.lineRow}>
                  <Text style={[st.lineName, { color: C.textSub }]}>Tax</Text>
                  <Text style={[st.lineAmt, { color: C.textSub }]}>{fmt(s.taxShare)}</Text>
                </View>
              )}
              {s.tipShare > 0 && (
                <View style={st.lineRow}>
                  <Text style={[st.lineName, { color: C.textSub }]}>Tip</Text>
                  <Text style={[st.lineAmt, { color: C.textSub }]}>{fmt(s.tipShare)}</Text>
                </View>
              )}
              <View style={st.modalTotalRow}>
                <Text style={st.modalTotalLabel}>Total</Text>
                <Text style={st.modalTotalAmt}>{fmt(s.total)}</Text>
              </View>
            </View>
          )}
          {i < splits.length - 1 && <View style={shareCardStyles.sep} />}
        </View>
      ))}
      {splits.length > 1 && (
        <>
          <Divider style={[st.divider, { marginTop: 12 }]} />
          <View style={[st.modalTotalRow, { marginTop: 2 }]}>
            <Text style={st.modalTotalLabel}>Bill total</Text>
            <Text style={st.modalTotalAmt}>{fmt(total)}</Text>
          </View>
        </>
      )}
    </>
  );
}

type ShareMode = 'short' | 'full';

// Plain-text version of the share card — the fallback when the image can't be made.
function splitsAsText(splits: BillSplit[], total: number, mode: ShareMode, restaurantName?: string, date?: string) {
  const header = [restaurantName || 'Bill summary', date ? fmtDate(date) || date : ''].filter(Boolean).join(' — ');
  const people = splits.map((s) => {
    const line = `${s.person.name}: ${fmt(s.total)}`;
    if (mode === 'short' || s.itemShares.length === 0) return line;
    const items = s.itemShares.map(({ item, share }) => `  • ${item.name} ${fmt(share)}`);
    const extras = [s.taxShare > 0 ? `  • Tax ${fmt(s.taxShare)}` : '', s.tipShare > 0 ? `  • Tip ${fmt(s.tipShare)}` : ''].filter(Boolean);
    return [line, ...items, ...extras].join('\n');
  });
  return [header, '', ...people, '', `Total: ${fmt(total)}`].join('\n');
}

/**
 * The one share sheet for a bill, from its ⋮ menu and its Split step: the receipt (short or full) as
 * an image, and the tab code and link. `personId` narrows it to that person's receipt. A bill in a
 * trip or home invites to that trip or home.
 */
export function BillShareModal({ personId, onClose }: { personId?: string; onClose: () => void }) {
  const { restaurantName, receiptDate, savedSplitId, history, trips, homes, activeTripId, activeHomeId, saveSplit, updateRecord } = useSplitStore();
  const all = useBillSplits();
  const at = all.splits.findIndex((s) => s.person.id === personId);
  const splits = at < 0 ? all.splits : [all.splits[at]];
  const total = at < 0 ? all.total : splits[0].total;

  const record = history.find((r) => r.id === savedSplitId);
  const trip = trips.find((t) => t.id === (record?.tripId ?? activeTripId));
  const home = homes.find((h) => h.id === (record?.homeId ?? activeHomeId));
  const group = trip ?? home;
  const kind = trip ? 'trip' : home ? 'home' : 'bill';
  const code = group ? group.joinCode : record?.joinCode;

  // A bill of its own gets its code the first time it's shared, if saving it didn't give it one.
  useEffect(() => {
    if (!savedSplitId) saveSplit();
    else if (record && !record.tripId && !record.homeId && !record.joinCode) updateRecord(record.id, { joinCode: generateJoinCode() });
  }, [savedSplitId, record, saveSplit, updateRecord]);

  const { send, ways } = useSendText();
  const modes: ShareMode[] = splits.length === 1 ? ['full'] : ['short', 'full'];
  const date = receiptDate || undefined;
  const name = restaurantName || undefined;

  return (
    <ShareImageModal
      title="Share bill"
      fileName="bill-summary.png"
      onClose={onClose}
      variants={modes.map((m) => ({
        key: m,
        label: m === 'short' ? 'Short' : 'Full',
        content: <ShareCardContent splits={splits} total={total} restaurantName={name} date={date} mode={m} colorOffset={Math.max(at, 0)} joinCode={code} />,
        text: splitsAsText(splits, total, m, name, date),
      }))}
      extra={!!code && <TabCodeRow code={code} />}
      actions={!!code && (ways ?? (
        <Button variant="secondary" size="small" label="Share link" icon={<SendIcon color={C.text} size={13} />}
          onPress={() => send(joinInviteMessage(kind, code, group?.name))} />
      ))}
    />
  );
}

const st = StyleSheet.create({
  divider: { backgroundColor: C.border, marginVertical: 8 },
  lineAmt: { color: C.text, ...Type.pillLabel },
  lineModifiers: { color: C.textDim, ...Type.caption, marginLeft: 8, marginTop: -2, marginBottom: 2 },
  lineName: { flex: 1, color: C.text, ...Type.cardDesc },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  lineSplitBadge: { backgroundColor: C.border, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, flexShrink: 0 },
  lineSplitText: { color: C.textSub, fontFamily: 'Poppins_500Medium', fontSize: 11 },
  modalTotalAmt: { fontFamily: 'Poppins_900Black', fontSize: 18, color: C.text },
  modalTotalLabel: { ...Type.cardTitle, color: C.text },
  modalTotalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  shareItems: { gap: 2, marginTop: 4 },
});
