import { useRouter } from 'expo-router';
import { PersonLinksProvider } from '@/components/PersonLinks';
import { PressBtn } from '@/components/PressBtn';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, ScrollView, StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Portal, Snackbar } from 'react-native-paper';
import { ActionPill } from '@/components/ActionPill';
import { Avatar } from '@/components/Avatar';
import { Button, Card, CenteredModal, Divider, Dropdown, DropdownRow, GiftPicker, ShareCardHeader, ShareImageModal, shareCardStyles } from '@/components/design';
import { CheckCircleIcon, ChevronDownCircleIcon, ChevronUpCircleIcon, ReopenIcon, SendIcon } from '@/components/FigmaIcons';
import { BillHeader, FlowSteps } from '@/components/FlowSteps';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { itemDetailLabels } from '@/utils/items';
import { applyGifts, calculateSplits, fmt } from '@/utils/calculator';
import { useMyName, sortWithMeFirst } from '@/utils/sortPeople';
import { fmtDate } from '@/utils/date';
import { lightHaptic, mediumHaptic, successHaptic } from '@/utils/haptics';
import { shareText } from '@/utils/share';
import type { Person, PersonSplit } from '@/types';

// A person's split with any gift applied: `total` is what they actually pay, `giftDelta` how far
// that is from their own items (negative when treated, positive when covering someone).
type BillSplit = PersonSplit & { giftNote?: string; giftDelta?: number };
import { Text } from '@/components/design/Text';
import { joinInviteMessage } from '@/utils/joinCode';

const PERSON_COLORS = AVATAR_PALETTE;

// -- Share image modal ---------------------------------------------------------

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

function BillShareModal({ splits, total, restaurantName, date, colorOffset, joinCode, onClose }: {
  splits: BillSplit[];
  total: number;
  restaurantName?: string;
  date?: string;
  colorOffset?: number;
  joinCode?: string;
  onClose: () => void;
}) {
  const [codeCopied, setCodeCopied] = useState(false);
  const modes: ShareMode[] = splits.length === 1 ? ['full'] : ['short', 'full'];

  const handleShareCode = async () => {
    if (!joinCode) return;
    mediumHaptic();
    const didCopy = await shareText(joinInviteMessage('bill', joinCode));
    if (didCopy) {
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    }
  };

  return (
    <ShareImageModal
      fileName="bill-summary.png"
      onClose={onClose}
      variants={modes.map((m) => ({
        key: m,
        label: m === 'short' ? 'Short' : 'Full',
        content: <ShareCardContent splits={splits} total={total} restaurantName={restaurantName} date={date} mode={m} colorOffset={colorOffset} joinCode={joinCode} />,
        text: splitsAsText(splits, total, m, restaurantName, date),
      }))}
      extra={!!joinCode && (
        <PressBtn style={st.imgModalCodeRow} onPress={handleShareCode} activeOpacity={0.7}>
          <Text style={st.codeRowLabel}>CODE</Text>
          <Text style={st.codeRowValue}>{joinCode}</Text>
          <Text style={st.codeRowAction}>{codeCopied ? 'Copied!' : 'Share'}</Text>
        </PressBtn>
      )}
    />
  );
}


// -- Person card ---------------------------------------------------------------

