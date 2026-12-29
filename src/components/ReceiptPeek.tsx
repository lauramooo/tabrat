import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Reanimated, { LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PersonLinksProvider } from '@/components/PersonLinks';
import { AskHowToPayButton, Chevron, CopiedToastHost, MENU_PILL_HEIGHT, MENU_PILL_ICON, MenuPill, ModalBackdrop, useCopy } from '@/components/design';
import { useAskHowToPay, type PayTarget } from '@/components/design/Receipts';
import { CopyIcon, PayAppLogoIcon } from '@/components/FigmaIcons';
import { FanRise, useFanMotion } from '@/components/design/fanMotion';
import { ReceiptFrame } from '@/components/design/ShareImageModal';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { lightHaptic } from '@/utils/haptics';
import { openPayApp } from '@/utils/payMethods';

export type PeekAction<K extends string> = {
  key: K; label: string;
  Icon: (p: { color?: string; size?: number }) => React.ReactNode;
};

/**
 * One of More's options. `go` closes the peek and hands its key on, as a main pill does (Settle, Nudge); `pay` is a
 * rat you owe, standing for their own pills, kept in the peek: Copy their handle and Open their app, or — when they
 * haven't said how they like to be paid — Ask how to pay.
 */
export type PeekMore<K extends string> =
  | ({ kind: 'go' } & PeekAction<K>)
  | { kind: 'pay'; target: PayTarget; /** Name them on Ask, when several could be asked. */ named: boolean;
      currency?: string; about?: Parameters<typeof useAskHowToPay>[1] };

// The pills over it moving up and down as More's list opens under them and goes.
const SLIDE = LinearTransition.duration(220);

// Room for More's whole list, however many rats there are to pay.
const MAX_MORE = 16;

/**
 * Your receipt on its own over the dimmed page — no card, never cropped (the screen scrolls) — with its ways on as pink
 * pills (`C.overlayPill`) laid over it at the bottom right like a fan menu from the right, springing in as one does. A bill's (`BillPeek`) and a trip's
 * or home's (`GroupPeek`), opened from a list. The pills stand in one right-aligned column on the page margin. With `more`, the last pill is More with a chevron: its options open under it
 * from the bottom of the screen, pushing the pills up, springing in nearest first as a fan menu's do, and tapping it again (or round the receipt) puts them away. Tapping the dim closes it; a pill closes it and, once it has faded,
 * hands its key to `onClosed` (iOS won't present the next page or sheet over a pop-up still closing).
 */
