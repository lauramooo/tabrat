import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { mediumHaptic } from '@/utils/haptics';
import { Text } from './Text';

// How long Copied! stays.
const COPIED_MS = 1500;

/**
 * Every button that copies something: `copy` puts it on the clipboard with a buzz, and `copied` is true for a moment
 * after, while the button shows its `CopiedTag`.
 */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async (text: string) => {
    mediumHaptic();
    await Clipboard.setStringAsync(text);
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  };
  return { copied, copy };
}

/**
 * What's inside every chip, pill or button that copies something: its own icon and words, or — for a moment after a
 * tap (`useCopy`'s `copied`) — just Copied!, the chip turned black (C.text, its words C.bg in their own font). The chip
 * keeps its size: its contents stay laid out underneath, unseen, and the black face sits over the whole chip, its stroke
 * too. Put it as the chip's only child; `style` is the chip's own row (its gap), `textStyle` its words' font, `border`
 * the chip's stroke width (so the black covers it).
 */
export function CopyFace({ copied, textStyle, style, border = 0, children }: {
  copied: boolean; textStyle?: StyleProp<TextStyle>; style?: StyleProp<ViewStyle>; border?: number; children: React.ReactNode;
}) {
  return (
    <>
      <View style={[s.face, style, copied && s.hidden]}>{children}</View>
      {copied && (
        <View pointerEvents="none" style={[s.over, { top: -border, left: -border, right: -border, bottom: -border }]} accessibilityLiveRegion="polite">
          <Text style={[s.faceText, textStyle, s.onBlack]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Copied!</Text>
        </View>
      )}
    </>
  );
}

/**
 * The small black Copied! chip that takes a bare copy icon's place for a moment (a handle's or a code's copy icon, with
 * no chip round it). Anything that is a chip, pill or button uses `CopyFace` instead.
 */
export function CopiedTag() {
  return <View style={s.copied} accessibilityLiveRegion="polite"><Text style={s.copiedText}>Copied!</Text></View>;
}

const s = StyleSheet.create({
  face: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, maxWidth: '100%' },
  hidden: { opacity: 0 },
  over: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: C.text, borderRadius: Radius.pill },
  faceText: { ...Type.pillLabel },
  onBlack: { color: C.bg },
  // The black button's look, small.
  copied: { backgroundColor: C.text, borderRadius: Radius.pill, paddingHorizontal: Spacing.sm },
  copiedText: { ...Type.pillLabel, color: C.bg },
});
