import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PressBtn } from '@/components/PressBtn';
import { MyRatCard } from '@/components/MyRatCard';
import { AlertIcon, BellIcon, LogoutIcon, MessageBubbleIcon, MoneyIcon, SaveIcon, TrashIcon } from '@/components/FigmaIcons';
import { Chevron, ConfirmModal, Divider, ListRow, ListRows } from '@/components/design';
import { RowTile } from '@/components/TabRow';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { unregisterPush } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { useSplitStore } from '@/store/useSplitStore';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { PROFILE_PHOTO_KEY, PROFILE_USERNAME_KEY, removeApiKey, removeStorageItem } from '@/utils/profileStorage';

const SYNCED_TABLES = ['trips', 'homes', 'groups', 'friends', 'split_records', 'trip_payments', 'home_payments'] as const;

// The You tab: your card (Profile — your code and scanning), then a list card for each part of settings — Money
// (default currency and payment apps), Notifications and Your data, each opening its own page (settings/) — and
// Contact us; under it, Log out, Delete account under that, then the version.
export default function YouTab() {
  const router = useRouter();
  const { clearHistory } = useSplitStore();
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // ListRow gives the tap its haptic.
  const open = (path: string) => router.push(path as any);

  const handleLogOut = () => {
    selectionHaptic();
    // Off this account first, while still signed in to be allowed to: its invites stop coming here.
    void unregisterPush().finally(() => supabase.auth.signOut());
  };

  const handleDeleteAccount = async () => {
    mediumHaptic();
    setDeleteError(null);
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      const uid = session.user.id;
      // Preferred path: server-side deletion of the actual auth.users row (via the
      // delete-account Edge Function, which runs with the service role). Every synced table
      // cascades on that delete, so no manual per-table cleanup is needed when this succeeds.
      const { error: fnError } = await supabase.functions.invoke('delete-account');
      if (fnError) {
        // Fallback for before the Edge Function is deployed: wipe the user's data rows so
        // "Delete account" still does something useful, but the auth identity itself survives —
        // surface that so the user isn't told something that isn't true.
        await Promise.all([
          ...SYNCED_TABLES.map((table) => supabase.from(table).delete().eq('user_id', uid)),
          supabase.from('profiles').update({ display_name: null, photo_url: null }).eq('id', uid),
        ]);
        setDeleteError('Your data was deleted, but your account couldn’t be fully removed. Contact support.');
      }
      await supabase.auth.signOut();
    }
    clearHistory();
    await removeStorageItem(PROFILE_USERNAME_KEY);
    await removeStorageItem(PROFILE_PHOTO_KEY);
    await removeStorageItem('profile_uses_shared_key');
    await removeApiKey();
    setDeleteConfirmVisible(false);
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <Text style={s.headerTitle}>You</Text>
      </View>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <MyRatCard />

        {/* A row per part, as the Rats tab's and All tabs' (ListRow, no card, the tile big), each opening its own
            page; Contact us opens its pop-up. ListRow keeps the page margins itself, so the list runs past this one's. */}
        <View style={s.rows}>
          <ListRows>
            <ListRow onPress={() => open('/settings/money')}
              lead={<RowTile bg={C.homeBg}><MoneyIcon color={C.homeFg} size={22} /></RowTile>}
              title="Money" sub="Default currency and payment apps" right={<Chevron direction="right" />} />
            <ListRow onPress={() => open('/settings/notifications')}
              lead={<RowTile bg={C.tripBg}><BellIcon color={C.tripFg} size={22} /></RowTile>}
              title="Notifications" sub="Invites, receipts and nudges" right={<Chevron direction="right" />} />
            <ListRow onPress={() => open('/settings/data')}
              lead={<RowTile bg={C.billBg}><SaveIcon color={C.billFg} size={22} /></RowTile>}
              title="Your data" sub="Export everything as a CSV" right={<Chevron direction="right" />} />
            <ListRow onPress={() => open('/contact')}
              lead={<RowTile bg={C.purpleBg}><MessageBubbleIcon color={C.purpleFg} size={22} /></RowTile>}
              title="Contact us" sub="An idea, a bug or a question" right={<Chevron direction="right" />} />
          </ListRows>
          {/* A line under the last one too, setting the rows off from Log out and Delete account under them. */}
          <Divider style={s.rowsEnd} />
        </View>

        {/* Under the last row, plain words (no card or chip), centred: Log out, Delete account under it, each its
            icon and words; the version under them. */}
        <View style={s.account}>
          <PressBtn noShadow activeOpacity={0.6} hitSlop={8} style={s.accountLink} onPress={handleLogOut}>
            <LogoutIcon size={16} color={C.text} />
            <Text style={s.accountText}>Log out</Text>
          </PressBtn>
          <PressBtn noShadow activeOpacity={0.6} hitSlop={8} style={s.accountLink}
            onPress={() => { selectionHaptic(); setDeleteConfirmVisible(true); }}>
            <TrashIcon size={16} color={C.errorPressed} />
            <Text style={[s.accountText, s.deleteText]}>Delete account</Text>
          </PressBtn>
          {!!Constants.expoConfig?.version && <Text style={s.version}>Version {Constants.expoConfig.version}</Text>}
        </View>

        {deleteError && <Text style={s.errorText}>{deleteError}</Text>}
      </ScrollView>

      <ConfirmModal
        visible={deleteConfirmVisible}
        onClose={() => setDeleteConfirmVisible(false)}
        onConfirm={handleDeleteAccount}
        title="Delete account?"
        body="This permanently deletes your account, history, trips, homes, rats, and synced data, then signs you out. This cannot be undone. Want a copy first? Export everything under Your data."
        icon={
          <View style={{ alignItems: 'center', paddingBottom: 4 }}>
            <AlertIcon size={40} color={C.error} />
          </View>
        }
        confirmLabel="Delete everything"
        confirmVariant="destructive"
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  // The tab bar floats over the bottom, as on the other tabs.
  safe: { flex: 1, backgroundColor: C.bg, paddingBottom: 90 },
  header: { paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 10 },
  headerTitle: { ...Type.display, color: C.text },
  content: { paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 24, gap: Spacing.section },
  rows: { marginHorizontal: -Spacing.screen },
  // Inset to the page margins, as ListRows' lines between rows.
  rowsEnd: { marginHorizontal: Spacing.screen },
  errorText: { color: C.errorText, ...Type.cardDesc },
  account: { alignItems: 'center', gap: Spacing.lg },
  accountLink: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  accountText: { ...Type.cardTitle, color: C.text },
  deleteText: { color: C.errorPressed },
  version: { ...Type.caption, color: C.textDim, textAlign: 'center' },
});
