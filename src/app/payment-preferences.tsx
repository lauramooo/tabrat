import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, DROPDOWN_REVEAL, KeyboardAwareScrollView } from '@/components/design';
import { PayPreferencesFields, usePayPreferences } from '@/components/PayPreferences';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { mediumHaptic } from '@/utils/haptics';

// Payment preferences, from the Account tab: the same fields as onboarding's second page, laid out
// like the app's other forms (new trip, new home), starting from what was saved. Nothing changes until Save.
export default function PaymentPreferencesScreen() {
  const router = useRouter();
  const pay = usePayPreferences({ load: true });
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await pay.save();
      mediumHaptic();
      router.back();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Payment preferences', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />
      <View style={{ flex: 1 }}>
        <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          {pay.loaded && <PayPreferencesFields prefs={pay} inApp />}
        </KeyboardAwareScrollView>
        <View style={s.footer}>
          <Button variant="primary" size="big" label={saving ? 'Saving...' : 'Save'}
            onPress={saving || !pay.loaded ? undefined : handleSave} />
        </View>
      </View>
    </SafeAreaView>
  );
}

// The same margins as the new trip and new home forms.
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: Spacing.screen, paddingVertical: 20, paddingTop: 16 },
  footer: { paddingHorizontal: Spacing.screen, paddingBottom: 8, paddingTop: 8 },
});
