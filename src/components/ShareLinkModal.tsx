import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { CopyIcon, SendIcon } from '@/components/FigmaIcons';
import { Button, CenteredModal, CopiedToastHost, ModalButtons, ToggleSwitch, useCopy } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { setShareLink, shareLinkUrl } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';

/**
 * A trip, home or bill's view-only web link, for the friend who won't install the app: anyone with it sees the
 * expenses and who owes who (names and amounts, nothing else) and can say "I paid", which waits for the person
 * paid to confirm. Off until turned on here; turning it off kills the link, and on again makes a new one.
 */
export function ShareLinkModal({ kind, id, name, token, onClose }: {
  kind: 'trip' | 'home' | 'bill'; id: string; name: string; token?: string; onClose: () => void;
}) {
  return (
    <CenteredModal visible onClose={onClose} title={<Text style={s.title}>View-only link</Text>}>
      <CopiedToastHost><LinkBody kind={kind} id={id} name={name} token={token} /></CopiedToastHost>
    </CenteredModal>
  );
}

function LinkBody({ kind, id, name, token }: { kind: 'trip' | 'home' | 'bill'; id: string; name: string; token?: string }) {
  const setShareToken = useSplitStore((s) => s.setShareToken);
  const { copied, copy } = useCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = token ? shareLinkUrl(token) : null;

  const toggle = async (on: boolean) => {
    selectionHaptic();
    setBusy(true);
    setError('');
    try {
      setShareToken(kind, id, await setShareLink(kind, id, on));
    } catch (e) {
      setError(errorMessage(e, on ? 'Could not make the link' : 'Could not turn the link off'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.body}>
      <Text style={s.lead}>
        For anyone without the app: they see every expense and who owes who — names and amounts, nothing else — and can say they paid. You confirm it here.
      </Text>
      <View style={s.row}>
        <Text style={s.rowLabel}>{url ? 'Link is on' : 'Link is off'}</Text>
        <ToggleSwitch value={!!url} onChange={(v) => { if (!busy) void toggle(v); }} accessibilityLabel="View-only link" />
      </View>
      {url && <Text style={s.url} selectable numberOfLines={2}>{url}</Text>}
      {!!error && <Text style={s.error}>{error}</Text>}
      {url && (
        <ModalButtons>
          <Button variant="secondary" size="small" label="Copy" icon={<CopyIcon color={C.text} size={13} />}
            copied={copied} onPress={() => { void copy(url); }} />
          <Button variant="primary" size="small" label="Share" icon={<SendIcon color={C.text} size={13} />}
            onPress={() => { mediumHaptic(); void Share.share({ message: `${name} on Tab Rat — see who owes who: ${url}` }); }} />
        </ModalButtons>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text },
  body: { gap: Spacing.md },
  lead: { ...Type.note, color: C.textSub },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowLabel: { ...Type.pillLabel, color: C.text },
  url: { ...Type.caption, color: C.text, backgroundColor: C.card, borderRadius: Radius.md, padding: Spacing.sm },
  error: { ...Type.caption, color: C.errorText },
});
