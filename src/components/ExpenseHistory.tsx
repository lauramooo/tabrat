import { useState, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppInput, Button, Card, EditSheet, FieldLabel, ModalButtons } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmtDate } from '@/utils/date';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { useNickname } from '@/utils/nicknames';
import { sameName, useMyName } from '@/utils/sortPeople';

const SHOWN = 3;

/**
 * Under an expense or bill: anyone's "I didn't have this" flag (with what they said), the button to raise
 * your own — a note is optional — and its history of edits, newest first. A flag can be taken off by whoever
 * raised it or whoever paid; while any is open on a group, Tab Rat's auto-nudges for it hold off.
 * `buttonsRef` goes to the page's `KeyboardAwareScrollView` `keepInView`: it's only set while the note is
 * being written, so the keyboard lifts the note and its Flag it button together and no other field.
 *
 * `flagInMenu`: raising one is the page's More options → Something's off (`FlagSheet`), so only the flags already
 * raised show here (a bill's Split tab).
 */
export function ExpenseHistory({ recordId, buttonsRef, flagInMenu = false }: { recordId: string; buttonsRef?: RefObject<View | null>; flagInMenu?: boolean }) {
  const record = useSplitStore((s) => s.history.find((r) => r.id === recordId));
  const { raiseDispute, resolveDispute } = useSplitStore();
  const myName = useMyName();
  const nick = useNickname();
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState('');
  const [showAll, setShowAll] = useState(false);
  if (!record) return null;

  const isMe = (n?: string) => !!n && !!myName && sameName(n, myName);
  const who = (n: string) => (isMe(n) ? 'You' : nick(n));
  const disputes = record.disputes ?? [];
  const onIt = record.people.some((p) => isMe(p));
  const mine = disputes.some((d) => isMe(d.name));
  const canRaise = onIt && !mine && !flagInMenu;
  const revisions = [...(record.revisions ?? [])].reverse();
  const shown = showAll ? revisions : revisions.slice(0, SHOWN);
  const me = record.people.find((p) => isMe(p));

  return (
    <View style={s.wrap}>
      {(disputes.length > 0 || canRaise) && <FieldLabel style={{ marginBottom: 0 }}>{'SOMETHING’S OFF?'}</FieldLabel>}
      {disputes.map((d) => (
        <Card key={d.name} row={false} style={s.flag}>
          <Text style={s.flagTitle}>{`${who(d.name)} didn't have this`}</Text>
          {!!d.note && <Text style={s.flagNote}>“{d.note}”</Text>}
          <View style={s.flagFoot}>
            <Text style={s.meta}>{fmtDate(new Date(d.at))} · reminders paused</Text>
            {(isMe(d.name) || isMe(record.paidByName)) && (
              <Button variant="secondary" size="small" label="Sorted" onPress={() => { mediumHaptic(); resolveDispute(record.id, d.name); }} />
            )}
          </View>
        </Card>
      ))}

      {canRaise && (writing ? (
        <View style={s.write}>
          <AppInput value={note} onChangeText={setNote} placeholder="Anything to add? (optional)" maxLength={280} multiline autoFocus
            accessibilityLabel="Note" style={s.note} />
          <View style={s.buttons} ref={buttonsRef} collapsable={false}>
            <Button variant="secondary" size="small" label="Cancel" onPress={() => { setWriting(false); setNote(''); }} />
            <Button variant="primary" size="small" label="Flag it"
              onPress={() => { mediumHaptic(); if (me) raiseDispute(record.id, me, note); setWriting(false); setNote(''); }} />
          </View>
        </View>
      ) : (
        <Button variant="secondary" size="small" label="I didn't have this" style={{ alignSelf: 'flex-start' }}
          onPress={() => { selectionHaptic(); setWriting(true); }} />
      ))}

      {revisions.length > 0 && (
        <>
          <FieldLabel style={{ marginTop: Spacing.md, marginBottom: 0 }}>HISTORY</FieldLabel>
          {shown.map((r) => (
            <View key={`${r.at}-${r.by}`} style={s.rev}>
              <Text style={s.meta}>{who(r.by)} · {fmtDate(new Date(r.at))}</Text>
              {r.changes.map((c) => <Text key={c} style={s.change}>{c}</Text>)}
            </View>
          ))}
          {revisions.length > SHOWN && (
            <Button variant="secondary" size="small" label={showAll ? 'Show less' : `Show all ${revisions.length}`} style={{ alignSelf: 'flex-start' }}
              onPress={() => { selectionHaptic(); setShowAll((v) => !v); }} />
          )}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: Spacing.sm, marginTop: Spacing.md },
  flag: { gap: Spacing.xs },
  flagTitle: { ...Type.pillLabel, color: C.text },
  flagNote: { ...Type.note, color: C.textSub },
  flagFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  meta: { ...Type.caption, color: C.textDim },
  write: { gap: Spacing.sm },
  note: { minHeight: 72, alignItems: 'flex-start', paddingVertical: Spacing.sm },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
  rev: { gap: 2 },
  change: { ...Type.note, color: C.textSub },
});

/** Whether you can say something's off on this bill or expense: you're on it and haven't already. */
export function useCanFlag(recordId: string | null | undefined) {
  const record = useSplitStore((s) => (recordId ? s.history.find((r) => r.id === recordId) : undefined));
  const myName = useMyName();
  if (!record || !myName) return false;
  return record.people.some((p) => sameName(p, myName)) && !(record.disputes ?? []).some((d) => sameName(d.name, myName));
}

/** More options → Something's off: "I didn't have this", with a note if you like. */
export function FlagSheet({ recordId, onClose }: { recordId: string; onClose: () => void }) {
  const record = useSplitStore((s) => s.history.find((r) => r.id === recordId));
  const raiseDispute = useSplitStore((s) => s.raiseDispute);
  const myName = useMyName();
  const [note, setNote] = useState('');
  const me = record?.people.find((p) => !!myName && sameName(p, myName));
  return (
    <EditSheet visible onClose={onClose} title="Something’s off?">
      <Text style={s.flagNote}>Say you didn&apos;t have this. Everyone on it sees it, and reminders about it pause until it&apos;s sorted.</Text>
      <AppInput value={note} onChangeText={setNote} placeholder="Anything to add? (optional)" maxLength={280} multiline autoFocus
        accessibilityLabel="Note" style={s.note} />
      <ModalButtons>
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label="I didn't have this" disabled={!me}
          onPress={() => { mediumHaptic(); if (record && me) raiseDispute(record.id, me, note); onClose(); }} />
      </ModalButtons>
    </EditSheet>
  );
}
