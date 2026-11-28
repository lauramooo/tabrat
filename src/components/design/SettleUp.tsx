import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { SendIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { fmt, type Settlement, type SettleMode } from '@/utils/calculator';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import { Button } from './Button';
import { ShareCardHeader, ShareImageModal, shareCardStyles } from './ShareImageModal';
import { Text } from './Text';

export const SETTLE_MODE_LABELS: Record<SettleMode, string> = {
  simple: 'Simple',
  fewer: 'Fewer payments',
};
const SETTLE_MODES: SettleMode[] = ['simple', 'fewer'];

/**
 * Simple / Fewer payments toggle + Share button that sits under a WHO OWES WHO label —
 * shared by trip/[id].tsx and home/[id].tsx so both settle-up dashboards stay identical.
 */
export function SettleModeBar({ mode, onModeChange, onShare }: {
  mode: SettleMode;
  onModeChange: (mode: SettleMode) => void;
  onShare: () => void;
}) {
  return (
    <View style={s.bar}>
      <View style={s.toggle}>
        {SETTLE_MODES.map((m) => (
          <Button key={m} variant="filter" size="small" active={mode === m} label={SETTLE_MODE_LABELS[m]}
            onPress={() => { lightHaptic(); onModeChange(m); }} />
        ))}
      </View>
      <Button variant="secondary" size="small" label="Share" icon={<SendIcon color={C.text} size={13} />}
        onPress={() => { selectionHaptic(); onShare(); }} />
    </View>
  );
}

function SettleUpCardContent({ settlements, people, currency, title, subtitle, mode }: {
  settlements: Settlement[]; people: string[]; currency?: string; title: string; subtitle?: string; mode: SettleMode;
}) {
  return (
    <>
      <ShareCardHeader title={title} subtitle={subtitle} />
      <Text style={s.cardCaption}>
        {mode === 'simple' ? 'Who owes who' : 'Who owes who · fewer payments'}
      </Text>
      {settlements.length === 0 && <Text style={s.cardEmpty}>Everyone&apos;s settled up</Text>}
      {settlements.map((t, i) => {
        const idx = people.indexOf(t.from);
        return (
          <View key={`${t.from}→${t.to}`}>
            <View style={shareCardStyles.row}>
              <Avatar name={t.from} index={idx >= 0 ? idx : i} size={32} twoLetter />
              <View style={{ flex: 1 }}>
                <Text style={shareCardStyles.personName} numberOfLines={1}>{t.from}</Text>
                <Text style={s.cardPays} numberOfLines={1}>pays {t.to}</Text>
              </View>
              <Text style={shareCardStyles.bigAmount}>{fmt(t.amount, currency)}</Text>
            </View>
            {i < settlements.length - 1 && <View style={shareCardStyles.sep} />}
          </View>
        );
      })}
    </>
  );
}

function settleUpAsText(settlements: Settlement[], currency: string | undefined, title: string, subtitle?: string) {
  const header = [title, subtitle].filter(Boolean).join(' — ');
  const lines = settlements.length
    ? settlements.map((t) => `${t.from} pays ${t.to} ${fmt(t.amount, currency)}`)
    : ["Everyone's settled up"];
  return [header, '', 'Who owes who', ...lines].join('\n');
}

/** Share-as-image sheet for a trip/home's who owes who, with both settle modes to pick from. */
export function SettleUpShareModal({ title, subtitle, people, currency, settlements, initialMode, onClose }: {
  title: string;
  subtitle?: string;
  /** Group's people in display order — keeps avatar colors matching the dashboard. */
  people: string[];
  currency?: string;
  settlements: Record<SettleMode, Settlement[]>;
  initialMode: SettleMode;
  onClose: () => void;
}) {
  return (
    <ShareImageModal
      title="Share who owes who"
      fileName="who-owes-who.png"
      initialKey={initialMode}
      onClose={onClose}
      variants={SETTLE_MODES.map((m) => ({
        key: m,
        label: SETTLE_MODE_LABELS[m],
        content: <SettleUpCardContent settlements={settlements[m]} people={people} currency={currency} title={title} subtitle={subtitle} mode={m} />,
        text: settleUpAsText(settlements[m], currency, title, subtitle),
      }))}
    />
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 },
  toggle: { flexDirection: 'row', gap: 8, flexShrink: 1, flexWrap: 'wrap' },
  cardCaption: { ...Type.fieldLabel, color: C.textSub, textAlign: 'center', textTransform: 'uppercase', marginBottom: 4 },
  cardEmpty: { ...Type.cardDesc, color: C.textSub, textAlign: 'center', paddingVertical: 8 },
  cardPays: { ...Type.cardDesc, color: C.textSub, marginTop: -2 },
});
