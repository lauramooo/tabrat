import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PressBtn } from '@/components/PressBtn';
import { BellIcon } from '@/components/FigmaIcons';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';

// The tab bar scales every icon by 1.5 per artboard unit; the bell's artboard is 16 tall, so it
// matches the menu icons' size and line weight at 24.
const SIZE = 24;

/**
 * Home's notifications bell, filling yellow while pressed. `count` is things that need you (a number); `dot` marks something that merely involves
 * you; neither shows nothing.
 */
export function BellButton({ count, dot, onPress }: { count: number; dot: boolean; onPress: () => void }) {
  const [pressed, setPressed] = useState(false);
  return (
    <PressBtn
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      noShadow
      activeOpacity={1}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `Activity, ${count} need you` : dot ? 'Activity, new' : 'Activity'}
    >
      <BellIcon color={C.text} size={SIZE} filled={pressed} fillColor={C.yellow} />
      {count > 0 ? (
        <View style={s.count}><Text style={s.countText}>{count > 9 ? '9+' : count}</Text></View>
      ) : dot ? (
        <View style={s.dot} />
      ) : null}
    </PressBtn>
  );
}

const s = StyleSheet.create({
  count: {
    position: 'absolute', top: -8, right: -8, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5,
    backgroundColor: C.text, alignItems: 'center', justifyContent: 'center',
  },
  countText: { ...Type.caption, color: C.white, lineHeight: 15 },
  dot: { position: 'absolute', top: -2, right: -2, width: 12, height: 12, borderRadius: 6, backgroundColor: C.text, borderWidth: 2, borderColor: C.bg },
});
