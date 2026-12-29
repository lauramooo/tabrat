import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppTitle } from '@/components/AppTitle';
import { Avatar } from '@/components/Avatar';
import { EditProfileSheet } from '@/components/EditProfileSheet';
import { SendIcon } from '@/components/FigmaIcons';
import { ScanCode } from '@/components/ScanRatCode';
import { QR_CARD_WIDTH, QrCard } from '@/components/ShareCodeModal';
import { Button, CopiedToastHost, FooterBar, RouteModal, SegmentedToggle, UsernameChip, PopupScrollView } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { addRatLink } from '@/utils/ratLinks';
import { useMyName, useMyPhoto } from '@/utils/sortPeople';
import { useInviteRats } from '@/utils/useInviteRats';

export type ProfileTab = 'code' | 'scan';
type Tab = ProfileTab;

// Your photo on the code card, and the white ring round it.
const PHOTO = 88;
const PHOTO_RING = 4;

// Profile, from the rat bubble on Home. "My code": your QR code on the yellow card, which adds you as a rat when
// scanned (by Scan code or the iPhone Camera), with your photo, your @username in a `UsernameChip` (tap to copy) over your name, big; under it Edit, which opens Edit
// profile from the bottom (your photo — View / Change / Delete — first and last name and username), and Share for your link. "Scan": scan a rat's code or a tab's, or add a rat by username.
// A pop-up (RouteModal) with no title: a bar on top to swipe it down by, and the full-width My code | Scan toggle
// under it. As tall as My code; Scan is given that same height, so switching never changes its size. From the rat bubble on Home and your card on Rats. `?tab=scan` opens it on Scan.
export default function MyCodeScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'scan' ? 'scan' : 'code');
  // My code's height. It stays mounted (invisible, out of the flow) while Scan shows, so Scan can take the same
  // height even when Profile opens on it.
  const [codeHeight, setCodeHeight] = useState(0);
  return (
    <RouteModal header={<SegmentedToggle options={TABS} value={tab} onChange={setTab} />}>
      <CopiedToastHost>
        <View style={tab === 'code' ? s.shown : s.hidden} pointerEvents={tab === 'code' ? 'auto' : 'none'}
          onLayout={(e) => setCodeHeight(e.nativeEvent.layout.height)}>
          <MyCode />
        </View>
        {tab === 'scan' && (
          <View style={[s.shown, codeHeight > 0 && { height: codeHeight }]}><ScanCode /></View>
        )}
      </CopiedToastHost>
    </RouteModal>
  );
}

const TABS: { key: Tab; label: string }[] = [
  { key: 'code', label: 'My code' },
  { key: 'scan', label: 'Scan' },
];

function MyCode() {
  const myName = useMyName();
  const myPhoto = useMyPhoto();
  const { handle, invite } = useInviteRats();
  const [editing, setEditing] = useState(false);
  const link = handle ? addRatLink(handle) : '';

  return (
    // Shrinks rather than fills, so the pop-up is as tall as the card and its Share button.
    <View style={{ flexShrink: 1 }}>
      <PopupScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        {/* Your photo sits on the card's top edge, half over it; under the card, what the code is for. */}
        <View style={s.codeWrap}>
          <View style={s.codeCard}>
            {/* Your @username in its chip on top (tap it to copy), your whole name big under it. */}
            {handle && <UsernameChip handle={handle} style={s.handleChip} />}
            <View style={handle ? s.handleRow : s.nameRow}>
              {/* `full`: your whole name, as you edit it (first and last), not just the first name shown elsewhere. */}
              <Text full style={s.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{myName || 'You'}</Text>
            </View>
            {handle ? (
              <>
                <QrCard value={link} />
                {/* The app's name big under the code, as payment apps sign theirs: as wide as the code's card. */}
                <AppTitle size={QR_CARD_WIDTH / 5.1} style={s.wordmark} />
              </>
            ) : (
              <Text style={s.hint}>Set a username with Edit to get your code.</Text>
            )}
          </View>
          <View style={s.photo}>
            <Avatar name={myName} index={0} size={PHOTO} fontSize={32} />
          </View>
        </View>
      </PopupScrollView>
      {/* Mounted only while open, so it starts from what's saved; the card follows the saved name and username. */}
      {editing && <EditProfileSheet name={myName} handle={handle ?? ''} photo={myPhoto} onClose={() => setEditing(false)} onSaved={() => {}} />}
      {/* Edit (your photo, name and username) to the left of Share, the main button, on the right. */}
      <FooterBar row>
        <Button variant="secondary" size="big" label="Edit" style={{ flex: 1 }}
          onPress={() => { selectionHaptic(); setEditing(true); }} />
        {handle && (
          <Button variant="primary" size="big" label="Share" icon={<SendIcon color={C.text} size={16} />}
            style={{ flex: 1 }} onPress={() => { mediumHaptic(); invite(); }} />
        )}
      </FooterBar>
    </View>
  );
}

const s = StyleSheet.create({
  shown: { flexShrink: 1 },
  hidden: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0 },
  content: { paddingHorizontal: Spacing.screen, paddingVertical: Spacing.lg },
  wordmark: { marginTop: Spacing.lg },
  codeWrap: { alignItems: 'center' },
  // Yellow, with room on top for the photo's lower half.
  codeCard: {
    alignSelf: 'stretch', alignItems: 'center', backgroundColor: C.yellow, borderRadius: Radius.xl,
    marginTop: PHOTO / 2 + PHOTO_RING, paddingTop: PHOTO / 2 + PHOTO_RING + Spacing.sm, paddingBottom: Spacing.xl, paddingHorizontal: Spacing.xl,
  },
  photo: { position: 'absolute', top: 0, borderRadius: PHOTO, borderWidth: PHOTO_RING, borderColor: C.white },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, maxWidth: '100%' },
  name: { ...Type.h1, color: C.text, flexShrink: 1 },
  handleChip: { marginBottom: Spacing.sm },
  // Your name under the chip, with room under it before the code.
  handleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, maxWidth: '100%', marginBottom: Spacing.lg },
  hint: { ...Type.cardDesc, color: C.text, textAlign: 'center', marginTop: Spacing.sm },
});
