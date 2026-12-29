import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PencilIcon, TrashIcon } from '@/components/FigmaIcons';
import { RatProfile } from '@/components/RatProfile';
import { RatEditSheet, RemoveRatConfirm, useRatColorIndex } from '@/components/RatSheets';
import { CopiedToastHost } from '@/components/design';
import { C } from '@/constants/colors';
import { useSplitStore } from '@/store/useSplitStore';

/**
 * A rat's page, pushed from the Rats tab, with no stack header: its yellow cover carries the back button and the ⋮
 * (Edit — the Rats tab's Edit rat sheet, from the bottom — and Remove rat), and under it
 * everything about them (RatProfile).
 */
export default function RatPage() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const rat = useSplitStore((s) => s.friends.find((f) => f.id === id));
  const index = useRatColorIndex(id);
  const [removing, setRemoving] = useState(false);
  const [editing, setEditing] = useState(false);
  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ headerShown: false }} />
      {/* Removed (here, or on another phone): nothing to show. */}
      {rat && (
        // The page's own "Copied!" chip, for the copy buttons.
        <CopiedToastHost>
          <RatProfile rat={rat} onBack={() => router.back()} moreItems={[
            { key: 'edit', label: !rat.userId ? 'Edit name' : rat.nickname ? 'Edit nickname' : 'Add nickname', Icon: PencilIcon, pressBorderColor: C.yellowSoft, onPress: () => setEditing(true) },
            { key: 'remove', label: 'Remove rat', Icon: TrashIcon, color: C.errorText, pressBorderColor: C.errorSoft, onPress: () => setRemoving(true) },
          ]} />
        </CopiedToastHost>
      )}
      {/* Mounted only while open, so it starts from their nickname as it is now (mounted early, it kept the empty one). */}
      {editing && rat && <RatEditSheet friend={rat} index={index} onClose={() => setEditing(false)} />}
      <RemoveRatConfirm rat={removing ? rat ?? null : null} onClose={() => setRemoving(false)} onRemoved={() => router.back()} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
});
