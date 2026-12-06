import { Avatar } from '@/components/Avatar';
import { PressBtn } from '@/components/PressBtn';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountRows, FriendLabel, GuestRow, RAT_SEARCH_PLACEHOLDER, RatSearchNote, useAccountSearch, useGuestName, useSubmitRat } from '@/components/AccountMatches';
import { BillHeader, BillSwipe, FlowSteps } from '@/components/FlowSteps';
import { ChevronDownCircleIcon, ChevronUpCircleIcon, PlusCircleIcon, TagIcon, UserMultipleIcon } from '@/components/FigmaIcons';
import { PersonChip } from '@/components/PersonChip';
import { Button, Dropdown, DropdownRow, FieldLabel, SearchInput, KeyboardAwareScrollView, DROPDOWN_REVEAL } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { sortWithMeFirst } from '@/utils/sortPeople';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

export default function PeopleScreen() {
  const router = useRouter();
  const { people, friends, addPerson, removePerson, paidBy, setPaidBy } = useSplitStore();
  const [friendSearch, setFriendSearch] = useState('');
  const [friendDropOpen, setFriendDropOpen] = useState(false);
  const [addPressed, setAddPressed] = useState(false);
  const [dupError, setDupError] = useState<string | null>(null);
  const [myName, setMyName] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const stored = Platform.OS === 'web'
          ? localStorage.getItem('profile_username')
          : await AsyncStorage.getItem('profile_username');
        if (stored) {
          setMyName(stored);
          if (!people.some((p) => p.name.toLowerCase() === stored.toLowerCase())) {
            addPerson(stored);
          }
        }
      } catch {}
    };
    load();
  }, []);

  // Whoever is splitting the bill most likely paid it — default the payer to them (changeable on
  // the summary). A bill with no payer is left out of a trip's/home's "who owes who" entirely.
  useEffect(() => {
    if (paidBy || !myName) return;
    const me = people.find((p) => p.name.toLowerCase() === myName.toLowerCase());
    if (me) setPaidBy(me.id);
  }, [people, myName, paidBy]);

  const handleAdd = (nameToAdd?: string) => {
    const trimmed = (nameToAdd ?? friendSearch).trim();
    if (!trimmed) return;
    if (people.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      setDupError(`${trimmed} is already added.`);
      return;
    }
    setDupError(null);
    lightHaptic();
    addPerson(trimmed);
    setFriendSearch('');
    setFriendDropOpen(false);
  };

  const handleNext = () => {
    if (people.length < 2) { setDupError('Add at least 2 rats to split the bill.'); return; }
    setDupError(null);
    mediumHaptic();
    router.replace('/assign');
  };

  const sortedPeople = sortWithMeFirst(people, myName);

  const manualPeople = people.filter(
    (p) => !friends.some((f) => f.name.toLowerCase() === p.name.toLowerCase()),
  );

  const q = friendSearch.toLowerCase().trim();
  const selectedNames = people.map((p) => p.name.toLowerCase());
  const filteredFriends = friends.filter(
    (f) => !selectedNames.includes(f.name.toLowerCase()) && (q ? f.name.toLowerCase().includes(q) : true),
  );
  const accounts = useAccountSearch(friendSearch, people.map((p) => p.name));
  const guestName = useGuestName(friendSearch, people.map((p) => p.name));
  const { submit, notFound } = useSubmitRat(handleAdd);
  const showDrop = friendDropOpen && (filteredFriends.length > 0 || accounts.length > 0 || !!guestName);

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <BillHeader />
      <FlowSteps active={1} />
      <BillSwipe active={1}>
      <View style={{ flex: 1 }}>
        <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

          {/* -- Added people as chips -- */}
          {people.length > 0 && (
            <View style={styles.chipsSection}>
              <FieldLabel>{`SPLITTING WITH  (${people.length})`}</FieldLabel>
              <View style={styles.chipsWrap}>
                {sortedPeople.map((person, i) => {
                  const isMe = myName && person.name.toLowerCase() === myName.toLowerCase();
                  const fi = friends.findIndex((f) => f.name.toLowerCase() === person.name.toLowerCase());
                  const colorIdx = fi >= 0 ? fi : friends.length + manualPeople.findIndex((m) => m.id === person.id);
                  return (
                    <PersonChip
                      key={person.id}
                      name={isMe ? 'me' : person.name}
                      index={colorIdx}
                      removable
                      onPress={() => { selectionHaptic(); removePerson(person.id); setDupError(null); }}
                    />
                  );
                })}
              </View>
            </View>
          )}

          {/* -- Search card with dropdown -- */}
          <View style={{ position: 'relative', zIndex: showDrop ? 20 : 0 }}>
            <SearchInput
              value={friendSearch}
              onChangeText={(t) => { setFriendSearch(t); setDupError(null); setFriendDropOpen(true); }}
              onFocus={() => setFriendDropOpen(true)}
              // Picking a row closes the list but leaves the field focused, so onFocus won't fire on the next tap.
              onPressIn={() => setFriendDropOpen(true)}
              onBlur={() => setTimeout(() => setFriendDropOpen(false), 150)}
              placeholder={RAT_SEARCH_PLACEHOLDER}
              autoCapitalize={friendSearch.startsWith('@') ? 'none' : 'words'}
              autoCorrect={false}
              onSubmitEditing={() => submit(friendSearch)}
              returnKeyType="done"
              trailing={friendSearch.trim() ? (
                <PressBtn
                  onPress={() => submit(friendSearch)}
                  onPressIn={() => setAddPressed(true)}
                  onPressOut={() => setAddPressed(false)}
                  hitSlop={8}
                  activeOpacity={0.7}
                >
                  <PlusCircleIcon color={C.primary} size={15} strokeWidth={1.8} filled={addPressed} />
                </PressBtn>
              ) : (
                <PressBtn onPress={() => setFriendDropOpen((o) => !o)} hitSlop={8} activeOpacity={0.7}>
                  {friendDropOpen
                    ? <ChevronUpCircleIcon color={C.text} size={15} />
                    : <ChevronDownCircleIcon color={C.text} size={15} />}
                </PressBtn>
              )}
            />
            <Dropdown mode="inline" visible={showDrop} position={{ top: 6 }} onClose={() => setFriendDropOpen(false)}>
              {filteredFriends.map((f, i) => (
                <DropdownRow key={f.id} icon={<Avatar name={f.name} index={i} size={24} />} onPress={() => { lightHaptic(); handleAdd(f.name); }}>
                  <FriendLabel friend={f} />
                </DropdownRow>
              ))}
              <AccountRows accounts={accounts} onPick={handleAdd} />
              <GuestRow name={guestName} onPick={handleAdd} />
            </Dropdown>
            <RatSearchNote query={friendSearch} notFound={notFound} names={people.map((p) => p.name)} />
          </View>

          {dupError ? <Text style={styles.errorText}>{dupError}</Text> : null}

          {people.length === 0 && !friendSearch && (
            <View style={styles.empty}>
              <UserMultipleIcon size={52} color={C.textDim} />
              <Text style={styles.emptyTitle}>Add rats to split with</Text>
              <Text style={styles.emptyText}>Add at least 2 people to continue</Text>
            </View>
          )}

        </KeyboardAwareScrollView>

        <View style={styles.footer}>
          <Button
            variant={people.length < 2 ? 'inactive' : 'primary'}
            size="big"
            label="Assign Items"
            icon={<TagIcon color={C.text} size={18} />}
            onPress={handleNext}
          />
        </View>
      </View>
      </BillSwipe>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 16 },

  chipsSection: { gap: 10 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  dropName: { ...Type.labelMedium, color: C.text },

  errorText: { color: C.error, ...Type.cardDesc },
  empty: { alignItems: 'center', paddingTop: 48, gap: 12 },
  emptyTitle: { ...Type.button, color: C.text },
  emptyText: { ...Type.cardDesc, color: C.textSub, textAlign: 'center' },

  footer: { padding: 16, paddingTop: 8 },
});
