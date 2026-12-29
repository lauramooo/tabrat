import { Stack } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NotificationToggles } from '@/components/NotificationToggles';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';

// Settings → Notifications: which pushes this account gets, each switch kept as soon as it's flipped.
export default function NotificationSettingsScreen() {
  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Notifications', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <NotificationToggles />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: Spacing.screen, paddingTop: 16, paddingBottom: 24 },
});