function PersonCard({ split, index, color, payer, paid, isPayer, onOpenDetail, onMarkPaid, onShare }: {
  split: BillSplit;
  index: number;
  color: { bg: string; text: string };
  payer: Person | null;
  paid: boolean;
  isPayer: boolean;
  onOpenDetail: () => void;
  onMarkPaid: () => void;
  onShare: () => void;
}) {
  const swipeRef = useRef<Swipeable>(null);
  const owes = payer && payer.id !== split.person.id && split.total > 0.005;
  const base = owes
    ? `Pay ${payer!.name}`
    : isPayer
      ? 'Paid the bill'
      : split.itemShares.length > 0 && !split.giftNote
        ? `${split.itemShares.length} item${split.itemShares.length === 1 ? '' : 's'}`
        : null;
  const subtitle = [base, split.giftNote].filter(Boolean).join(' · ') || null;

  return (
    <Swipeable
      ref={swipeRef}
      overshootRight={false}
      renderRightActions={(progress) => (
        <View style={{ flexDirection: 'row' }}>
          {!isPayer && (
            paid ? (
              <ActionPill progress={progress} iconNode={(c) => <ReopenIcon color={c} size={15} />} label="Reopen" color={C.homeBg}
                onPress={() => { lightHaptic(); swipeRef.current?.close(); onMarkPaid(); }} />
            ) : (
              <ActionPill progress={progress} iconNode={(c) => <CheckCircleIcon color={c} size={15} />} label="Paid" color={C.billBg}
                onPress={() => { lightHaptic(); swipeRef.current?.close(); onMarkPaid(); }} />
            )
          )}
          <ActionPill progress={progress} iconNode={(c) => <SendIcon color={c} size={15} />} label="Share" color={C.homeBg}
            onPress={() => { swipeRef.current?.close(); onShare(); }} />
        </View>
      )}
    >
      <Card
        onPress={onOpenDetail}
        pressBorderColor={color.bg}
        style={[paid && st.feedCardClosed, { flex: 1 }]}
      >
        <Avatar name={split.person.name} index={index} twoLetter />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={st.titleRow}>
            <Text style={[st.feedTitle, paid && st.closedTitle, { flex: 1 }]} numberOfLines={1}>
              {split.person.name}
            </Text>
            {paid ? (
              <View style={st.paidAmountRow}>
                <CheckCircleIcon color={C.success} size={13} />
                <Text style={st.paidAmountText}>{fmt(split.total)}</Text>
              </View>
            ) : (
              <Text style={st.feedTotal}>{fmt(split.total)}</Text>
            )}
          </View>
          {!!subtitle && <Text style={st.feedDesc} numberOfLines={1}>{subtitle}</Text>}
        </View>
      </Card>
    </Swipeable>
  );
}

// -- Person detail modal (item breakdown + total + share/pay) ------------------

