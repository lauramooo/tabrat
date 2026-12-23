import { ReactNode, useEffect, useRef, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { SendIcon } from '@/components/FigmaIcons';
import { RatBubbles } from '@/components/RatBubbles';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import { waitForPhotos } from '@/utils/photoLoading';
import { Button } from './Button';
import { CloseButton } from './CircleButtons';
import { modalTitleStyle } from './FullModal';
import { ModalBackdrop } from './ModalBackdrop';
import { Text } from './Text';

// -- Receipt torn-edge decoration -----------------------------------------------

const TOOTH_HEIGHT = 9;
const SHARE_CARD_WIDTH = 360;

// A row of white triangular "teeth" tapering to points away from the card, so the cream page
// shows through the gaps between them — reads as the card's own edge being torn rather than a
// separate shape sitting on it. Pre-baked as a fully OPAQUE 360x9 PNG (C.bg #FFFBEF baked directly into
// the "notch" pixels, not left transparent) rather than drawn at runtime with SVG/border tricks:
// react-native-view-shot's web capture silently drops border-triangle Views, react-native-svg
// content, AND transparent-PNG <Image>s alike when rasterizing — plain opaque pixels are the one
// thing that survives that capture reliably (confirmed by testing a flat opaque-color View, which
// captures fine), so this trades a hardcoded background color for something that actually renders.
// The same goes for anything drawn inside a share card: no SVG icons, they won't show up.
const ZIGZAG_TOP_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAWgAAAAJCAYAAAAfOraeAAAAf0lEQVR42u3UsQ3AIAwEQO+/bAZIQaqUCByMFIl76UsOu3G0+2qqqvq/RurBm10D8fl8Pj95oHupHpzP5/P5iQM9yq7h+Xw+/3A/lvDVJfh8Pp+fPNBfUz04n8/nH+xHGT67BJ/P5/On/CjFR0vw+Xw+f9qPUrj3EZ/P5/PT/gP8O+OgLprLFQAAAABJRU5ErkJggg==';
const ZIGZAG_BOTTOM_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAWgAAAAJCAYAAAAfOraeAAAAgUlEQVR42u3UMQqAQAwEwPz/sz7A4sRGRDg9LxEsZiHt7FaJJiIiv0y0dflO320+n8/nT/lxlFQWnU0+n8/nT/lRXtIbz+fz+fxXfpSWPI3n8/l8/rAfJUWjw/l8Pp8/7Ee6ZHY8n8/n85MP+q4kO57P5/P5yQd9Laoazufz+fzubT0Y/8A34RJ9AAAAAElFTkSuQmCC';
function ReceiptZigzagEdge({ flip = false }: { flip?: boolean }) {
  return (
    <Image
      source={{ uri: flip ? ZIGZAG_BOTTOM_URI : ZIGZAG_TOP_URI }}
      style={{ width: '100%', height: TOOTH_HEIGHT }}
      resizeMode="stretch"
    />
  );
}

/**
 * The torn-receipt look every share image uses: zigzag edges around a white card. `fluid` fills
 * its container instead of the fixed share-image width — for receipts shown inside a modal.
 */
export function ReceiptFrame({ children, fluid = false }: { children: ReactNode; fluid?: boolean }) {
  return (
    <View style={{ width: fluid ? '100%' : SHARE_CARD_WIDTH, alignSelf: 'center' }}>
      <ReceiptZigzagEdge />
      <View style={s.shareCard}>{children}</View>
      <ReceiptZigzagEdge flip />
    </View>
  );
}

/** Centered title / date / share-code block at the top of a share card. */
export function ShareCardHeader({ title, subtitle, date, code, mono, spaced }: { title?: string; subtitle?: string; /** On a line of its own under the subtitle. */ date?: string; /** More room under the title. */ spaced?: boolean; code?: string; /** Set in the receipt's DM Mono capitals. */ mono?: boolean }) {
  if (!title && !subtitle && !date && !code) return null;
  return (
    <View style={{ alignItems: 'center', marginBottom: 4 }}>
      {!!title && <Text style={[shareCardStyles.title, spaced && { marginBottom: 10 }, mono && shareCardStyles.mono, mono && { fontFamily: 'DMMono_500Medium' }]}>{title}</Text>}
      {!!subtitle && <Text style={[shareCardStyles.date, mono && shareCardStyles.mono]}>{subtitle}</Text>}
      {!!date && <Text style={[shareCardStyles.date, mono && shareCardStyles.mono]}>{date}</Text>}
      {!!code && <Text style={[shareCardStyles.code, mono && shareCardStyles.mono]}>Tab code: {code}</Text>}
    </View>
  );
}

// Text styles for share-card content — the card is always white, so text colors are fixed dark
// rather than theme tokens that could go light in dark mode.
export const shareCardStyles = StyleSheet.create({
  title: { fontFamily: 'Poppins_900Black', fontSize: 20, color: '#1a1a1a', textAlign: 'center' },
  date: { ...Type.cardDesc, color: C.textSub, marginTop: 2 },
  code: { ...Type.fieldLabel, color: C.textSub, marginTop: 4, letterSpacing: 0.3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // The same two sizes as a line item: the name in the body weight, the amount bold.
  personName: { flex: 1, ...Type.cardDesc, color: '#1a1a1a' },
  bigAmount: { ...Type.cardTitle, color: '#1a1a1a' },
  sep: { height: 1, backgroundColor: '#eee', marginVertical: 8 },
  mono: { fontFamily: 'DMMono_400Regular', textTransform: 'uppercase' },
});

// -- Share image modal ---------------------------------------------------------

export type ShareImageVariant = {
  key: string;
  /** Toggle label — the toggle only shows when there's more than one variant. */
  label: string;
  /** Card body, rendered off-screen inside the torn-receipt frame and captured as a PNG. */
  content: ReactNode;
  /** Plain-text fallback for when the image can't be made. */
  text: string;
};

// Gives up on an image after this long and falls back to sharing text, rather than leaving the
// sheet on "Generating preview…" forever.
const CAPTURE_TIMEOUT_MS = 12000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), ms);
    p.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

