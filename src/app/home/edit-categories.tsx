import { CheckMark, PlusButton, XMark } from '@/components/design/CircleButtons';
import { PressBtn } from '@/components/PressBtn';
import { PencilIcon } from '@/components/FigmaIcons';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Divider, FieldLabel, Input, KeyboardAwareScrollView } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { InputMetrics, Spacing } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import { Text, type TextInput } from '@/components/design/Text';
import { AppInput } from '@/components/design/AppInput';

export default function HomeEditCategoriesScreen() {
  const router = useRouter();
  const { homeExpenseCategories, addHomeExpenseCategory, updateHomeExpenseCategory, removeHomeExpenseCategory } = useSplitStore();

  const [newCat, setNewCat] = useState('');
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const inputRef = useRef<TextInput>(null);

  const handleAdd = () => {
    const t = newCat.trim();
    if (!t) return;
    lightHaptic();
    addHomeExpenseCategory(t);
    setNewCat('');
  };

  const commitEdit = (original: string) => {
    const t = editValue.trim();
    if (t && t !== original) {
      mediumHaptic();
      updateHomeExpenseCategory(original, t);
    }
    setEditingCat(null);
  };

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <View style={{ flex: 1 }}>
        <KeyboardAwareScrollView style={s.scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">

          <Text style={s.hint}>
            Manage categories for home expenses like rent, utilities, and groceries.
          </Text>

          <Card padding={0} row={false} style={s.card}>
            {homeExpenseCategories.length === 0 && (
              <View style={s.emptyRow}>
                <Text style={s.emptyText}>No categories yet.</Text>
              </View>
            )}
            {homeExpenseCategories.map((cat, i) => (
              <View key={cat}>
                {i > 0 && <Divider />}
                <View style={s.catRow}>
                  {editingCat === cat ? (
                    <AppInput
                      style={s.catEditInput}
                      value={editValue}
                      onChangeText={setEditValue}
                      autoFocus
                      onBlur={() => commitEdit(cat)}
                      onSubmitEditing={() => commitEdit(cat)}
                      returnKeyType="done"
                      selectTextOnFocus
                    />
                  ) : (
                    <Text style={s.catName}>{cat}</Text>
                  )}
                  <PressBtn
                    style={s.actionBtn}
                    hitSlop={8}
                    onPress={() => {
                      lightHaptic();
                      if (editingCat === cat) {
                        commitEdit(cat);
                      } else {
                        setEditingCat(cat);
                        setEditValue(cat);
                      }
                    }}
                  >
                    {editingCat === cat
                      ? <CheckMark selected={false} color={C.primary} />
                      : <PencilIcon color={C.textDim} size={18} />}
                  </PressBtn>
                  <PressBtn
                    style={s.actionBtn}
                    hitSlop={8}
                    onPress={() => {
                      lightHaptic();
                      if (editingCat === cat) setEditingCat(null);
                      removeHomeExpenseCategory(cat);
                    }}
                  >
                    <XMark color={C.error} />
                  </PressBtn>
                </View>
              </View>
            ))}
          </Card>

          <FieldLabel>ADD CATEGORY</FieldLabel>
          <View style={s.addRow}>
            <Input
              ref={inputRef}
              style={s.addInput}
              value={newCat}
              onChangeText={setNewCat}
              placeholder="New category name"
              placeholderTextColor={C.textDim}
              returnKeyType="done"
              onSubmitEditing={handleAdd}
            />
            <PressBtn
              style={[s.addBtn, newCat.trim() && { backgroundColor: C.text }]}
              onPress={handleAdd}
              disabled={!newCat.trim()}
              activeOpacity={0.7}
            >
              {({ pressed }: { pressed: boolean }) => (
                <PlusButton color={newCat.trim() ? C.white : C.textDim} pressed={pressed && !!newCat.trim()} />
              )}
            </PressBtn>
          </View>

          <Button
            variant="primary"
            size="big"
            label="Done"
            onPress={() => router.back()}
            style={{ marginTop: 4 }}
          />
        </KeyboardAwareScrollView>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { paddingHorizontal: Spacing.screen, paddingVertical: 16, gap: 16 },

  hint: { ...Type.cardDesc, color: C.textDim, lineHeight: 18, paddingHorizontal: 2 },

  card: { overflow: 'hidden' },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 13 },
  catName: { flex: 1, ...Type.labelMedium, color: C.text },
  catEditInput: { flex: 1, minWidth: 0, height: 30, borderRadius: 0, backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 0, borderBottomWidth: 1.5, borderBottomColor: C.primary },
  actionBtn: { padding: 2 },
  emptyRow: { paddingVertical: 20, alignItems: 'center' },
  emptyText: { ...Type.cardDesc, color: C.textDim },

  addRow: { flexDirection: 'row', gap: 10 },
  addInput: { flex: 1 },
  addBtn: { width: InputMetrics.height, height: InputMetrics.height, borderRadius: InputMetrics.radius, backgroundColor: C.card, justifyContent: 'center', alignItems: 'center' },
});
