import { StyleSheet, View } from 'react-native';
import { CopyIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { Card } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';

/** The photo's size on the card. */
export const RAT_CARD_PHOTO = 52;

/**
 * A rat's card: the photo, their name over their @username, on a coloured card, and whatever goes at its right. Yours at
 * the top of the Rats tab (yellow, with the My code / Scan circles), a rat's at the top of their page (yellow too), and a rat's at the top of their sheet (their
 * colour, a copy button by the @username, the chevron that opens their payment apps underneath, in `children`).
 */
export function RatCard({ photo, name, full, sub, handle, note, onCopyHandle, bg = C.yellow, onPress, accessibilityLabel, right, children }: {
  /** The avatar, at RAT_CARD_PHOTO. */
  photo: React.ReactNode;
  name: string;
  /** First and last name, rather than the first name alone (a rat's sheet). */
  full?: boolean;
  /** A line under the name, over the @username (a rat's real name, when you see them by a nickname). */
  sub?: string;
  /** Without its @. */
  handle?: string | null;
  /** Under the name in its place when there's no @username (a guest). */
  note?: string;
  /** A copy button beside the @username. */
  onCopyHandle?: () => void;
  bg?: string;
  /** The photo and name as a button. Not the whole card: a button at its right inside a pressable card fought it for the tap. */
  onPress?: () => void;
  accessibilityLabel?: string;
  right?: React.ReactNode;
  /** Under the photo and name, inside the card. */
  children?: React.ReactNode;
}) {
  const who = (
    <>
      {photo}
      <View style={s.words}>
        <Text full={full} style={s.name} numberOfLines={1}>{name}</Text>
        {!!sub && <Text full style={s.handle} numberOfLines={1}>{sub}</Text>}
        {!!handle && (
          <View style={s.handleRow}>
            <Text style={s.handle} numberOfLines={1}>{`@${handle}`}</Text>
            {onCopyHandle && (
              <PressBtn noShadow activeOpacity={0.6} hitSlop={10} accessibilityLabel="Copy username" onPress={onCopyHandle}>
                <CopyIcon color={C.text} size={16} />
              </PressBtn>
            )}
          </View>
        )}
        {!handle && !!note && <Text style={s.handle} numberOfLines={1}>{note}</Text>}
      </View>
    </>
  );
  return (
    <Card row={false} style={[s.card, { backgroundColor: bg }]}>
      <View style={s.top}>
        {onPress ? (
          <PressBtn noShadow activeOpacity={0.7} style={s.who} accessibilityLabel={accessibilityLabel} onPress={onPress}>{who}</PressBtn>
        ) : (
          <View style={s.who}>{who}</View>
        )}
        {right}
      </View>
      {children}
    </Card>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: Radius.xl, padding: Spacing.md, gap: Spacing.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  words: { flex: 1, gap: 2 },
  name: { ...Type.h3, color: C.text },
  handleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  handle: { ...Type.cardDesc, color: C.text, flexShrink: 1 },
});
