import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { PayAppLogoIcon, SendIcon, type PayAppLogoId } from '@/components/FigmaIcons';
import { appOf, displayHandle, type PayAppId } from '@/components/PayPreferences';
import { IconBadge, MENU_PILL_ICON, MenuPill, SnapCarousel, TagChip, type SnapCarouselHandle } from '@/components/design';
import { useSnapDistance } from '@/components/design/SnapCarousel';
import { WALLET_LIFT } from '@/components/design/WalletStack';
import { Text } from '@/components/design/Text';
import { C, CHIP_PALETTE } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { mediumHaptic } from '@/utils/haptics';
import { ownPayPageUrl } from '@/utils/payMethods';
import { shareText } from '@/utils/share';

/** A pay app's pass colour in a wallet, by its place in the stack, so every wallet colours its passes alike. */
export const payPassColor = (i: number) => CHIP_PALETTE[i % CHIP_PALETTE.length];

/** A pay card's width for its height, as a bank card's. */
export const PAY_CARD_RATIO = 1.586;
const CARD_LOGO = 18;

/**
 * A pay app as a card, as Apple Pay shows a bank card (`PayWallet`): its logo top left, Preferred top right on the
 * preferred one, and at the bottom the app's name over your handle (red while it's still to fill in). Finished like
 * metal: lit from its top corner, shaded at the far one, a bright edge, and a glint that sweeps across it as the
 * wallet is swiped (`useSnapDistance`; still, outside a carousel).
 */