function PersonDetailModal({ split, index, payer, paid, isPayer, onClose, onMarkPaid, onShare }: {
  split: BillSplit | null;
  index: number;
  payer: Person | null;
  paid: boolean;
  isPayer: boolean;
  onClose: () => void;
  onMarkPaid: () => void;
  onShare: () => void;
}) {
  if (!split) return null;
  const owes = payer && payer.id !== split.person.id;
  const subtitle = owes ? `Pay ${payer!.name}` : isPayer ? 'Paid the bill' : null;

  return (
    <CenteredModal
      visible={!!split}
      onClose={onClose}
      title={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={split.person.name} index={index} size={32} fontSize={12} twoLetter />
          <View style={{ flex: 1 }}>
            <Text style={st.modalPersonName} numberOfLines={1}>{split.person.name}</Text>
            {!!subtitle && <Text style={st.modalPersonSub}>{subtitle}</Text>}
          </View>
        </View>
      }
    >
      <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false}>
        {split.itemShares.map(({ item, share }) => (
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
      </ScrollView>

      <Divider style={st.divider} />

      <View style={{ gap: 2 }}>
        {split.taxShare > 0 && (
          <View style={st.lineRow}>
            <Text style={[st.lineName, { color: C.textSub }]}>Tax</Text>
            <Text style={[st.lineAmt, { color: C.textSub }]}>{fmt(split.taxShare)}</Text>
          </View>
        )}
        {split.tipShare > 0 && (
          <View style={st.lineRow}>
            <Text style={[st.lineName, { color: C.textSub }]}>Tip</Text>
            <Text style={[st.lineAmt, { color: C.textSub }]}>{fmt(split.tipShare)}</Text>
          </View>
        )}
        {!!split.giftDelta && (
          <View style={st.lineRow}>
            <Text style={[st.lineName, { color: C.textSub }]}>{split.giftNote}</Text>
            <Text style={[st.lineAmt, { color: C.textSub }]}>{split.giftDelta < 0 ? `−${fmt(-split.giftDelta)}` : fmt(split.giftDelta)}</Text>
          </View>
        )}
        <View style={st.modalTotalRow}>
          <Text style={st.modalTotalLabel}>Total</Text>
          <Text style={st.modalTotalAmt}>{fmt(split.total)}</Text>
        </View>
      </View>

      <View style={st.expandActions}>
        <Button variant="secondary" size="small" label="Share" icon={<SendIcon color={C.text} size={13} />} onPress={onShare} style={{ flex: 1, backgroundColor: C.homeBg }} />
        {!isPayer && (
          paid ? (
            <Button variant="secondary" size="small" label="Reopen" icon={<ReopenIcon color={C.text} size={13} />} onPress={onMarkPaid} style={{ flex: 1, backgroundColor: C.homeBg }} />
          ) : (
            <Button variant="primary" size="small" label="Paid" icon={<CheckCircleIcon color={C.text} size={13} />} onPress={() => { onMarkPaid(); onClose(); }} style={{ flex: 1, backgroundColor: C.billBg }} />
          )
        )}
      </View>
    </CenteredModal>
  );
}

// -- Screen --------------------------------------------------------------------

export default function SummaryScreen() {
  const router = useRouter();
  const { items, people, tax, tip, extraCharges, paidBy, coveredPeople, coveredBy, setGift, reset, saveSplit, activeTripId, activeHomeId, expenseCategories, homeExpenseCategories, updateRecord, setActiveTripId, restaurantName, receiptDate, savedSplitId, deleteHistory, setPaidBy, history, setPersonPaid, trips, homes } = useSplitStore();
  const payer = paidBy ? people.find((p) => p.id === paidBy) ?? null : null;
  const paymentStatuses = (savedSplitId ? history.find((r) => r.id === savedSplitId)?.paymentStatuses : undefined) ?? [];
  const isPersonPaid = (personId: string) => paymentStatuses.find((ps) => ps.personId === personId)?.paid === true;
  const savedRef = useRef(false);
  const [snackVisible, setSnackVisible] = useState(false);
  const [shareImageVisible, setShareImageVisible] = useState(false);
  const joinCode = savedSplitId ? history.find((r) => r.id === savedSplitId)?.joinCode : undefined;
  const [sharePerson, setSharePerson] = useState<{ split: BillSplit; colorIdx: number } | null>(null);
  const [detailPerson, setDetailPerson] = useState<{ split: BillSplit; colorIdx: number } | null>(null);
  const payerBtnRef = useRef<PressBtn>(null);
  const [payerDropOpen, setPayerDropOpen] = useState(false);
  const [payerDropPos, setPayerDropPos] = useState<{ top: number; right: number } | null>(null);
  // A bill in a trip/home gets a category like any other expense there (it opens here, not in the
  // quick-expense form that has the category picker).
  const catBtnRef = useRef<View>(null);
  const [catDropPos, setCatDropPos] = useState<{ top: number; left: number } | null>(null);
  const savedRecord = savedSplitId ? history.find((r) => r.id === savedSplitId) : undefined;
  const category = savedRecord?.expenseCategory;
  const categories = activeHomeId ? homeExpenseCategories : expenseCategories;
  const showCategory = !!savedSplitId && !!(activeTripId || activeHomeId);
  const pickCategory = (cat: string | undefined) => {
    lightHaptic();
    if (savedSplitId) updateRecord(savedSplitId, { expenseCategory: cat });
    setCatDropPos(null);
  };

  const extraTotal = extraCharges.reduce((s, c) => s + c.amount, 0);
  const subtotal = items.reduce((s, i) => s + i.price, 0);
  const total = subtotal + tax + tip + extraTotal;

  const myName = useMyName();
  const sortedPeople = sortWithMeFirst(people, myName);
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

  useEffect(() => {
    if (!savedRef.current && items.length > 0) {
      savedRef.current = true;
      saveSplit();
      successHaptic();
      setSnackVisible(true);
    }
  }, []);

  const handleDone = () => {
    mediumHaptic();
    const tid = activeTripId;
    setActiveTripId(null);
    reset();
    if (tid) {
      router.dismissAll();
      router.push({ pathname: '/trip/[id]', params: { id: tid } });
    } else {
      router.dismissAll();
    }
  };

  // A trip/home bill shows its trip's/home's links; a standalone tab's people carry their own.
  const groupLinks = (activeTripId ? trips.find((t) => t.id === activeTripId)?.personLinks
    : activeHomeId ? homes.find((h) => h.id === activeHomeId)?.personLinks : undefined) ?? {};
  const personLinks = { ...groupLinks, ...Object.fromEntries(people.flatMap((p) => (p.userId ? [[p.name, p.userId]] : []))) };

  return (
    <SafeAreaView style={st.safe} edges={['bottom']}>
      <PersonLinksProvider value={personLinks}>
      <BillHeader />
      <FlowSteps active={3} />
      <View style={st.totalBanner}>
        <View>
          <Text style={st.totalLabel}>BILL TOTAL</Text>
          <Text style={st.totalAmt}>{fmt(total)}</Text>
        </View>
        <PressBtn
          ref={payerBtnRef}
          style={st.payerDrop}
          onPress={() => {
            lightHaptic();
            if (payerBtnRef.current) {
              payerBtnRef.current.measureInWindow((x, y, w, h) => {
                const sw = Dimensions.get('window').width;
                setPayerDropPos({ top: y + h + 4, right: sw - x - w });
                setPayerDropOpen(true);
              });
            } else {
              setPayerDropOpen((o) => !o);
            }
          }}
          activeOpacity={0.8}
        >
          <Text style={st.payerDropText}>{payer ? `Paid by ${payer.name}` : 'No payer'}</Text>
          {payerDropOpen
            ? <ChevronUpCircleIcon color={C.text} size={15} />
            : <ChevronDownCircleIcon color={C.text} size={15} />}
        </PressBtn>
      </View>

      {showCategory && (
        <View style={st.categoryRow}>
          <PressBtn
            ref={catBtnRef}
            style={st.payerDrop}
            onPress={() => {
              lightHaptic();
              catBtnRef.current?.measureInWindow((x: number, y: number, _w: number, h: number) => setCatDropPos({ top: y + h + 4, left: x }));
            }}
            activeOpacity={0.8}
          >
            <Text style={[st.payerDropText, !category && { color: C.textSub }]}>{category ?? 'Add category'}</Text>
            {catDropPos
              ? <ChevronUpCircleIcon color={C.text} size={15} />
              : <ChevronDownCircleIcon color={C.text} size={15} />}
          </PressBtn>
        </View>
      )}

      <Dropdown visible={!!catDropPos} position={catDropPos} onClose={() => setCatDropPos(null)} style={{ minWidth: 180 }}>
        <DropdownRow
          onPress={() => pickCategory(undefined)}
          divider={false}
          trailing={!category ? <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} /> : undefined}
        >
          <Text style={[st.payerDropItemText, !category && { color: C.primary }]}>No category</Text>
        </DropdownRow>
        {categories.map((cat) => (
          <DropdownRow
            key={cat}
            onPress={() => pickCategory(cat)}
            trailing={category === cat ? <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} /> : undefined}
          >
            <Text style={[st.payerDropItemText, category === cat && { color: C.primary }]}>{cat}</Text>
          </DropdownRow>
        ))}
      </Dropdown>

      <Dropdown visible={payerDropOpen} position={payerDropPos} onClose={() => setPayerDropOpen(false)} style={{ minWidth: 180 }}>
        <DropdownRow
          onPress={() => { lightHaptic(); setPaidBy(null); setPayerDropOpen(false); }}
          divider={false}
          trailing={!paidBy ? <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} /> : undefined}
        >
          <Text style={[st.payerDropItemText, !paidBy && { color: C.primary }]}>No payer</Text>
        </DropdownRow>
        {sortedPeople.map((person, i) => (
          <DropdownRow
            key={person.id}
            onPress={() => { lightHaptic(); setPaidBy(person.id); setPayerDropOpen(false); }}
            divider
            trailing={paidBy === person.id ? <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} /> : undefined}
          >
            <Text style={[st.payerDropItemText, paidBy === person.id && { color: C.primary }]}>{person.name}</Text>
          </DropdownRow>
        ))}
      </Dropdown>

      <ScrollView style={st.scroll} contentContainerStyle={st.content}>
        {splits.map((split, i) => {
          const paid = isPersonPaid(split.person.id);
          return (
            <PersonCard
              key={split.person.id}
              split={split}
              index={i}
              color={PERSON_COLORS[i % PERSON_COLORS.length]}
              payer={payer}
              paid={paid}
              isPayer={split.person.id === paidBy}
              onOpenDetail={() => setDetailPerson({ split, colorIdx: i })}
              onMarkPaid={() => { if (savedSplitId) setPersonPaid(savedSplitId, split.person.id, !paid, !paid ? split.total : 0); }}
              onShare={() => setSharePerson({ split, colorIdx: i })}
            />
          );
        })}

        <GiftPicker
          style={{ marginTop: 8, paddingHorizontal: 4 }}
          people={rawSplits.map((sp) => sp.person.name)}
          colorIndex={(name) => rawSplits.findIndex((sp) => sp.person.name === name)}
          covered={coveredPeople}
          coveredBy={coveredBy}
          onChange={setGift}
          defaultCoverer={payer?.name}
        />
      </ScrollView>

      <View style={[st.footer, { flexDirection: 'row', gap: 10 }]}>
        <Button variant="secondary" size="big" label="Share" icon={<SendIcon color={C.text} size={18} />} onPress={() => setShareImageVisible(true)} style={{ flex: 1 }} />
        <Button variant="primary" size="big" label="Done" onPress={handleDone} style={{ flex: 1 }} />
      </View>

      {shareImageVisible && (
        <BillShareModal
          splits={splits}
          total={total}
          restaurantName={restaurantName ?? undefined}
          date={receiptDate ?? undefined}
          joinCode={joinCode}
          onClose={() => setShareImageVisible(false)}
        />
      )}
      {sharePerson && (
        <BillShareModal
          splits={[sharePerson.split]}
          total={sharePerson.split.total}
          restaurantName={restaurantName ?? undefined}
          date={receiptDate ?? undefined}
          colorOffset={sharePerson.colorIdx}
          joinCode={joinCode}
          onClose={() => setSharePerson(null)}
        />
      )}

      <PersonDetailModal
        split={detailPerson?.split ?? null}
        index={detailPerson?.colorIdx ?? 0}
        payer={payer}
        paid={detailPerson ? isPersonPaid(detailPerson.split.person.id) : false}
        isPayer={detailPerson?.split.person.id === paidBy}
        onClose={() => setDetailPerson(null)}
        onMarkPaid={() => {
          if (!detailPerson || !savedSplitId) return;
          const id = detailPerson.split.person.id;
          const wasPaid = isPersonPaid(id);
          setPersonPaid(savedSplitId, id, !wasPaid, !wasPaid ? detailPerson.split.total : 0);
        }}
        onShare={() => { if (detailPerson) { setSharePerson(detailPerson); setDetailPerson(null); } }}
      />

      <Portal>
        <Snackbar
          visible={snackVisible}
          onDismiss={() => setSnackVisible(false)}
          duration={2500}
          style={st.snackbar}
          action={{ label: 'OK', onPress: () => setSnackVisible(false), textColor: C.primary }}
        >
          Split saved to history
        </Snackbar>
      </Portal>
      </PersonLinksProvider>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  totalBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  totalLabel: { ...Type.fieldLabel, color: C.textSub },
  totalAmt: { ...Type.h2, color: C.text, lineHeight: 30 },
  categoryRow: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 10 },
  payerDrop: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: C.card },
  payerDropText: { ...Type.pillLabel, color: C.text },
  payerDropItemText: { ...Type.labelMedium, color: C.text },


  scroll: { flex: 1 },
  content: { padding: 16, gap: 10, paddingBottom: 16 },

  feedCardClosed: { opacity: 0.5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  feedTitle: { ...Type.cardTitle, color: C.text },
  closedTitle: { color: C.textDim },
  feedDesc: { ...Type.cardDesc, color: C.textSub, marginTop: -2 },
  feedTotal: { ...Type.cardTitle, color: C.text },
  paidAmountRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  paidAmountText: { ...Type.cardTitle, color: C.textSub, textDecorationLine: 'line-through' },

  divider: { backgroundColor: C.border, marginVertical: 8 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  lineName: { flex: 1, color: C.text, ...Type.cardDesc },
  lineSplitBadge: { backgroundColor: C.border, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, flexShrink: 0 },
  lineSplitText: { color: C.textSub, fontFamily: 'Poppins_500Medium', fontSize: 11 },
  lineAmt: { color: C.text, ...Type.pillLabel },
  lineModifiers: { color: C.textDim, ...Type.caption, marginLeft: 8, marginTop: -2, marginBottom: 2 },
  expandActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  taxTipRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  taxTipLabel: { flex: 1, color: C.textDim, ...Type.cardDesc },


  footer: { padding: 16, paddingTop: 8, gap: 8 },
  snackbar: { backgroundColor: C.card, marginBottom: 8 },

  modalPersonName: { ...Type.cardTitle, color: C.text },
  modalPersonSub: { ...Type.cardDesc, color: C.textSub, marginTop: 1 },
  modalTotalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  modalTotalLabel: { ...Type.cardTitle, color: C.text },
  modalTotalAmt: { fontFamily: 'Poppins_900Black', fontSize: 18, color: C.text },

  // Share image modal
  imgModalCodeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  codeRowLabel: { ...Type.fieldLabel, color: C.textDim },
  codeRowValue: { flex: 1, ...Type.cardTitle, color: C.text, letterSpacing: 1 },
  codeRowAction: { ...Type.pillLabel, color: C.primary },
  shareItems: { gap: 2, marginTop: 4 },
});
