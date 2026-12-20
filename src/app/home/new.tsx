import { HomeTypeIcon } from '@/components/FigmaIcons';
import { Stack, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, modalTitleStyle, FieldLabel, Input, KeyboardAwareScrollView, DROPDOWN_REVEAL, ChevronSize } from '@/components/design';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { RatsField } from '@/components/GroupEditFields';
import { useSplitStore } from '@/store/useSplitStore';
import { mediumHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

export default function NewHomeScreen() {
  const router = useRouter();
  const { addHome, defaultCurrency } = useSplitStore();

  const [name, setName] = useState('');
  const [members, setMembers] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const stored = Platform.OS === 'web'
          ? localStorage.getItem('profile_username')
          : await AsyncStorage.getItem('profile_username');
        if (stored) setMembers([stored]);
      } catch {}
    };
    load();
  }, []);

  const handleCreate = () => {
    if (!name.trim()) { setError('Home name is required'); return; }
    mediumHaptic();
    const id = addHome(name.trim(), '', members, defaultCurrency ?? 'USD');
    router.replace({ pathname: '/home/[id]', params: { id } } as any);
  };

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{
        title: 'New home',
        headerBackTitle: '',
        headerTitleAlign: 'center',
        headerTransparent: false,
        headerStyle: { backgroundColor: C.bg },
        headerTitleStyle: modalTitleStyle,
      }} />
      <View style={{ flex: 1 }}>
      <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* -- Name -- */}
        <FieldLabel>NAME</FieldLabel>
        <Input
          style={s.input}
          value={name}
          onChangeText={(v) => { setName(v); setError(null); }}
          placeholder="Our apartment"
          placeholderTextColor={C.textDim}
          autoFocus
        />

        {/* -- Members -- */}
        <FieldLabel>HOUSEMATES</FieldLabel>

        <RatsField names={members} onChange={setMembers} />

        {error && <Text style={s.errorText}>{error}</Text>}
      </KeyboardAwareScrollView>

      <View style={s.footer}>
        <Button
          variant="primary"
          size="big"
          label="Create home"
          icon={<HomeTypeIcon size={ChevronSize.medium} color={C.text} />}
          onPress={handleCreate}
        />
      </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: Spacing.screen, paddingVertical: 20, paddingTop: 16 },

  input: { marginBottom: 16 },

  errorText: { color: C.error, ...Type.cardDesc, marginTop: 8 },

  footer: { paddingHorizontal: Spacing.screen, paddingBottom: 8, paddingTop: 8 },
});