export function PayPassCard({ app, name, handle, missing, preferred, bg, width }: {
  app: PayAppLogoId; name: string; handle: string; missing?: boolean; preferred?: boolean; bg: string; width: number;
}) {
  const height = Math.round(width / PAY_CARD_RATIO);
  return (
    // The shadow on the outside, the sheen clipped to the card's corners inside.
    <View style={[s.cardLift, { width, height }]}>
      <View style={[s.card, { backgroundColor: bg }]}>
        <LinearGradient colors={[C.sheenSoft, C.sheenClear, C.sheenShade]} locations={[0, 0.45, 1]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <Glint width={width} height={height} />
        <View style={s.cardTop}>
          <IconBadge bg={C.white} size={CARD_LOGO + Spacing.md}><PayAppLogoIcon app={app} size={CARD_LOGO} /></IconBadge>
          {preferred && <TagChip label="Preferred" tone="yellow" />}
        </View>
        <View>
          <Text style={s.cardName} numberOfLines={1}>{name}</Text>
          <Text style={[s.cardHandle, missing && s.missing]} numberOfLines={1}>{handle}</Text>
        </View>
      </View>
    </View>
  );
}

// The glint: a slanted band of light, resting over the card's top-left corner, that slides right across it as the
// card is swiped left into the middle and on out the other side.
const GLINT_SHARE = 0.45;
const GLINT_SLANT = '20deg';
const GLINT_REST = -0.3;
const GLINT_TRAVEL = 1.3;

function Glint({ width, height }: { width: number; height: number }) {
  const distance = useSnapDistance();
  const band = Math.round(width * GLINT_SHARE);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: (GLINT_REST + (distance?.get() ?? 0) * GLINT_TRAVEL) * width },
      { rotate: GLINT_SLANT },
    ],
  }));
  return (
    <Animated.View pointerEvents="none" style={[s.glint, { width: band, height: height * 2, top: -height / 2, left: (width - band) / 2 }, style]}>
      <LinearGradient colors={[C.sheenClear, C.sheen, C.sheenClear]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

// As Apple Pay's: the middle card a little over two fifths of the screen, the ones either side shrunk well down and
// set this far from it (centre to centre), so a strip of each shows past its edges — and their outer edges stay inside
// the page's margins on any phone.
const CARD_SHARE = 0.42;
const SIDE_SCALE = 0.65;
const STEP = 0.475;

// The middle card biggest and in front, the ones either side smaller and tucked flat behind it (as Apple Pay's —
// no 3D turn, which would bring their inner edges forward through the middle card). Cards further
// out wait behind those, fading out, rather than running on towards the screen's edge. Drawn from how far each card
// is from the middle (a worklet: 0 in the middle, ±1 one away); `step` is the distance between two cards' centres.
const tuckBehind = (step: number) => (distance: number) => {
  'worklet';
  const away = Math.abs(distance);
  const held = Math.max(-1, Math.min(1, distance));
  return {
    zIndex: Math.round(100 - away * 10),
    opacity: interpolate(away, [1, 1.6], [1, 0], Extrapolation.CLAMP),
    transform: [
      { translateX: (distance - held) * step },
      { scale: interpolate(away, [0, 1], [1, SIDE_SCALE], Extrapolation.CLAMP) },
    ],
  };
};

export interface PayCard {
  app: PayAppLogoId; name: string;
  /** As shown: `displayHandle`, or what to ask for where there's none yet (then `missing`). */
  handle: string; missing?: boolean; preferred?: boolean;
}

/**
 * A wallet of pay apps — yours in Settings → Money, a rat's on their page — as Apple Pay shows bank cards: a
 * `PayPassCard` per app side by side (the shared `SnapCarousel`), the one in focus in the middle of the screen. The
 * preferred one sits in the middle of the row with the others either side of it, and starts in focus; swipe to bring
 * another in, or tap one at the side. `actions` are the ways of the card in focus, centred under it: Edit on the left,
 * the main one, Share, last on the right. Runs edge to edge,
 * past the page's own margins (`Spacing.screen` — a parent with other padding would be off-centre).
 */
export function PayWallet({ cards, actions }: { cards: PayCard[]; actions?: (app: PayAppLogoId) => React.ReactNode }) {
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = Math.round(screenWidth * CARD_SHARE);
  const step = Math.round(cardWidth * STEP);
  const itemStyle = useMemo(() => tuckBehind(step), [step]);
  const ref = useRef<SnapCarouselHandle>(null);
  // The preferred card in the middle, half the rest before it and half after.
  const others = cards.filter((c) => !c.preferred);
  const first = cards.find((c) => c.preferred);
  const before = Math.floor(others.length / 2);
  const row = first ? [...others.slice(0, before), first, ...others.slice(before)] : cards;
  const startAt = first ? before : Math.floor((row.length - 1) / 2);
  // Back to the preferred one whenever the apps or the preferred one change.
  const resetKey = row.map((c) => `${c.app}${c.preferred ? '*' : ''}`).join();
  const [focus, setFocus] = useState({ key: resetKey, index: startAt });
  if (focus.key !== resetKey) setFocus({ key: resetKey, index: startAt });
  const focused = row[Math.min(focus.index, row.length - 1)];
  const ways = focused && actions?.(focused.app);

  return (
    <View>
      <View style={s.carousel}>
        <SnapCarousel ref={ref} lead={Math.round((screenWidth - cardWidth) / 2)} gap={step - cardWidth}
          initialIndex={startAt} resetKey={resetKey} scrollEnabled={row.length > 1} itemStyle={itemStyle}
          onFocus={(index) => setFocus({ key: resetKey, index })}>
          {row.map((c, i) => (
            <Pressable key={c.app} accessibilityRole="button" accessibilityLabel={`${c.name}, ${c.handle}`}
              onPress={() => ref.current?.scrollToIndex(i)}>
              <PayPassCard {...c} bg={payPassColor(i)} width={cardWidth} />
            </Pressable>
          ))}
        </SnapCarousel>
      </View>
      {!!ways && <View style={s.ways}>{ways}</View>}
    </View>
  );
}

/**
 * What a wallet's Share sends: whose handle it is ("me", or a rat's real name — never a nickname), the app and the
 * handle, then the page on the app where it has one, to tap and pay.
 */
export function payShareMessage(app: PayAppId, handle: string, who = 'me') {
  const h = handle.trim();
  const url = ownPayPageUrl(app, h);
  return `Pay ${who} on ${appOf(app).name}: ${displayHandle(h)}${url ? `\n${url}` : ''}`;
}

/** Share for a card on the dimmed page (a rat's Wallet), as a pill (a receipt peek's): opens the share sheet. */
export function SharePayPill({ message }: { message: string }) {
  return (
    <MenuPill fill={C.overlayPill} pressBorderColor={C.stampOwe} label="Share"
      icon={<SendIcon color={C.text} size={MENU_PILL_ICON} />}
      onPress={() => { mediumHaptic(); void shareText(message); }} />
  );
}

const s = StyleSheet.create({
  cardLift: { borderRadius: Radius.lg, ...WALLET_LIFT, shadowOpacity: 0.18, shadowOffset: { width: 0, height: 4 } },
  // A bright edge, as light catches a metal card's rim.
  card: { flex: 1, borderRadius: Radius.lg, overflow: 'hidden', padding: Spacing.md, justifyContent: 'space-between', borderWidth: 1, borderColor: C.wash },
  glint: { position: 'absolute' },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  cardName: { ...Type.caption, color: C.text },
  cardHandle: { ...Type.cardTitle, color: C.text },
  missing: { color: C.errorPressed },
  // Edge to edge, with room for the cards' shadows.
  carousel: { marginHorizontal: -Spacing.screen, paddingVertical: Spacing.md },
  ways: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.sm, marginTop: Spacing.sm },
});
