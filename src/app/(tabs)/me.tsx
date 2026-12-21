import { ContactModal } from '@/components/ContactModal';
import { PressBtn } from '@/components/PressBtn';
import { PhotoSourceModal, type PickedPhoto } from '@/components/PhotoSourceModal';
import { ProfilePhotoButton } from '@/components/ProfilePhotoButton';
import {
  QrCodeIcon, LogoutIcon, MessageBubbleIcon, MoneyIcon, SettingsIcon,
} from '@/components/FigmaIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, CenteredModal, ChevronSize, CloseButton, CurrencyPickerList, EditableTitle, IconBadge, SectionLabel } from '@/components/design';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { unregisterPush } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { uploadProfilePhoto } from '@/lib/accountPhotos';
import { syncProfileIdentity } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import { PROFILE_HANDLE_KEY, PROFILE_PHOTO_KEY, PROFILE_USERNAME_KEY, getStorageItem, setStorageItem } from '@/app/settings';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

function NavCard({ Icon, badgeBg, badgeFg, label, sub, onPress }: {
  Icon: React.ComponentType<{ color?: string; size?: number }>;
  badgeBg: string; badgeFg: string; label: string; sub?: string; onPress: () => void;
}) {
  return (
    <Card onPress={() => { selectionHaptic(); onPress(); }} pressBorderColor={badgeBg}>
      <IconBadge bg={badgeBg}>
        <Icon color={badgeFg} size={16} />
      </IconBadge>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.cardTitle} numberOfLines={1}>{label}</Text>
        {!!sub && <Text style={s.cardDesc} numberOfLines={1}>{sub}</Text>}
      </View>
    </Card>
  );
}

