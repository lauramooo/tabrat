import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CopiedIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Radius } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { Text } from './Text';

type Toast = {
  message?: string;
  Icon?: (p: { color?: string; size?: number }) => React.ReactNode;
  /** A word on the chip that does something when tapped ("Undo"); the chip then stays up a little longer. */
  action?: { label: string; onPress: () => void };
};

const ShowToast = createContext<(toast: Toast) => void>(() => {});

/** Shows a black chip with this message at the bottom for a moment. */
export const useShowToast = () => useContext(ShowToast);

/** Call after putting something on the clipboard: shows "Copied!" at the bottom for a moment. */
export function useShowCopied() {
  const show = useShowToast();
  return () => show({ message: 'Copied!', Icon: CopiedIcon });
}

/** Where that chip appears: the bottom of whatever view holds this. Every pop-up's backdrop has one. */
export function CopiedToastHost({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = (next: Toast) => {
    clearTimeout(timer.current);
    setToast(next);
    timer.current = setTimeout(() => setToast(null), next.action ? 5000 : 2000);
  };
  return (
    <ShowToast.Provider value={show}>
      {children}
      {toast && (
        <View pointerEvents={toast.action ? 'box-none' : 'none'} style={s.wrap}>
          <View style={s.chip} accessibilityLiveRegion="polite">
            {toast.Icon && <toast.Icon color={C.bg} size={15} />}
            {!!toast.message && <Text style={s.text} numberOfLines={1}>{toast.message}</Text>}
            {toast.action && (
              <Pressable hitSlop={10} onPress={() => { clearTimeout(timer.current); setToast(null); toast.action!.onPress(); }}>
                <Text style={s.action}>{toast.action.label}</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
    </ShowToast.Provider>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 48, alignItems: 'center', paddingHorizontal: 24 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.text, borderRadius: Radius.pill, paddingHorizontal: 14, height: 36 },
  text: { ...Type.pillLabel, color: C.bg, flexShrink: 1 },
  action: { ...Type.pillLabel, color: C.white, marginLeft: 0 },
});
