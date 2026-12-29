import { Fragment, useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { CopyIcon, PayAppLogoIcon } from '@/components/FigmaIcons';
import { displayHandle } from '@/components/PayPreferences';
import { PressBtn } from '@/components/PressBtn';
import { CopiedTag, Divider, IconBadge, TagChip, useCopy } from '@/components/design';
import { Text } from '@/components/design/Text';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fetchAccountUsername } from '@/lib/accountPhotos';
import { useSplitStore } from '@/store/useSplitStore';
import type { Person } from '@/types';
import { useAllPayMethods } from '@/utils/payMethods';

const PHOTO = 64;
const LOGO = 20;
// As wide as Profile's yellow card would be on a small phone; narrower than the screen so it reads as part of the fan.
const MAX_WIDTH = 320;

/**
 * A rat's details, at the top of the fan menu that opens when you tap them on the Rats tab: their photo, name and
 * @username (and your nickname for them), and every payment app they've added (the preferred one first), each with a copy button.
 * Tapping a copy button shows the pop-up's own "Copied!" chip.
 */
export function RatInfoCard({ rat, index, fill }: {
  rat: Person; index: number;
  /** As wide as what holds it (the Edit rat sheet), rather than the fan menu's fixed width. */
  fill?: boolean;
}) {
  const win = useWindowDimensions();
  const username = useAccountUsername(rat.userId);

  const tone = AVATAR_PALETTE[index % AVATAR_PALETTE.length];
  // The photo Avatar shows for them: their account's, once linked.
  const photo = useSplitStore((s) => (rat.userId ? s.accountPhotos[rat.userId] : null));
  return (
    <View style={[s.card, { backgroundColor: tone.bg }, !fill && { width: Math.min(MAX_WIDTH, win.width - Spacing.screen * 2) }]}>
      <View style={s.head}>
        {/* A photo as it is; the initials ringed in the card's darker shade. */}
        <View style={[s.photo, !photo && { borderColor: tone.text }]}><Avatar name={rat.name} index={index} size={PHOTO} fontSize={26} /></View>
        <View style={s.who}>
          {/* Their own name; the nickname you gave them, said as yours, under it. */}
          {/* `full`: first and last name, not the first name alone shown elsewhere. */}
          <Text full style={s.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{rat.name}</Text>
          {!!rat.nickname && <Text full style={s.sub} numberOfLines={1}>{`Nickname: ${rat.nickname}`}</Text>}
          {username ? (
            <View style={s.copyRow}>
              <Text style={s.sub} numberOfLines={1}>@{username}</Text>
              <CopyButton text={`@${username}`} accessibilityLabel="Copy username" />
            </View>
          ) : !rat.userId && <Text style={s.sub} numberOfLines={1}>Guest · not on Tab Rat yet</Text>}
        </View>
      </View>

      <RatPayApps rat={rat} line={tone.text} />
    </View>
  );
}

/** The @username of the account `userId` (a guest has none), once it's fetched. */
export function useAccountUsername(userId?: string) {
  const [username, setUsername] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (userId) void fetchAccountUsername(userId).then((u) => { if (live) setUsername(u); });
    return () => { live = false; };
  }, [userId]);
  return username;
}

/**
 * A rat's payment apps (the preferred one first), each under a faded line in `line` (the card's own ink) with a copy
 * button beside the handle: on their card here and on their page.
 */
export function RatPayApps({ rat, line }: { rat: Person; line: string }) {
  const methods = useAllPayMethods(rat.userId);
  return (
    <>
      {methods.map((m) => (
        <Fragment key={m.app}>
          {/* A line over each app, in the card's own ink, faded. */}
          <Divider style={[s.line, { backgroundColor: line }]} />
          <View style={s.method}>
            <IconBadge bg={C.white}><PayAppLogoIcon app={m.app} size={LOGO} /></IconBadge>
            <View style={s.who}>
              <Text style={s.methodName} numberOfLines={1}>{m.name}</Text>
              {/* The copy button beside the handle, as beside the @username. */}
              <View style={s.copyRow}>
                <Text full style={s.methodSub} numberOfLines={1}>{displayHandle(m.handle)}</Text>
                <CopyButton text={m.handle.trim()} accessibilityLabel={`Copy ${m.name} handle`} />
              </View>
            </View>
            {m.preferred && <TagChip label="Preferred" tone="yellow" />}
          </View>
        </Fragment>
      ))}
    </>
  );
}

/** The copy icon beside a handle; tapped, Copied! in its place for a moment. */
function CopyButton({ text, accessibilityLabel }: { text: string; accessibilityLabel: string }) {
  const { copied, copy } = useCopy();
  return (
    <PressBtn noShadow activeOpacity={0.6} hitSlop={10} accessibilityLabel={accessibilityLabel} onPress={() => { void copy(text); }}>
      {copied ? <CopiedTag /> : <CopyIcon color={C.text} size={16} />}
    </PressBtn>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: Radius.xl, padding: Spacing.md, gap: Spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.xs },
  // No ring round a photo (transparent, so the circle's size never changes).
  photo: { borderRadius: PHOTO, borderWidth: 2, borderColor: 'transparent' },
  who: { flex: 1, gap: 2 },
  name: { ...Type.h3, color: C.text },
  sub: { ...Type.cardDesc, color: C.text, flexShrink: 1 },
  copyRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  method: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  line: { opacity: 0.25 },
  // Settings' Payment apps rows' text (ListCard's title and line).
  methodName: { ...Type.cardTitle, color: C.text },
  methodSub: { ...Type.cardDesc, color: C.textSub, flexShrink: 1 },
});