/** Snapshots a laid-out view as a PNG (tmp file URI). Throws if it can't. */
export async function captureView(node: View): Promise<string> {
  // Let everyone's photo arrive and the freshly laid-out card actually draw before snapshotting it.
  await waitForPhotos();
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  // renderInContext: the default snapshot method silently fails (or comes back blank) on
  // large off-screen views — exactly the tall card a big group makes.
  return withTimeout(
    captureRef(node, { format: 'png', quality: 1, result: 'tmpfile', useRenderInContext: true }),
    CAPTURE_TIMEOUT_MS,
  );
}

/** Hands an image to the share sheet (downloads it on web); falls back to sharing `text`. */
export async function shareImage(uri: string | null, fileName: string, text: string) {
  if (!uri) { await Share.share({ message: text }); return; }
  if (Platform.OS === 'web') {
    // Where the browser can share files (phones, some desktops), that's what Share means; otherwise it downloads.
    try {
      const file = new File([await (await fetch(uri)).blob()], fileName, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
    }
    const a = document.createElement('a');
    a.href = uri;
    a.download = fileName;
    a.click();
    return;
  }
  try {
    await Share.share({ url: uri });
  } catch {
    await Share.share({ message: text });
  }
}

/**
 * "Share summary" sheet: snapshots a receipt-style card as an image and hands it to the share
 * sheet (or downloads it on web). One canonical version for every screen that exports an image —
 * bills (Short/Full) and trip/home settle-ups (Simple/Fewer payments).
 */
export function ShareImageModal({ variants, initialKey, fileName, title = 'Share summary', extra, actions, rats, onClose }: {
  variants: ShareImageVariant[];
  /**
   * Pick by rat instead of by pill: the bubbles of a Balance section, All first. The variants are then keyed '' for
   * all rats and each rat's own `id` here.
   */
  rats?: { names: { id: string; name: string; index?: number }[]; myName?: string | null };
  initialKey?: string;
  /** Web download name, e.g. 'bill-summary.png' — or one per variant. */
  fileName: string | ((key: string) => string);
  title?: string;
  /** Rendered between the preview and the Share button (e.g. a share-code row). */
  extra?: ReactNode;
  /** More buttons, beside the one that shares the image. */
  actions?: ReactNode;
  onClose: () => void;
}) {
  const [mode, setMode] = useState(initialKey ?? variants[0].key);
  // Every variant is rendered off-screen and captured once each (the current one first), so
  // switching between them is instant instead of regenerating every time.
  const refs = useRef<Record<string, View | null>>({});
  const [cardSize, setCardSize] = useState<Record<string, { w: number; h: number }>>({});
  const [shots, setShots] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const capturing = useRef<Record<string, boolean>>({});

  const capture = async (key: string) => {
    const node = refs.current[key];
    if (capturing.current[key] || !node) return;
    capturing.current[key] = true;
    try {
      const uri = await captureView(node);
      setShots((s) => ({ ...s, [key]: uri }));
    } catch (e) {
      console.log('[ShareImageModal] captureRef failed:', e);
      setFailed((f) => ({ ...f, [key]: true }));
    }
  };

  // Capture once each card has laid out: the current variant first, then the rest in the background.
  useEffect(() => {
    const pending = (k: string) => cardSize[k] && !shots[k] && !failed[k];
    if (pending(mode)) { capture(mode); return; }
    const next = variants.find((v) => pending(v.key));
    if (next) capture(next.key);
  }, [cardSize, shots, failed, mode]);

  const onCardLayout = (key: string) => (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w > 0 && h > 0 && !cardSize[key]) setCardSize((s) => ({ ...s, [key]: { w, h } }));
  };

  const current = variants.find((v) => v.key === mode) ?? variants[0];
  const previewUri = shots[mode];
  const { height: windowH } = useWindowDimensions();

  const doShare = async () => {
    mediumHaptic();
    await shareImage(previewUri ?? null, typeof fileName === 'function' ? fileName(mode) : fileName, current.text);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      {/* Off-screen capture targets, one per variant */}
      <View style={{ position: 'absolute', left: -9999, top: 0, width: SHARE_CARD_WIDTH, backgroundColor: C.bg }}>
        {variants.map((v) => (
          <View key={v.key} ref={(r) => { refs.current[v.key] = r; }} collapsable={false} onLayout={onCardLayout(v.key)}>
            <ReceiptFrame>{v.content}</ReceiptFrame>
          </View>
        ))}
      </View>

      <ModalBackdrop style={s.modalBackdrop} onPress={onClose}>
        <Pressable style={s.modalCard} onPress={() => {}}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={s.modalTitle}>{title}</Text>
            <CloseButton onPress={onClose} />
          </View>

          {rats ? (
            <RatBubbles names={rats.names} scope={mode} onPick={setMode} myName={rats.myName} />
          ) : variants.length > 1 && (
            <View style={s.modeToggle}>
              {variants.map((v) => (
                <Button key={v.key} variant="filter" size="small" active={mode === v.key} label={v.label}
                  onPress={() => { lightHaptic(); setMode(v.key); }} />
              ))}
            </View>
          )}

          {/* The preview is the card itself, live, so its text stays sharp — a scaled-down snapshot of it
              came out blurry. The inner View claims touches so a drag scrolls the preview instead of
              going to the card's Pressable. */}
          <ScrollView style={[{ flexGrow: 0, flexShrink: 1 }, { maxHeight: variants.length > 1 ? windowH * 0.48 : windowH * 0.55 }]} nestedScrollEnabled showsVerticalScrollIndicator={false}>
            <View onStartShouldSetResponder={() => true}>
              <ReceiptFrame fluid>{current.content}</ReceiptFrame>
            </View>
          </ScrollView>

          {extra}

          <View style={s.footer}>
            {actions}
            <Button
              variant="primary"
              size="small"
              label={failed[mode] && !previewUri ? 'Share as text' : 'Share receipt'}
              icon={<SendIcon color={C.text} size={13} />}
              onPress={doShare}
              disabled={!previewUri && !failed[mode]}
            />
          </View>
        </Pressable>
      </ModalBackdrop>
    </Modal>
  );
}

const s = StyleSheet.create({
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 32 },
  modalCard: { flexShrink: 1, backgroundColor: C.bg, borderRadius: 20, width: '100%', padding: 20, gap: 14, maxHeight: '85%' },
  modalTitle: modalTitleStyle,
  modeToggle: { flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'wrap' },
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  shareCard: { backgroundColor: '#fff', padding: 20, gap: 10 },
});