export default function MeScreen() {
  const router = useRouter();
  const { defaultCurrency, setDefaultCurrency } = useSplitStore();
  const scrollRef = useRef<ScrollView>(null);
  useFocusEffect(useCallback(() => { scrollRef.current?.scrollTo({ y: 0, animated: false }); }, []));

  const [username, setUsername] = useState('');
  const [handle, setHandle] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoSheetVisible, setPhotoSheetVisible] = useState(false);
  const [currencyPickerVisible, setCurrencyPickerVisible] = useState(false);
  const [contactVisible, setContactVisible] = useState(false);

  useEffect(() => {
    getStorageItem(PROFILE_USERNAME_KEY).then((u) => { if (u) setUsername(u); });
    getStorageItem(PROFILE_HANDLE_KEY).then((h) => { if (h) setHandle(h); });
    getStorageItem(PROFILE_PHOTO_KEY).then((p) => { if (p) setPhotoUri(p); });
  }, []);

  const handleLogOut = () => {
    selectionHaptic();
    // Off this account first, while still signed in to be allowed to: its invites stop coming here.
    void unregisterPush().finally(() => supabase.auth.signOut());
  };

  const commitUsername = (v: string) => {
    setUsername(v);
    setStorageItem(PROFILE_USERNAME_KEY, v.trim());
    syncProfileIdentity({ displayName: v.trim() });
  };

  const handlePhotoPicked = async ({ uri, base64 }: PickedPhoto) => {
    setPhotoUri(uri);
    await setStorageItem(PROFILE_PHOTO_KEY, uri);
    // Uploaded so the rats you split with see it too; without a connection it stays on this device.
    const url = base64 ? await uploadProfilePhoto(base64) : null;
    syncProfileIdentity({ photoUrl: url ?? uri });
  };

  const handleRemovePhoto = async () => {
    setPhotoUri(null);
    await setStorageItem(PROFILE_PHOTO_KEY, '');
    syncProfileIdentity({ photoUrl: null });
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.pageHeader}>
        <Text style={s.pageTitle}>Account</Text>
        {/* My code — your QR code, scan someone else's, share/copy your username */}
        <Button variant="secondary" size="small" label="My code" icon={<QrCodeIcon size={14} color={C.text} />}
          onPress={() => { selectionHaptic(); router.push('/my-code'); }} />
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>

        {/* Profile header */}
        <View style={s.header}>
          <ProfilePhotoButton photoUri={photoUri} size={64} onPress={() => { selectionHaptic(); setPhotoSheetVisible(true); }} />
          <View style={{ flex: 1, gap: 6 }}>
            <EditableTitle value={username} onChangeText={commitUsername} placeholder="Your name" fallback="Set your name" />
            {!!handle && <Text style={s.handleText}>@{handle}</Text>}
            <PressBtn style={s.currencyPill} onPress={() => { selectionHaptic(); setCurrencyPickerVisible(true); }} activeOpacity={0.7}>
              <MoneyIcon size={13} color={C.textSub} />
              <Text style={s.currencyPillText}>{defaultCurrency ?? 'USD'}</Text>
            </PressBtn>
          </View>
        </View>

        {/* Payments */}
        <SectionLabel style={{ marginBottom: 8 }}>PAYMENTS</SectionLabel>
        <View style={s.cardList}>
          <NavCard
            Icon={MoneyIcon}
            badgeBg={C.tripBg} badgeFg={C.tripFg}
            label="Payment preferences"
            sub="How you pay and get paid"
            onPress={() => router.push('/payment-preferences' as any)}
          />
        </View>

        {/* Contact us — ideas, bugs and questions all in one box, emailed to us from the app */}
        <SectionLabel style={{ marginTop: 24, marginBottom: 8 }}>CONTACT US</SectionLabel>
        <View style={s.cardList}>
          <NavCard
            Icon={MessageBubbleIcon}
            badgeBg={C.billBg} badgeFg={C.billFg}
            label="Send us a message"
            sub="Ideas, bugs or questions"
            onPress={() => setContactVisible(true)}
          />
        </View>

        {/* Settings */}
        <SectionLabel style={{ marginTop: 24, marginBottom: 8 }}>SETTINGS</SectionLabel>
        <View style={s.cardList}>
          <NavCard
            Icon={SettingsIcon}
            badgeBg={C.homeBg} badgeFg={C.homeFg}
            label="Settings"
            sub="Account and data"
            onPress={() => router.push('/settings')}
          />
        </View>

      </ScrollView>

      {/* Anchored to the bottom of the screen, above the tab bar, wherever the page scrolls to. */}
      <View style={s.footer}>
        <Button
          variant="secondary"
          size="big"
          label="Log out"
          icon={<LogoutIcon size={ChevronSize.medium} color={C.text} />}
          onPress={handleLogOut}
        />
      </View>

      <ContactModal visible={contactVisible} onClose={() => setContactVisible(false)} />

      <PhotoSourceModal visible={photoSheetVisible} title="Profile photo" onClose={() => setPhotoSheetVisible(false)}
        onPicked={handlePhotoPicked} onRemove={photoUri ? handleRemovePhoto : undefined} />

      {/* Currency picker */}
      <CenteredModal visible={currencyPickerVisible} onClose={() => setCurrencyPickerVisible(false)} padding={0} showClose={false}>
        <View>
        <View style={s.currencyHeader}>
          <Text style={s.currencyHeaderTitle}>Currency</Text>
          <CloseButton onPress={() => setCurrencyPickerVisible(false)} />
        </View>
        <CurrencyPickerList selected={[defaultCurrency ?? 'USD']}
          onToggle={(code) => { lightHaptic(); setDefaultCurrency(code); setCurrencyPickerVisible(false); }} />
        </View>
      </CenteredModal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg, paddingBottom: 90 },
  // The same big title as the other tabs (Tabs, Rats).
  pageHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 10 },
  pageTitle: { ...Type.display, color: C.text },
  content: { paddingHorizontal: Spacing.screen, paddingTop: 12, paddingBottom: 16 },

  header: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 28 },
  handleText: { ...Type.labelMedium, color: C.textDim },
  currencyPill: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start' },
  currencyPillText: { ...Type.labelMedium, color: C.textSub },

  cardList: { gap: 8 },
  footer: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.sm, paddingBottom: Spacing.lg },
  cardTitle: { ...Type.cardTitle, color: C.text },
  cardDesc: { ...Type.cardDesc, color: C.textSub, marginTop: -2 },


  // Currency picker
  currencyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: C.border },
  currencyHeaderTitle: { ...Type.h3, color: C.text, lineHeight: 26 },
});
