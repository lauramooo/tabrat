import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { LinkIcon, PayAppLogoIcon, PencilIcon, SendIcon } from '@/components/FigmaIcons';
import { payShareMessage, PayWallet } from '@/components/PayPass';
import { appOf, displayHandle, HandleInput, handleAsk, PAY_APPS, prefixOf, type PayAppId, type PayPreferences } from '@/components/PayPreferences';
import { PersonChip } from '@/components/PersonChip';
import {
  Button, EditSheet, FieldLabel, ModalButtons, SeeAllHeading, ToggleSwitch,
} from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { shareText } from '@/utils/share';
import { ownPayPageUrl } from '@/utils/payMethods';

/**
 * Settings' Payment apps, as Apple Pay shows bank cards: a card per app you use (`PayWallet`, as a rat's Wallet) —
 * its logo, your handle on it, Preferred on the one you'd most like to be paid on, which starts in the middle. Under
 * the middle card you can Edit it in a sheet from the bottom to change or remove, open your page on the app (where it
 * has one), or share your handle, the main one; the + just after the heading opens one to add another. Edits go
 * into `prefs`, which Settings saves as they change.
 */
export function PaymentApps({ prefs }: { prefs: PayPreferences }) {
  const { apps, payHandles, defaultApp } = prefs;
  const [editing, setEditing] = useState<PayAppId | null>(null);
  const [adding, setAdding] = useState(false);
  const canAdd = apps.length < PAY_APPS.length;
  return (
    <View>
      {/* The heading, with its + just after it, as Home's GROUPS and TABS. */}
      <SeeAllHeading label="Payment apps" style={s.headingRow}
        onAdd={canAdd ? () => setAdding(true) : undefined} addLabel="Add payment app" />

      {apps.length === 0 && (
        <Text style={s.empty}>Add the apps you pay and get paid with, so your rats know where to send money.</Text>
      )}
      {apps.length > 0 && (
        <PayWallet
          cards={apps.map((id) => {
            const handle = payHandles[id];
            return { app: id, name: appOf(id).name, handle: handle ? displayHandle(handle) : handleAsk(id), missing: !handle, preferred: defaultApp === id };
          })}
          // The card in the middle's ways: Edit on the left (the sheet: change the handle, make it preferred
          // or remove it), then, once there's a handle, open your page on the app (where it has one) and, as the main
          // one on the right, share your handle (and your page's link).
          actions={(id) => {
            const handle = payHandles[id];
            return (
              <>
                <Button variant="secondary" size="small" label="Edit" icon={<PencilIcon color={C.text} size={14} />}
                  onPress={() => { selectionHaptic(); setEditing(id); }} />
                {!!handle && !!ownPayPageUrl(id, handle) && (
                  <Button variant="secondary" size="small" keepCase label={`Open ${appOf(id).name}`} icon={<LinkIcon color={C.text} size={14} />}
                    onPress={() => { selectionHaptic(); void Linking.openURL(ownPayPageUrl(id, handle)!).catch(() => {}); }} />
                )}
                {!!handle && (
                  <Button variant="primary" size="small" label="Share" icon={<SendIcon color={C.text} size={13} />}
                    onPress={() => { mediumHaptic(); void shareText(payShareMessage(id, handle)); }} />
                )}
              </>
            );
          }} />
      )}

      {/* Mounted only while open, so each starts from what's saved. */}
      {editing && <AppSheet prefs={prefs} id={editing} onClose={() => setEditing(null)} />}
      {adding && <AppSheet prefs={prefs} onClose={() => setAdding(false)} />}
    </View>
  );
}

/** One app in a sheet: your handle on it and whether it's the preferred one. Without `id`, adds an app (picked first). */
function AppSheet({ prefs, id, onClose }: { prefs: PayPreferences; id?: PayAppId; onClose: () => void }) {
  const { apps, payHandles, defaultApp, toggleApp, setHandleFor, setDefaultApp } = prefs;
  const [picked, setPicked] = useState<PayAppId | null>(id ?? null);
  const app = picked ? appOf(picked) : null;
  const prefix = app ? prefixOf(app.kind) : null;
  // Only the name is typed; the @ or $ sits in front of the field.
  const [bare, setBare] = useState(() => (id ? (payHandles[id] ?? '').replace(/^[@$]+/, '') : ''));
  const [preferred, setPreferred] = useState(id ? defaultApp === id : !defaultApp);
  const choices = PAY_APPS.filter((a) => !apps.includes(a.id));
  // Only one app is preferred: turning it on moves it here; turning it off hands it to another app you have.
  const preferOrNot = (app: PayAppId, on: boolean) => {
    if (on) setDefaultApp(app);
    else if (defaultApp === app) setDefaultApp(apps.find((a) => a !== app) ?? null);
  };

  const save = () => {
    if (!picked) return;
    lightHaptic();
    if (!id) toggleApp(picked);
    const typed = bare.trim();
    setHandleFor(picked, prefix && typed ? prefix + typed.replace(/^[@$]+/, '') : typed);
    preferOrNot(picked, preferred);
    onClose();
  };

  return (
    <EditSheet visible onClose={onClose} title={id ? appOf(id).name : 'Add payment app'}>
      {!id && (
        <View>
          <FieldLabel>APP</FieldLabel>
          <View style={s.chips}>
            {/* As a bill's Assign chips: outlined, filled in when picked. */}
            {choices.map((a, i) => (
              <PersonChip key={a.id} name={a.name} index={i} selected={picked === a.id} icon={<PayAppLogoIcon app={a.id} size={16} />}
                onPress={() => { selectionHaptic(); if (picked === a.id) setPicked(null); else { setPicked(a.id); setBare(''); } }} />
            ))}
          </View>
        </View>
      )}
      {app && (
        <>
          <View>
            <FieldLabel>{app.kind === 'contact' ? 'PHONE OR EMAIL' : app.kind === 'phone' ? 'PHONE NUMBER' : 'YOUR HANDLE'}</FieldLabel>
            <HandleInput id={app.id} bare={bare} onChangeBare={setBare} />
          </View>
          {/* The one your rats are asked to pay you on. */}
          {/* An app you have already turns Preferred on or off at once — on here takes it off the other — so the rows
              behind the sheet follow straight away; a new one's waits for Add. */}
          <ToggleSwitch label="Preferred" labelAfter value={preferred} style={s.preferred}
            onChange={(on) => { setPreferred(on); if (id) preferOrNot(id, on); }} />
        </>
      )}
      <ModalButtons>
        {!!id && (
          <Button variant="destructive" size="small" label="Remove" style={s.remove}
            onPress={() => { lightHaptic(); toggleApp(id); onClose(); }} />
        )}
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label={id ? 'Save' : 'Add'} disabled={!picked} onPress={save} />
      </ModalButtons>
    </EditSheet>
  );
}

const s = StyleSheet.create({
  // Content Spacing.sm under the heading, as under any heading.
  headingRow: { marginBottom: Spacing.sm },
  empty: { ...Type.note, color: C.textDim, marginBottom: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  preferred: { alignSelf: 'flex-start' },
  // Away from Cancel and Save, at the far left.
  remove: { marginRight: 'auto' },
});
