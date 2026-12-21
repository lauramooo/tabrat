import { useEffect, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { ActivityLog } from '@/components/ActivityLog';
import { ScissorIcon } from '@/components/FigmaIcons';
import { Button, CenteredModal, ChevronSize } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { useMyName } from '@/utils/sortPeople';

// TEMPORARY — Home's envelope walks through what adding a rat who has an account does, start to finish, with
// nothing sent: you add them, you hit Split (or Save), their phone gets the notification, they tap it and it's
// on their Activity page. It mirrors migration 0024 and src/lib/push.ts; remove along with the button in
// (tabs)/index.tsx when it's no longer needed.

type Kind = 'bill' | 'trip' | 'home';
const KINDS: { kind: Kind; label: string; name: string; action: string; place: string }[] = [
  { kind: 'bill', label: 'A bill', name: 'Dinner at Luigi’s', action: 'Split', place: 'Tabs' },
  { kind: 'trip', label: 'A trip', name: 'Lisbon weekend', action: 'Save', place: 'Tabs' },
  { kind: 'home', label: 'A home', name: 'Maple St', action: 'Save', place: 'Tabs' },
];
const RAT = 'Sam';
const STEPS = 4;

export function InvitePreview({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const me = useMyName() || 'You';
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<Kind>('bill');
  const k = KINDS.find((x) => x.kind === kind)!;

  const close = () => { onClose(); setStep(0); };
  const go = (to: number) => { selectionHaptic(); setStep(to); };

  return (
    <CenteredModal
      visible={visible}
      onClose={close}
      title={<Text style={s.title}>{['Invite a rat', `Add ${RAT}`, `${RAT}’s phone`, `${RAT} opens it`][step]}</Text>}
    >
      <Text style={s.step}>{`Step ${step + 1} of ${STEPS} · a preview, nothing is sent`}</Text>

      {step === 0 && (
        <>
          <Text style={s.body}>See what happens when you add a rat who has a Tab Rat account. Pick what you’re adding them to.</Text>
          <View style={s.chips}>
            {KINDS.map((x) => (
              <Button key={x.kind} variant="filter" size="small" label={x.label} active={kind === x.kind} onPress={() => { selectionHaptic(); setKind(x.kind); }} />
            ))}
          </View>
          <Button variant="primary" size="small" label="Start" onPress={() => go(1)} />
        </>
      )}

      {step === 1 && (
        <>
          <Text style={s.body}>
            {`You add ${RAT} to ${k.name}. They’re on Tab Rat, so their name is linked to their account.`}
          </Text>
          <View style={s.card}>
            <Text style={s.cardTitle} numberOfLines={1}>{k.name}</Text>
            <View style={s.rats}>
              <View style={s.rat}><Avatar name={me} index={0} size={30} /><Text style={s.ratName}>{me}</Text></View>
              <View style={s.rat}><Avatar name={RAT} index={1} size={30} /><Text style={s.ratName}>{RAT}</Text></View>
            </View>
            <Text style={s.hint}>{`${RAT} is on Tab Rat`}</Text>
          </View>
          <Text style={s.body}>{`Nothing happens yet. ${RAT} is only invited when ${k.kind === 'bill' ? 'the bill is split' : 'it’s saved'}.`}</Text>
          <View style={s.row}>
            <Button variant="secondary" size="small" filled label="Back" onPress={() => go(0)} />
            <Button variant="primary" size="small" label={k.action} icon={k.kind === 'bill' ? <ScissorIcon color={C.text} size={ChevronSize.medium} /> : undefined}
              onPress={() => { mediumHaptic(); setStep(2); }} />
          </View>
        </>
      )}

      {step === 2 && <Notification who={me} name={k.name} kind={k.kind} onTap={() => { mediumHaptic(); setStep(3); }} />}

      {step === 3 && (
        <>
          <Text style={s.body}>{`${RAT} is now on ${k.name}, so it shows up in their ${k.place}, with a line on their Activity page:`}</Text>
          <ActivityLog
            label="NEW"
            entries={[{
              key: 'invite', who: { name: me, index: 0 },
              parts: [{ t: me, bold: true }, { t: ' added you to ' }, { t: k.name, bold: true }],
              date: 'Today',
            }]}
          />
          <View style={s.row}>
            <Button variant="secondary" size="small" filled label="Replay" onPress={() => go(0)} />
            <Button variant="primary" size="small" label="Done" onPress={close} />
          </View>
        </>
      )}
    </CenteredModal>
  );
}

// What lands on Sam's phone: an iOS-style banner sliding in over a dark lock screen, which is tapped to open it.
function Notification({ who, name, kind, onTap }: { who: string; name: string; kind: Kind; onTap: () => void }) {
  const [slide] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const t = setTimeout(() => Animated.spring(slide, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 140, mass: 0.9 }).start(), 450);
    return () => clearTimeout(t);
  }, [slide]);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = slide.addListener(({ value }) => setShown(value > 0.05));
    return () => slide.removeListener(id);
  }, [slide]);

  return (
    <>
      <View style={s.phone}>
        <Text style={s.clock}>9:41</Text>
        <Animated.View style={{ width: '100%', opacity: slide, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-70, 0] }) }] }}>
          <Pressable style={s.banner} onPress={onTap} accessibilityRole="button" accessibilityLabel={`Notification: ${name}`}>
            <Image source={require('../../assets/images/icon.png')} style={s.appIcon} accessibilityIgnoresInvertColors />
            <View style={{ flex: 1 }}>
              <View style={s.bannerTop}>
                <Text style={s.bannerTitle} numberOfLines={1}>{name}</Text>
                <Text style={s.bannerTime}>now</Text>
              </View>
              <Text style={s.bannerBody} numberOfLines={2}>{`${who} added you to this ${kind} on Tab Rat`}</Text>
            </View>
          </Pressable>
        </Animated.View>
      </View>
      <Text style={s.body}>{shown ? `${RAT}’s phone buzzes the moment it’s saved. Tap the notification.` : `${RAT}’s phone is locked…`}</Text>
    </>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text },
  step: { ...Type.caption, color: C.textSub },
  body: { ...Type.cardDesc, color: C.text },
  hint: { ...Type.caption, color: C.textSub },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  card: { backgroundColor: C.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: C.border, padding: Spacing.md, gap: Spacing.sm },
  cardTitle: { ...Type.cardTitle, color: C.text },
  rats: { flexDirection: 'row', gap: Spacing.lg },
  rat: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  ratName: { ...Type.lineItem, color: C.text },
  phone: { backgroundColor: C.text, borderRadius: Radius.xl, paddingTop: Spacing.lg, paddingBottom: Spacing.xl, paddingHorizontal: Spacing.md, minHeight: 190, alignItems: 'center', gap: Spacing.xl },
  clock: { ...Type.display, color: C.white },
  banner: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center', backgroundColor: C.white, borderRadius: Radius.lg, padding: Spacing.md },
  appIcon: { width: 36, height: 36, borderRadius: Radius.sm },
  bannerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  bannerTitle: { ...Type.cardTitle, color: C.text, flexShrink: 1 },
  bannerTime: { ...Type.caption, color: C.textSub },
  bannerBody: { ...Type.cardDesc, color: C.text },
});
