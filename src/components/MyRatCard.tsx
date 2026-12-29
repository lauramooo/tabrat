import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { QrCodeIcon } from '@/components/FigmaIcons';
import { ScanCodeButton } from '@/components/PlusMenu';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { RAT_CARD_PHOTO, RatCard } from '@/components/RatCard';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { selectionHaptic } from '@/utils/haptics';
import { useMyHandle, useMyName, useMyPhoto } from '@/utils/sortPeople';

/**
 * Your own card, at the top of the You tab: photo, name and @username on yellow, and the black code circles —
 * My code (yours to be scanned) and Scan (someone else's) — each opening Profile (my-code.tsx) as a pop-up.
 */
export function MyRatCard() {
  const router = useRouter();
  const myName = useMyName();
  const photo = useMyPhoto();
  const handle = useMyHandle();
  const openProfile = (tab: 'code' | 'scan') => { selectionHaptic(); router.push({ pathname: '/my-code', params: { tab } } as any); };
  return (
    // You (photo and name) open My code; each circle opens its own tab.
    <RatCard photo={<ProfileAvatar photoUri={photo} size={RAT_CARD_PHOTO} />} name={myName || 'You'} handle={handle}
      onPress={() => openProfile('code')} accessibilityLabel="My code"
      right={(
        <>
          <View style={s.codeButton}>
            <ScanCodeButton Icon={QrCodeIcon} accessibilityLabel="My code" onPress={() => openProfile('code')} />
            <Text style={s.codeLabel}>My code</Text>
          </View>
          <View style={s.codeButton}>
            <ScanCodeButton accessibilityLabel="Scan a code" onPress={() => openProfile('scan')} />
            <Text style={s.codeLabel}>Scan</Text>
          </View>
        </>
      )} />
  );
}

const s = StyleSheet.create({
  codeButton: { alignItems: 'center', gap: Spacing.xs },
  codeLabel: { ...Type.caption, fontFamily: 'Poppins_600SemiBold', color: C.text },
});