export function ReceiptPeek<K extends string>({ actions, more = [], personLinks, onClosed, children }: {
  /** Top to bottom, above More. */
  actions: PeekAction<K>[];
  /** More's options, top to bottom under More; none, and there's no More. */
  more?: PeekMore<K>[];
  personLinks: Record<string, string>;
  onClosed: (next: K | null) => void;
  /** The receipt's content, drawn in the receipt's frame. */
  children: React.ReactNode;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const [visible, setVisible] = useState(true);
  const [next, setNext] = useState<K | null>(null);
  const close = (to: K | null) => {
    setNext(to);
    setVisible(false);
    if (Platform.OS !== 'ios') onClosed(to);
  };
  // The pills spring in as a fan menu's do (fanMotion.tsx), the bottom one first.
  const pills = actions.length + (more.length ? 1 : 0);
  const { pop, rise } = useFanMotion(Math.max(pills, 1));
  useEffect(() => rise(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [moreOpen, setMoreOpen] = useState(false);
  // Room under a long receipt's end, so it can be scrolled up clear of the pills over it.
  const pillsRoom = pills * (MENU_PILL_HEIGHT + Spacing.sm);
  // Round the receipt: More's list goes away first, then the peek.
  const tapAround = () => (moreOpen ? setMoreOpen(false) : close(null));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => close(null)} onDismiss={() => onClosed(next)}>
      <PersonLinksProvider value={personLinks}>
      <CopiedToastHost>
      <ModalBackdrop dim style={s.backdrop} onPress={() => {}}>
        {/* The whole receipt, as tall as it is: the screen scrolls when it's taller, never the receipt cropped. Tapping
            round it closes; the pills are laid over it, not under the backdrop's closing tap (a tap on one would reach
            that too and close it to nowhere, as FanMenu's FanDim avoids). */}
        <ScrollView style={s.fill} contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator={false}>
          {/* The room round the receipt is this Pressable's own padding, so a tap anywhere off the receipt closes. */}
          <Pressable style={[s.around, { paddingTop: top + Spacing.lg, paddingBottom: bottom + Spacing.lg + pillsRoom }]} onPress={tapAround} accessibilityLabel="Close">
            <Pressable onPress={() => {}}>
              <ReceiptFrame>{children}</ReceiptFrame>
            </Pressable>
          </Pressable>
        </ScrollView>
        {/* Over the receipt, at the bottom right on the page margin, like a fan menu from the right; More's list under it. */}
        <View style={[s.pills, { bottom: bottom + Spacing.lg }]} pointerEvents="box-none">
          {/* Glides up as More's list opens under it, and back down as it goes. */}
          <Reanimated.View style={s.column} pointerEvents="box-none" layout={SLIDE}>
            {actions.map((a, i) => (
              <FanRise key={a.key} v={pop[pills - 1 - i]} from="below">
                <MenuPill fill={C.overlayPill} pressBorderColor={C.stampOwe} label={a.label} icon={<a.Icon color={C.text} size={MENU_PILL_ICON} />}
                  onPress={() => { lightHaptic(); close(a.key); }} />
              </FanRise>
            ))}
            {more.length > 0 && (
              <FanRise v={pop[0]} from="below">
                <MenuPill fill={C.overlayPill} pressBorderColor={C.stampOwe} label={moreOpen ? 'Less' : 'More'}
                  trailing={<Chevron direction={moreOpen ? 'up' : 'down'} />}
                  onPress={() => { lightHaptic(); setMoreOpen((o) => !o); }} />
              </FanRise>
            )}
          </Reanimated.View>
          {more.length > 0 && <MoreList items={more} open={moreOpen} onGo={(key) => { lightHaptic(); close(key); }} />}
        </View>
      </ModalBackdrop>
      </CopiedToastHost>
      </PersonLinksProvider>
    </Modal>
  );
}

/** More's Copy their handle, on the dim: the pill says just Copied! for a moment after. */
function CopyPill({ label, text }: { label: string; text: string }) {
  const { copied, copy } = useCopy();
  return (
    <MenuPill fill={C.overlayPill} pressBorderColor={C.stampOwe} label={label}
      icon={<CopyIcon color={C.text} size={MENU_PILL_ICON} />} copied={copied}
      onPress={() => { void copy(text); }} />
  );
}

/**
 * More's options, under More at the bottom of the screen (the pills above moving up to make room): they spring up from
 * the bottom one after another, nearest More first, and drop back down farthest first as it closes (fanMotion.tsx). Drawn inside the peek, so a copy's Copied! and an ask's toast show over it.
 */
function MoreList<K extends string>({ items, open, onGo }: { items: PeekMore<K>[]; open: boolean; onGo: (key: K) => void }) {
  const { pop, rise, drop } = useFanMotion(MAX_MORE);
  // Still drawn while it drops away: set as it closes (during render, not in an effect).
  const [dropping, setDropping] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) { setWasOpen(open); setDropping(!open); }
  const pills: { key: string; node: React.ReactNode }[] = items.flatMap((m) => {
    if (m.kind === 'go') {
      return [{ key: m.key, node: (
        <MenuPill fill={C.overlayPill} pressBorderColor={C.stampOwe} label={m.label} icon={<m.Icon color={C.text} size={MENU_PILL_ICON} />}
          onPress={() => onGo(m.key)} />
      ) }];
    }
    const x = m.target;
    if (!x.method) {
      return x.userId || x.guest ? [{ key: `ask:${x.name}`, node: <AskPill m={m} /> }] : [];
    }
    const method = x.method;
    return [
      { key: `copy:${x.name}`, node: (
        <CopyPill label={`Copy ${x.name}’s ${method.name}`} text={method.handle} />
      ) },
      // Zelle lives inside a bank's app: there's no app of its own to open.
      ...(method.app === 'zelle' ? [] : [{ key: `open:${x.name}`, node: (
        <MenuPill fill={C.overlayPill} pressBorderColor={C.stampOwe} label={`Open ${method.name}`}
          icon={<PayAppLogoIcon app={method.app} size={MENU_PILL_ICON} />}
          onPress={() => { lightHaptic(); void openPayApp(method, x.amount); }} />
      ) }]),
    ];
  }).slice(0, MAX_MORE);
  const n = pills.length;
  useEffect(() => {
    if (open) return rise(n);
    if (dropping) drop(n, () => setDropping(false));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // A rat's pay app arriving while it's open: its pills are simply there.
  useEffect(() => { if (open) pop.slice(0, n).forEach((v) => v.setValue(1)); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open && !dropping) return null;
  return (
    <View style={s.more} pointerEvents={open ? 'box-none' : 'none'}>
      {pills.map((p, i) => (
        <FanRise key={p.key} v={pop[i]} from="below">{p.node}</FanRise>
      ))}
    </View>
  );
}

/** Ask how to pay, the one button for it, as a pill on the dim. */
function AskPill<K extends string>({ m }: { m: Extract<PeekMore<K>, { kind: 'pay' }> }) {
  const ask = useAskHowToPay(m.currency, m.about);
  return <AskHowToPayButton onDim who={m.named ? m.target.name : undefined} onPress={() => { void ask(m.target); }} />;
}

const s = StyleSheet.create({
  backdrop: { flex: 1 },
  fill: { flex: 1 },
  // A short receipt sits in the middle of the screen; a tall one starts at the top and scrolls.
  scrollContent: { flexGrow: 1 },
  around: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing.screen },
  // A fan menu's column: right-aligned on the page margin, its pills a fan menu's distance apart.
  pills: { position: 'absolute', right: Spacing.screen, left: Spacing.screen, alignItems: 'flex-end', gap: Spacing.sm },
  column: { alignItems: 'flex-end', gap: Spacing.sm },
  more: { alignItems: 'flex-end', gap: Spacing.sm },
});
