import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ToggleSwitch } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { nudgeFor, setAutoNudges, useAutoNudges } from '@/lib/autoNudges';
import { canRemind } from '@/lib/reminders';
import { fmtDate } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { selectionHaptic } from '@/utils/haptics';
import { useMyName } from '@/utils/sortPeople';
import { fromNames, togetherName } from '@/utils/households';
import type { MyDebt } from '@/utils/useMyDebts';

/**
 * "Remind them for me": Tab Rat chases these debts so you don't have to — a friendly nudge a week apart,
 * three at most, never at night, and it stops by itself once they've paid. Under the switch, anyone who's
 * asked for time ("waiting for payday") says until when. Nothing shows when nobody here is on Tab Rat.
 */
export function AutoNudgeToggle({ debts }: { debts: MyDebt[] }) {
  const myName = useMyName();
  const rows = useAutoNudges((s) => s.rows);
  const reachable = debts.filter(canRemind);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (reachable.length === 0) return null;
  const on = reachable.every((d) => !!nudgeFor(rows, d));
  const held = reachable.flatMap((d) => {
    const r = nudgeFor(rows, d);
    return r?.pausedUntil ? [`${togetherName(fromNames(d.debt))} asked for time: ${r.pausedReason === 'payday' ? 'payday' : 'held'} on ${fmtDate(new Date(r.pausedUntil))}`] : [];
  });
  const change = async (next: boolean) => {
    selectionHaptic();
    setBusy(true);
    setError('');
    try {
      await setAutoNudges(reachable, next, myName);
    } catch (e) {
      setError(errorMessage(e, 'Could not change that'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={s.wrap}>
      <View style={s.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.title}>Remind them for me</Text>
          <Text style={s.sub}>{"A friendly nudge each week, 3 at most. Stops once they've paid."}</Text>
        </View>
        <ToggleSwitch value={on} onChange={(v) => { if (!busy) void change(v); }} accessibilityLabel="Remind them for me" />
      </View>
      {held.map((h) => <Text key={h} style={s.sub}>{h}</Text>)}
      {!!error && <Text style={s.error}>{error}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: Spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  title: { ...Type.pillLabel, color: C.text },
  sub: { ...Type.caption, color: C.textDim },
  error: { ...Type.caption, color: C.errorText },
});
