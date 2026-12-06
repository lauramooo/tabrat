import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AlertIcon, ProgressIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { retryFailed, useSyncHealth } from '@/lib/outbox';
import { timeAgo } from '@/utils/date';
import { Card } from './Card';
import { IconBadge } from './IconBadge';
import { Text } from './Text';

// Says out loud whether the figures under it are everyone's figures yet. Three states:
//
//  · changes that have given up retrying — the only case that needs attention, so it's the only
//    one that gets a card, and tapping it tries again
//  · changes still on their way up, so a total that doesn't match someone else's is explained
//  · otherwise, how long ago the server was last read, so a stale balance reads as stale
//
// Shared by trip/balance.tsx and home/balance.tsx, where a wrong number costs the most.
export function SyncNotice() {
  const { pending, failed, lastPulledAt } = useSyncHealth();

  // "4m ago" has to keep up on a screen left open.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  if (failed > 0) {
    return (
      <View style={s.wrap}>
        <Card onPress={() => { void retryFailed(); }} pressBorderColor={C.error}>
          <IconBadge bg={C.error}><AlertIcon size={16} color={C.errorFg} /></IconBadge>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>
              {failed === 1 ? "1 change hasn't saved" : `${failed} changes haven't saved`}
            </Text>
            <Text style={s.desc}>Everyone else still sees the old totals. Tap to try again.</Text>
          </View>
        </Card>
      </View>
    );
  }

  if (pending > 0) {
    return (
      <View style={s.line}>
        <ProgressIcon size={12} color={C.textDim} />
        <Text style={s.lineText}>{pending === 1 ? 'Saving 1 change…' : `Saving ${pending} changes…`}</Text>
      </View>
    );
  }

  if (!lastPulledAt) return null;
  return (
    <View style={s.line}>
      <Text style={s.lineText}>{`Updated ${timeAgo(lastPulledAt)}`}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: Spacing.sm, marginBottom: Spacing.md, paddingHorizontal: Spacing.lg },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, paddingTop: Spacing.md },
  lineText: { ...Type.caption, color: C.textDim },
  title: { ...Type.cardTitle, color: C.text },
  desc: { ...Type.cardDesc, color: C.textSub },
});
