import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ClockIcon, BellIcon, FriendsIcon, ReceiptIcon } from '@/components/FigmaIcons';
import { IconBadge, LIST_CARD_GAP, ListCard, ToggleSwitch } from '@/components/design';
import { C } from '@/constants/colors';
import { setAutoRemind } from '@/lib/autoNudges';
import { syncNotifyPrefs } from '@/lib/sync';
import { AUTO_REMIND_KEY, AUTO_REMIND_ME_KEY, getStorageItem, NOTIFY_INVITES_KEY, NOTIFY_NUDGES_KEY, NOTIFY_SCAN_KEY, setStorageItem } from '@/utils/profileStorage';

// Settings → Notifications (settings/notifications.tsx): which pushes this account gets. Kept on the phone and on the account
// (migrations 0029, 0035): invites and nudges are left out by the server (invite_accounts, push_nudge), the receipt
// notice by the app (scanNotice).
export function NotificationToggles() {
  const [invites, setInvites] = useState(true);
  const [scan, setScan] = useState(true);
  const [nudges, setNudges] = useState(true);

  const [remindMe, setRemindMe] = useState(true);
  const [remindThem, setRemindThem] = useState(true);

  useEffect(() => {
    getStorageItem(NOTIFY_INVITES_KEY).then((v) => setInvites(v !== '0'));
    getStorageItem(NOTIFY_SCAN_KEY).then((v) => setScan(v !== '0'));
    getStorageItem(NOTIFY_NUDGES_KEY).then((v) => setNudges(v !== '0'));
    getStorageItem(AUTO_REMIND_ME_KEY).then((v) => setRemindMe(v !== '0'));
    getStorageItem(AUTO_REMIND_KEY).then((v) => setRemindThem(v !== '0'));
  }, []);

  const changeInvites = (on: boolean) => {
    setInvites(on);
    setStorageItem(NOTIFY_INVITES_KEY, on ? '1' : '0');
    syncNotifyPrefs({ invites: on });
  };
  const changeScan = (on: boolean) => {
    setScan(on);
    setStorageItem(NOTIFY_SCAN_KEY, on ? '1' : '0');
    syncNotifyPrefs({ scan: on });
  };

  const changeNudges = (on: boolean) => {
    setNudges(on);
    setStorageItem(NOTIFY_NUDGES_KEY, on ? '1' : '0');
    syncNotifyPrefs({ nudges: on });
  };

  const changeRemindMe = (on: boolean) => {
    setRemindMe(on);
    void setAutoRemind('me', on);
  };
  const changeRemindThem = (on: boolean) => {
    setRemindThem(on);
    void setAutoRemind('them', on);
  };

  return (
    <View style={s.cardList}>
      <ListCard title="Invites" sub="A rat adds you to a tab or group"
        badge={<IconBadge bg={C.tripBg}><FriendsIcon color={C.tripFg} size={16} /></IconBadge>}
        right={<ToggleSwitch value={invites} onChange={changeInvites} accessibilityLabel="Invites" />} />
      <ListCard title="Receipt ready" sub="Your scan is done"
        badge={<IconBadge bg={C.billBg}><ReceiptIcon color={C.billFg} size={16} /></IconBadge>}
        right={<ToggleSwitch value={scan} onChange={changeScan} accessibilityLabel="Receipt ready" />} />
      {/* Off still puts the nudge on Activity (push_nudge, migration 0035); it only stops the phone buzzing. */}
      <ListCard title="Nudges" sub="A rat nudges you about what you owe"
        badge={<IconBadge bg={C.homeBg}><BellIcon color={C.homeFg} size={16} /></IconBadge>}
        right={<ToggleSwitch value={nudges} onChange={changeNudges} accessibilityLabel="Nudges" />} />
      {/* Tab Rat's own weekly nudges, both ways (lib/autoNudges.ts). */}
      <ListCard title="Remind me" sub="Weekly nudges about what you owe"
        badge={<IconBadge bg={C.peachBg}><ClockIcon color={C.peachFg} size={16} /></IconBadge>}
        right={<ToggleSwitch value={remindMe} onChange={changeRemindMe} accessibilityLabel="Remind me" />} />
      <ListCard title="Remind other rats" sub="Weekly nudges to rats who owe you"
        badge={<IconBadge bg={C.purpleBg}><ClockIcon color={C.purpleFg} size={16} /></IconBadge>}
        right={<ToggleSwitch value={remindThem} onChange={changeRemindThem} accessibilityLabel="Remind other rats" />} />
    </View>
  );
}

const s = StyleSheet.create({
  cardList: { gap: LIST_CARD_GAP },
});
