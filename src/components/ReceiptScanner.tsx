import { ScanIcon } from '@/components/FigmaIcons';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { manipulableImage } from '@/utils/manipulableImage';
import * as ImagePicker from 'expo-image-picker';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionSheetIOS, Alert, AppState, Image, PanResponder, Platform,
  StyleSheet, View,
} from 'react-native';
import { Button, ChevronSize, CloseButton, ConfirmModal, FooterBar, useSwipeBlock } from '@/components/design';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { FoundList, PinnedRat, ScanStatus, ScanSweep, type FoundItem } from '@/components/ScanningOverlay';
import { useSplitStore } from '@/store/useSplitStore';
import { getStorageItem, setStorageItem } from '@/utils/profileStorage';
import { supabase } from '@/lib/supabase';
import { readReceiptRows } from '@/utils/receiptText';
import { prepareScanNotice, scanBack, scanLeft } from '@/utils/scanNotice';
import { cancelScan, collectScan, measureReceiptTilt, newScanId, readReceipt, UNREADABLE_RECEIPT, type ScanResult } from '@/utils/receiptParser';
import { deleteReceiptImage, readReceiptBase64, resolveReceiptUri, saveReceiptImage } from '@/utils/receiptImage';
import { deleteReceiptPhoto, receiptPhotoUri, uploadPendingReceiptPhotos } from '@/lib/receiptPhotos';
import type { Rect } from '@/utils/receiptFlight';
import { errorMessage } from '@/utils/errors';
import { scanReceiptDocument } from '@/utils/documentScan';
import { lightHaptic, mediumHaptic, errorHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

// Set once the user OKs sending receipt photos to Anthropic — App Store guideline 5.1.2(i)
// requires disclosing and getting consent before sharing personal data with a third-party AI.
const AI_SCAN_CONSENT_KEY = 'ai_scan_consent';

// The reader takes a photo up to 2576px on its long edge as it is; anything past that it shrinks
// itself, so sending more only makes the upload slower (a full-res iPhone photo is 5-10MB). It was
// 1568 until the test set showed small print being misread at that size (an add-on's 1.80 read as
// 1.00) and read right at this one.
const MAX_SCAN_EDGE = 2576;
// How crooked a photo is can be judged from a much smaller copy, which uploads in a fraction of the time.
const TILT_EDGE = 1568;
// A photo tilted by more than this is turned level before it's read: tilted, the price column drifts
// against the item names and the reader pairs them a row off. The measured tilt is only good to about
// three degrees — asked six times each about 21 receipts (tools/scan-eval/tilt-study.mjs), it called
// level photos anything up to 3 off, and turning a level photo is its own way of sliding the column —
// while the photos that really need it (5 degrees and up) always measured 4 or more. Beyond MAX the
// measure is not trusted.
const MIN_STRAIGHTEN_DEG = 3.5;
const MAX_STRAIGHTEN_DEG = 30;
// A tilt measured from the print itself (the phone's text reader) is exact, so a far smaller one is worth taking out.
const MIN_MEASURED_TILT_DEG = 1;

const MIN_DIM = 60;
// How far the photo can be pinched in under the crop box.
const MAX_PHOTO_ZOOM = 5;
// The photo as it first shows: whole, not moved.
const UNZOOMED = { z: 1, tx: 0, ty: 0 };

// L-bracket handle dimensions — positioned INSIDE the crop box, never extending outside
const B = 28;   // bracket width/height
const BI = 4;   // inset from crop box corner

// The close X beside the photo: its width and the gap to it, kept out of the photo's room.
const CLEAR_W = ChevronSize.medium;
const CLEAR_GAP = 10;
// The photo and its X take this share of the column's width.
const PHOTO_COLUMN = 0.85;

function computeBounds(cw: number, ch: number, iw: number, ih: number) {
  const ia = iw / ih;
  const ca = cw / ch;
  if (ia > ca) {
    const dh = cw / ia;
    return { displayW: cw, displayH: dh, offsetX: 0, offsetY: (ch - dh) / 2 };
  }
  const dw = ch * ia;
  return { displayW: dw, displayH: ch, offsetX: (cw - dw) / 2, offsetY: 0 };
}

async function uriToBase64Web(uri: string): Promise<string | null> {
  try {
    if (uri.startsWith('data:')) return uri.split(',')[1] ?? null;
    const blob = await (await fetch(uri)).blob();
    return await new Promise((res) => {
      const r = new FileReader();
      r.onloadend = () => res((r.result as string).split(',')[1] ?? null);
      r.onerror = () => res(null);
      r.readAsDataURL(blob);
    });
  } catch { return null; }
}

// Memoized so dragging a crop corner (a re-render per pointer move) doesn't re-render the photo.
// On web the photo is a multi-MB data: URI; re-applying it on every move made the browser re-decode
// it each time — the drag lagged and the photo flashed black.
const ReceiptPhoto = memo(function ReceiptPhoto({ uri, onSize, onFail }: {
  uri: string; onSize: (size: { w: number; h: number }) => void; onFail: () => void;
}) {
  return (
    <Image
      source={{ uri }}
      style={StyleSheet.absoluteFill}
      resizeMode="contain"
      onLoad={e => {
        const src = (e.nativeEvent as Record<string, any>)?.source;
        if (src?.width && src?.height) {
          onSize({ w: src.width as number, h: src.height as number });
        }
      }}
      // Without this a photo the browser won't decode just left the dark frame behind it on
      // screen, looking like the app had hung mid-scan.
      onError={e => {
        console.log('[upload] photo failed to load:', uri.slice(0, 48), (e?.nativeEvent as Record<string, any>)?.error);
        onFail();
      }}
    />
  );
});

/**
 * Scanning a receipt, in place of the Items tab's list: picks a photo (camera or library, asked as
 * soon as it opens), crops it, and reads it — the items land on the bill and `onScanned` is told
 * where the receipt was on screen (in window coordinates) so it can fly up to the bill's header.
 * `onCancel` is called if no photo is picked, or the X or Cancel is tapped.
 */
export function ReceiptScanner({ onScanned, onCancel, onPhoto, reuse = false }: {
  onScanned: (from: Rect | null) => void; onCancel: () => void;
  /** Told whether there's a photo to crop yet. Until there is, this draws nothing: the page it was
   *  opened from stays as it is, under the camera / library choice the system puts up. */
  onPhoto?: (has: boolean) => void;
  /** Opens on the bill's own receipt photo, ready to scan again, instead of asking for a new one. */
  reuse?: boolean;
}) {
  const { imageUri: storeUri, imageUrl: storeUrl, items, setImage, setReceiptData } = useSplitStore();

  // `uri`/`base64` are the photo being cropped for the scan — empty until one is picked.
  const [uri, setUri] = useState<string | null>(null);
  const [base64, setBase64] = useState<string | null>(null);
  const [replaceVisible, setReplaceVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const swipeBlock = useSwipeBlock();
  const [error, setError] = useState<string | null>(null);
  const [consentVisible, setConsentVisible] = useState(false);
  const scanAbortRef = useRef<AbortController | null>(null);
  // iOS drops a request in flight the moment the app is left, so a read running when the app goes
  // away comes back as a lost connection. The read itself carries on at the server, filed under the
  // scan's id; coming back collects its answer rather than reading (and paying) again.
  const leftDuringScan = useRef(false);
  /** The read under way, so a cancel can tell the server it isn't wanted any more. */
  const scanJobRef = useRef<string | null>(null);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') leftDuringScan.current = true;
      // Left with a read under way: its answer will be waiting, and a notification says so.
      const job = scanJobRef.current;
      if (!job) return;
      if (st === 'background') scanLeft(job);
      else if (st === 'active') scanBack(job);
    });
    return () => sub.remove();
  }, []);
  // A scan belongs to the screen that started it: if that screen goes while it's still reading, the
  // answer must not arrive later and overwrite whatever bill is open by then.
  useEffect(() => () => {
    scanAbortRef.current?.abort();
    if (scanJobRef.current) cancelScan(scanJobRef.current);
  }, []);
  const thumbRef = useRef<View>(null);
  // Crop state
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 });
  // The room the crop view's photo can take, before fitting it to its shape.
  const [areaSize, setAreaSize] = useState({ w: 0, h: 0 });
  // Where the photo sits in that room (its group's place plus its own place in the group), so the
  // scanning overlay can cover the whole room and still line its scan line up with the crop box.
  const [groupPos, setGroupPos] = useState({ x: 0, y: 0 });
  const [photoPos, setPhotoPos] = useState({ x: 0, y: 0 });
  const [imgSize, setImgSize] = useState({ w: 1, h: 1 });
  // Where the crop box is, as fractions of the photo as shown: a layout pass that resizes the photo (the image
  // reporting its size, the room changing) carries the box with it, instead of leaving it where it was in points.
  const [cropFrac, setCropFrac] = useState({ x: 0, y: 0, w: 1, h: 1 });
  const [cropReady, setCropReady] = useState(false);
  // The browser couldn't decode the picked photo — say so instead of showing an empty dark frame.
  const [photoFailed, setPhotoFailed] = useState(false);
  // Only true once the user has actually dragged a handle — until then the crop box is just the
  // full-frame default, and scanning should use the original image untouched rather than re-derive
  // a "full" crop through scale math that can shave pixels off the edges from rounding.
  const [userAdjustedCrop, setUserAdjustedCrop] = useState(false);
  // The photo under the crop box can be pinched in and slid about, as well as the box's corners dragged: `z` is
  // its zoom about the frame's centre, `tx`/`ty` how far it's slid. It always covers the frame, so the box never
  // takes in anything past the photo's edge.
  const [photoView, setPhotoView] = useState(UNZOOMED);
  const photoViewRef = useRef(photoView);
  photoViewRef.current = photoView;

  const bounds = (containerSize.w > 0 && containerSize.h > 0 && imgSize.w > 1)
    ? computeBounds(containerSize.w, containerSize.h, imgSize.w, imgSize.h)
    : { displayW: 0, displayH: 0, offsetX: 0, offsetY: 0 };

  // The photo's frame is exactly the photo, fitted to the room beside the X: no dark bars at its sides.
  const photoFit = (areaSize.w > 0 && areaSize.h > 0)
    ? computeBounds(Math.max(1, areaSize.w * PHOTO_COLUMN - CLEAR_W - CLEAR_GAP), areaSize.h, imgSize.w, imgSize.h)
    : null;

  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;
  const cropBox = bounds.displayW > 0
    ? { x: bounds.offsetX + cropFrac.x * bounds.displayW, y: bounds.offsetY + cropFrac.y * bounds.displayH, w: cropFrac.w * bounds.displayW, h: cropFrac.h * bounds.displayH }
    : { x: 0, y: 0, w: 100, h: 100 };
  const cropBoxRef = useRef(cropBox);
  cropBoxRef.current = cropBox;
  const setCropBox = (b: { x: number; y: number; w: number; h: number }) => {
    const { offsetX, offsetY, displayW, displayH } = boundsRef.current;
    if (displayW <= 0 || displayH <= 0) return;
    setCropFrac({ x: (b.x - offsetX) / displayW, y: (b.y - offsetY) / displayH, w: b.w / displayW, h: b.h / displayH });
  };
  // The crop box as it falls on the photo itself (the frame's points at zoom 1) — what's cut out when it's sent.
  const toPhoto = (b: { x: number; y: number; w: number; h: number }) => {
    const { z, tx, ty } = photoView;
    const cx = containerSize.w / 2, cy = containerSize.h / 2;
    return { x: cx + (b.x - tx - cx) / z, y: cy + (b.y - ty - cy) / z, w: b.w / z, h: b.h / z };
  };
  const photoBox = toPhoto(cropBox);
  const containerRef = useRef<View>(null);
  // Where the frame is on screen, for keeping the spot between two fingers still while they pinch.
  const framePos = useRef({ x: 0, y: 0 });
  const imgSizeRef = useRef(imgSize);
  imgSizeRef.current = imgSize;

  // Get natural image size — web only, since <Image onLoad> below doesn't report `source` there.
  // On native this used to also run and could occasionally resolve with different dimensions than
  // onLoad (a second, separate native size-reporting path), racing to set imgSize with whichever
  // finished last; since the crop math depends on imgSize exactly matching what's on screen, that
  // inconsistency alone could produce a wrong crop even independent of the orientation fix above.
  //
  // This is only a backstop now: pickImage takes the size straight off the picked asset, so a
  // failure here no longer leaves the crop box stuck at the square 1:1 default. It used to swallow
  // its error, which turned "the photo didn't load" into a silent black frame.
  useEffect(() => {
    if (!uri) { setImgSize({ w: 1, h: 1 }); setCropReady(false); setPhotoFailed(false); return; }
    if (Platform.OS !== 'web') return;
    Image.getSize(
      uri,
      (w, h) => { if (w > 0 && h > 0) setImgSize(p => p.w > 1 ? p : { w, h }); },
      (e) => { console.log('[upload] Image.getSize failed:', uri.slice(0, 48), e); },
    );
  }, [uri]);

  // Init crop box to cover the full displayed image (no inset) — only before the user has taken
  // control of it. Once they've adjusted it manually, this must never overwrite their box again,
  // even if a later layout pass (e.g. during scanning) recomputes containerSize/imgSize.
  useEffect(() => {
    if (userAdjustedCrop) return;
    const { displayW, displayH } = computeBounds(
      containerSize.w, containerSize.h, imgSize.w, imgSize.h,
    );
    if (displayW > 0 && displayH > 0) {
      setCropFrac({ x: 0, y: 0, w: 1, h: 1 });
      setCropReady(true);
    }
  }, [containerSize.w, containerSize.h, imgSize.w, imgSize.h, userAdjustedCrop]);

  // PanResponders created once; live values always from refs
  const pans = useMemo(() => {
    const make = (corner: 'TL' | 'TR' | 'BL' | 'BR') => {
      let start = { x: 0, y: 0, w: 0, h: 0 };
      return PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        // Once a handle has the touch, nothing (the page's scroll, the tab swipe) gets to take it away mid-drag.
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => { start = { ...cropBoxRef.current }; },
        onPanResponderMove: (_, { dx, dy }) => {
          // Only a real drag counts as adjusting; a tap on a handle leaves the full-photo default alone.
          if (Math.abs(dx) + Math.abs(dy) > 2) setUserAdjustedCrop(true);
          const { offsetX: ox, offsetY: oy, displayW: dw, displayH: dh } = boundsRef.current;
          const { x, y, w, h } = start;
          switch (corner) {
            case 'TL': {
              const nx = Math.max(ox, Math.min(x + dx, x + w - MIN_DIM));
              const ny = Math.max(oy, Math.min(y + dy, y + h - MIN_DIM));
              setCropBox({ x: nx, y: ny, w: w + (x - nx), h: h + (y - ny) });
              break;
            }
            case 'TR': {
              const ny = Math.max(oy, Math.min(y + dy, y + h - MIN_DIM));
              setCropBox({ x, y: ny, w: Math.max(MIN_DIM, Math.min(w + dx, ox + dw - x)), h: h + (y - ny) });
              break;
            }
            case 'BL': {
              const nx = Math.max(ox, Math.min(x + dx, x + w - MIN_DIM));
              setCropBox({ x: nx, y, w: w + (x - nx), h: Math.max(MIN_DIM, Math.min(h + dy, oy + dh - y)) });
              break;
            }
            case 'BR': {
              setCropBox({ x, y, w: Math.max(MIN_DIM, Math.min(w + dx, ox + dw - x)), h: Math.max(MIN_DIM, Math.min(h + dy, oy + dh - y)) });
              break;
            }
          }
        },
      });
    };
    return { TL: make('TL'), TR: make('TR'), BL: make('BL'), BR: make('BR') };
  }, []);

  // Slide (one finger) and pinch (two) on the photo itself: the photo moves and zooms under the box, which stays
  // where it is. A responder like the corners', underneath them, so a touch on a corner is always the corner's.
  const photoPan = useMemo(() => {
    type Touch = { pageX: number; pageY: number };
    // Where the photo and the fingers were when this slide or pinch began.
    const from = { view: UNZOOMED, touches: [] as Touch[] };
    const settle = (v: typeof UNZOOMED) => {
      const { displayW: w, displayH: h } = boundsRef.current;
      const z = Math.min(MAX_PHOTO_ZOOM, Math.max(1, v.z));
      // Never slid so far that an edge of the frame shows past the photo.
      const mx = ((z - 1) * w) / 2, my = ((z - 1) * h) / 2;
      return { z, tx: Math.max(-mx, Math.min(mx, v.tx)), ty: Math.max(-my, Math.min(my, v.ty)) };
    };
    const begin = (touches: Touch[]) => {
      from.view = photoViewRef.current;
      from.touches = touches.slice(0, 2).map((t) => ({ pageX: t.pageX, pageY: t.pageY }));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        containerRef.current?.measureInWindow((x, y) => { framePos.current = { x, y }; });
        begin(e.nativeEvent.touches as unknown as Touch[]);
      },
      onPanResponderMove: (e) => {
        const touches = e.nativeEvent.touches as unknown as Touch[];
        // A finger put down or lifted part way: carry on from where the photo is now. Past two, the first two count.
        if (Math.min(touches.length, 2) !== from.touches.length) { begin(touches); return; }
        const { w, h } = { w: boundsRef.current.displayW, h: boundsRef.current.displayH };
        if (w <= 0 || h <= 0) return;
        let next = from.view;
        if (from.touches.length === 2) {
          const [a0, b0] = from.touches;
          const [a, b] = touches;
          const d0 = Math.hypot(b0.pageX - a0.pageX, b0.pageY - a0.pageY) || 1;
          const d = Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
          const z = Math.min(MAX_PHOTO_ZOOM, Math.max(1, from.view.z * (d / d0)));
          // The spot of the photo between the fingers when they went down stays between them.
          const c = { x: framePos.current.x + w / 2, y: framePos.current.y + h / 2 };
          const m0 = { x: (a0.pageX + b0.pageX) / 2 - c.x, y: (a0.pageY + b0.pageY) / 2 - c.y };
          const m = { x: (a.pageX + b.pageX) / 2 - c.x, y: (a.pageY + b.pageY) / 2 - c.y };
          const p = { x: (m0.x - from.view.tx) / from.view.z, y: (m0.y - from.view.ty) / from.view.z };
          next = { z, tx: m.x - p.x * z, ty: m.y - p.y * z };
        } else if (from.touches.length === 1) {
          next = { z: from.view.z, tx: from.view.tx + touches[0].pageX - from.touches[0].pageX, ty: from.view.ty + touches[0].pageY - from.touches[0].pageY };
        }
        const v = settle(next);
        if (v.z > 1.001 || Math.abs(v.tx) + Math.abs(v.ty) > 0.5) setUserAdjustedCrop(true);
        setPhotoView(v);
      },
    });
  }, []);

  // L-bracket handles positioned INSIDE the crop box — no overflow:hidden clipping
  const brackets = [
    { key: 'TL', pan: pans.TL, top: cropBox.y + BI,              left: cropBox.x + BI,              bTop: 4, bLeft: 4, bRight: 0, bBottom: 0 },
    { key: 'TR', pan: pans.TR, top: cropBox.y + BI,              left: cropBox.x + cropBox.w - BI - B, bTop: 4, bRight: 4, bLeft: 0, bBottom: 0 },
    { key: 'BL', pan: pans.BL, top: cropBox.y + cropBox.h - BI - B, left: cropBox.x + BI,              bBottom: 4, bLeft: 4, bTop: 0, bRight: 0 },
    { key: 'BR', pan: pans.BR, top: cropBox.y + cropBox.h - BI - B, left: cropBox.x + cropBox.w - BI - B, bBottom: 4, bRight: 4, bTop: 0, bLeft: 0 },
  ];

  // Backing out of the photo goes back to the page it was opened from.
  const clearImage = () => { lightHaptic(); onCancel(); };

  const pickImage = async (fromCamera: boolean) => {
    lightHaptic();
    setError(null);

    if (fromCamera) {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        const msg = 'Camera access is required to take a photo. Please allow it in Settings.';
        if (Platform.OS === 'web') { setError(msg); return; }
        Alert.alert('Camera access', msg);
        if (!uriRef.current) onCancel();
        return;
      }
    }

    // The camera is the phone's document scanner where there is one: it hands back the receipt cut out
    // and flattened, so the prices stay level with their names. The plain camera is the fallback.
    flattenedRef.current = false;
    if (fromCamera) {
      const doc = await scanReceiptDocument();
      if (doc === 'cancelled') { if (!uriRef.current) onCancel(); return; }
      if (doc) {
        flattenedRef.current = true;
        setUri(doc.uri);
        setImgSize({ w: doc.width, h: doc.height });
        setPhotoFailed(false);
        setCropReady(false);
        setUserAdjustedCrop(false);
        setPhotoView(UNZOOMED);
        setBase64(doc.base64);
        return;
      }
    }

    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85, base64: true })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, base64: true });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setUri(asset.uri);
      // The picker already knows the photo's real dimensions — take them from it rather than
      // waiting on Image.getSize. When that call fails (or is slow), imgSize stayed at the 1:1
      // fallback, which drew a square crop box over a photo that never appeared.
      setImgSize(asset.width > 0 && asset.height > 0 ? { w: asset.width, h: asset.height } : { w: 1, h: 1 });
      setPhotoFailed(false);
      setCropReady(false);
      setUserAdjustedCrop(false);
      setPhotoView(UNZOOMED);
      let b64 = asset.base64 ?? null;
      if (!b64 && Platform.OS === 'web') b64 = await uriToBase64Web(asset.uri);
      setBase64(b64);
    } else if (!uriRef.current) {
      // Nothing picked and nothing on screen: back to the page.
      onCancel();
    }
  };

  // Set when the photo came out of the document scanner: already flat, so there is no tilt to measure.
  const flattenedRef = useRef(false);
  const uriRef = useRef<string | null>(null);
  uriRef.current = uri;
  const handleImport = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Cancel', 'Take Photo', 'Choose from Library'], cancelButtonIndex: 0 },
        (idx) => {
          if (idx === 1) pickImage(true);
          else if (idx === 2) pickImage(false);
          else if (!uriRef.current) onCancel();
        },
      );
    } else if (Platform.OS === 'android') {
      Alert.alert('Import Receipt', undefined, [
        { text: 'Take Photo', onPress: () => pickImage(true) },
        { text: 'Choose from Library', onPress: () => pickImage(false) },
        { text: 'Cancel', style: 'cancel', onPress: () => { if (!uriRef.current) onCancel(); } },
      ]);
    } else {
      pickImage(false);
    }
  };

  // The bill's own photo, put back in the crop view. False when it has none, so the caller asks for one.
  const useCurrentPhoto = () => {
    const current = receiptPhotoUri(resolveReceiptUri(storeUri), storeUrl);
    if (!current) return false;
    setUri(current);
    setImgSize({ w: 1, h: 1 });
    setPhotoFailed(false);
    setCropReady(false);
    setUserAdjustedCrop(false);
    setPhotoView(UNZOOMED);
    Image.getSize(current, (w, h) => { if (w > 0 && h > 0) setImgSize({ w, h }); }, () => {});
    readReceiptBase64(current).then((b64) => {
      if (b64) setBase64(b64);
      else { setUri(null); setError(null); handleImport(); }
    });
    return true;
  };

  const handleScan = async () => {
    if (!uri || !base64) { setError('Please select an image first.'); return; }
    if (items.length > 0) { setReplaceVisible(true); return; }
    startScan();
  };

  const startScan = async () => {
    setReplaceVisible(false);
    if ((await getStorageItem(AI_SCAN_CONSENT_KEY)) !== '1') { setConsentVisible(true); return; }
    runScan();
  };

  // Where the receipt is on screen now, to fly it up from: the small copy shown while it's read, in window coordinates.
  const measureFrom = () => new Promise<Rect | null>((resolve) => {
    if (!thumbRef.current) { resolve(null); return; }
    thumbRef.current.measureInWindow((x, y, w, h) => {
      if (!(w > 0 && h > 0)) console.warn('[ReceiptScanner] couldn\'t measure where the receipt is; it will fly in from the middle');
      resolve(w > 0 && h > 0 ? { x, y, w, h } : null);
    });
  });

  const handleConsent = async () => {
    setConsentVisible(false);
    await setStorageItem(AI_SCAN_CONSENT_KEY, '1');
    runScan();
  };

  // The items the scan has found so far, shown over the photo as they come in.
  const [found, setFound] = useState<FoundItem[]>([]);

  // Development only: plays a scan of a sample receipt, its items turning up one by one, then hands
  // the photo over exactly as a real scan does — without asking for a photo, sending anything
  // anywhere or touching the bill's items.
  const handleCancelScan = () => {
    lightHaptic();
    scanAbortRef.current?.abort();
    if (scanJobRef.current) { cancelScan(scanJobRef.current); scanJobRef.current = null; }
    setLoading(false);
    setFound([]);
  };

  const runScan = async () => {
    if (!uri || !base64) return;
    const controller = new AbortController();
    scanAbortRef.current = controller;
    setError(null);
    mediumHaptic();
    setLoading(true);
    prepareScanNotice();

    try {
      // The manipulator's own view of the file, not <Image onLoad>'s — see the crop comment below.
      const photo = await manipulableImage(uri);
      const iw = photo.width;
      const ih = photo.height;
      let context = ImageManipulator.manipulate(photo.source);
      let outW = iw;
      let outH = ih;

      if (cropReady && userAdjustedCrop) {
        const { offsetX: ox, offsetY: oy, displayW: dw, displayH: dh } = boundsRef.current;
        if (dw > 0 && dh > 0) {
          // <Image onLoad> can report a downscaled size RN decoded for on-screen display (e.g.
          // 1920x2560) rather than the photo's true full resolution (e.g. 3024x4032) — but that's
          // exactly the space the crop box was drawn in, so it's fine for POSITIONING the box.
          // The actual crop must be computed against the manipulator's own view of the file, or
          // the resulting rectangle comes out scaled down and anchored toward the top-left corner
          // of the real image, silently losing whatever's further right/down.
          const scaleX = iw / dw;
          const scaleY = ih / dh;
          // The box as it falls on the photo, through however far it's been pinched in and slid.
          const originX = Math.max(0, Math.round((photoBox.x - ox) * scaleX));
          const originY = Math.max(0, Math.round((photoBox.y - oy) * scaleY));
          const cropW = Math.max(1, Math.min(iw - originX, Math.round(photoBox.w * scaleX)));
          const cropH = Math.max(1, Math.min(ih - originY, Math.round(photoBox.h * scaleY)));

          context = context.crop({ originX, originY, width: cropW, height: cropH });
          outW = cropW;
          outH = cropH;
        }
      }

      if (Math.max(outW, outH) > MAX_SCAN_EDGE) {
        context = context.resize(outW >= outH ? { width: MAX_SCAN_EDGE } : { height: MAX_SCAN_EDGE });
      }
      const ref = await context.renderAsync();
      const result = await ref.saveAsync({ compress: 0.85, format: SaveFormat.JPEG, base64: true });
      // What's kept and shown as the bill's receipt photo: the photo as taken, not the turned copy.
      const scanB64 = result.base64 ?? base64;

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { errorHaptic(); setLoading(false); return; }
      setFound([]);

      const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
      // One read of one copy of the photo, seen through to its answer however the connection fares.
      // Leaving the app cuts the connection but not the read: on coming back its answer is collected
      // from the server, and only if there's none to collect is the photo read again.
      const startRead = (b64: string, rows?: string) => {
        const own = new AbortController();
        controller.signal.addEventListener('abort', () => own.abort());
        let job = newScanId();
        scanJobRef.current = job;
        const promise = (async (): Promise<ScanResult> => {
          let token = session.access_token;
          for (let attempt = 0; ; attempt++) {
            leftDuringScan.current = false;
            try {
              return await readReceipt(b64, { supabaseUrl: url, accessToken: token, job, rows, signal: own.signal, onItems: (soFar) => setFound(soFar) });
            } catch (e) {
              // Only a read cut off by leaving the app is picked up again; anything else is a real failure.
              if (own.signal.aborted || !leftDuringScan.current || attempt >= 2) throw e;
              await new Promise<void>((resolve) => {
                if (AppState.currentState === 'active') { resolve(); return; }
                const sub = AppState.addEventListener('change', (st) => { if (st === 'active') { sub.remove(); resolve(); } });
                own.signal.addEventListener('abort', () => { sub.remove(); resolve(); });
              });
              if (own.signal.aborted) throw e;
              const waiting = await collectScan(job, own.signal);
              if (waiting) return waiting;
              // Nothing to collect (the photo never got there): read it again, under a new id and a fresh session.
              setFound([]);
              job = newScanId();
              scanJobRef.current = job;
              const { data: { session: fresh } } = await supabase.auth.getSession();
              if (fresh) token = fresh.access_token;
            }
          }
        })();
        promise.catch(() => {}); // judged where it's awaited
        return { promise, drop: () => { own.abort(); cancelScan(job); } };
      };

      // The read starts at once, on the photo as it is, while a small copy is checked for tilt. Most
      // photos are level, and their read is then already well under way; a crooked one has its read
      // dropped and is read again turned level — tilted, the amounts drift a row against the names.
      //
      // Where the phone can read the print itself (a build with the text reader), none of that guessing is
      // needed: the tilt is measured from the print in a fraction of a second, the photo is turned by exactly
      // that before anything is sent, and the rows it found go with it.
      const page = await readReceiptRows(result.uri);
      if (controller.signal.aborted) return;
      let reading: ReturnType<typeof startRead>;
      let tilt = 0;
      if (page) {
        let sendB64 = scanB64;
        // The print's slope is the opposite of the turn that levels it. The reader knows which way the print
        // runs, so a photo taken on its side (or upside down) is turned upright the same way.
        if (Math.abs(page.tilt) >= MIN_MEASURED_TILT_DEG) {
          try {
            const rad = Math.abs(page.tilt) * Math.PI / 180;
            const turnedW = result.width * Math.cos(rad) + result.height * Math.sin(rad);
            const turnedH = result.width * Math.sin(rad) + result.height * Math.cos(rad);
            const turned = await ImageManipulator.manipulate(result.uri)
              .rotate(-page.tilt)
              .resize(turnedW >= turnedH ? { width: MAX_SCAN_EDGE } : { height: MAX_SCAN_EDGE })
              .renderAsync();
            sendB64 = (await turned.saveAsync({ compress: 0.85, format: SaveFormat.JPEG, base64: true })).base64 ?? scanB64;
          } catch { /* sent as it was */ }
        }
        if (controller.signal.aborted) return;
        reading = startRead(sendB64, page.text);
      } else {
        reading = startRead(scanB64);
      }
      if (!page && !flattenedRef.current) {
        let tiltB64 = scanB64;
        try {
          if (Math.max(result.width, result.height) > TILT_EDGE) {
            const small = await ImageManipulator.manipulate(result.uri)
              .resize(result.width >= result.height ? { width: TILT_EDGE } : { height: TILT_EDGE })
              .renderAsync();
            tiltB64 = (await small.saveAsync({ compress: 0.8, format: SaveFormat.JPEG, base64: true })).base64 ?? scanB64;
          }
        } catch { /* judge the tilt on the full copy */ }
        tilt = await measureReceiptTilt(tiltB64, url, session.access_token, controller.signal);
      }
      if (controller.signal.aborted) return;
      if (Math.abs(tilt) >= MIN_STRAIGHTEN_DEG && Math.abs(tilt) <= MAX_STRAIGHTEN_DEG) {
        try {
          const rad = Math.abs(tilt) * Math.PI / 180;
          const turnedW = result.width * Math.cos(rad) + result.height * Math.sin(rad);
          const turnedH = result.width * Math.sin(rad) + result.height * Math.cos(rad);
          // The turned canvas is bigger than the photo; bring its long edge back to what's sent.
          const turned = await ImageManipulator.manipulate(result.uri)
            .rotate(tilt)
            .resize(turnedW >= turnedH ? { width: MAX_SCAN_EDGE } : { height: MAX_SCAN_EDGE })
            .renderAsync();
          const turnedResult = await turned.saveAsync({ compress: 0.85, format: SaveFormat.JPEG, base64: true });
          if (turnedResult.base64 && !controller.signal.aborted) {
            reading.drop();
            setFound([]);
            reading = startRead(turnedResult.base64);
          }
        } catch { /* the read of the photo as it was carries on */ }
      }

      const { receipt: data, ok, why } = await reading.promise;
      scanJobRef.current = null;
      if (controller.signal.aborted) return;
      if (!data.items?.length) {
        errorHaptic();
        setError(UNREADABLE_RECEIPT);
        setLoading(false);
        return;
      }
      const from = await measureFrom();
      deleteReceiptImage(storeUri);
      deleteReceiptPhoto(storeUrl);
      setImage(saveReceiptImage(scanB64), null);
      setUri(null); setBase64(null);
      // A read that couldn't be made to add up is still handed over — with a line on the bill saying to check it.
      setReceiptData(data, ok ? '' : why ?? 'unsettled');
      onScanned(from);
      // Get the new photo up to Storage so everyone on the bill can see it. Fire-and-forget: if
      // it fails (no signal at the table), the pass on next foreground picks it up.
      uploadPendingReceiptPhotos();
    } catch (e: unknown) {
      if (controller.signal.aborted) return; // cancelled — back to the photo, no error
      errorHaptic();
      setError(errorMessage(e, 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { onPhoto?.(!!uri); }, [uri]); // eslint-disable-line react-hooks/exhaustive-deps

  // The receipt, shrunk to a small copy while it's read: just the part that's being sent.
  const THUMB_W = 110, THUMB_H = 150;
  const region = (cropReady && userAdjustedCrop && containerSize.w > 0)
    ? { full: { w: containerSize.w, h: containerSize.h }, x: photoBox.x, y: photoBox.y, w: photoBox.w, h: photoBox.h }
    : { full: { w: imgSize.w, h: imgSize.h }, x: 0, y: 0, w: imgSize.w, h: imgSize.h };
  const thumbScale = Math.min(THUMB_W / region.w, THUMB_H / region.h);
  const thumb = { w: Math.round(region.w * thumbScale), h: Math.round(region.h * thumbScale) };

  // Asks for the photo as soon as the scanner opens: the page only opens it to scan.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    if (reuse && useCurrentPhoto()) return;
    else handleImport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // No photo yet: nothing of its own on screen.
  if (!uri) return null;

  return (
    <View style={styles.screen}>
      <View style={styles.container}>
        {loading ? (
          // While it's read: the receipt small at the top, what's found so far under it, and the rat
          // pinned to the bottom right. Nothing dark over any of it.
          <View style={styles.progress}>
            <View style={styles.progressTop}>
              <View ref={thumbRef} collapsable={false} style={[styles.thumb, { width: thumb.w, height: thumb.h }]}>
                <View style={{
                  position: 'absolute', width: region.full.w * thumbScale, height: region.full.h * thumbScale,
                  left: -region.x * thumbScale, top: -region.y * thumbScale,
                }}>
                  <ReceiptPhoto key={uri} uri={uri} onSize={setImgSize} onFail={() => setPhotoFailed(true)} />
                </View>
                <ScanSweep height={thumb.h} />
              </View>
              <ScanStatus align="left" />
            </View>
            <FoundList found={found} bottomRoom={130} />
            <PinnedRat />
          </View>
        ) : (
          <View style={styles.imageArea} onLayout={e => setAreaSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            <View style={styles.imageGroup} onLayout={e => setGroupPos({ x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y })}>
              <View
                ref={containerRef}
                collapsable={false}
                // A drag on the photo crops it (a corner, or the photo slid and pinched): never a swipe closing the tab's card.
                onTouchStart={swipeBlock.blockNow}
                // Whole points: a photo drawn into a frame that ends part way through a pixel is resampled, which
                // on a phone reads as soft.
                style={[styles.imageWrapper, photoFit && { width: Math.round(photoFit.displayW), height: Math.round(photoFit.displayH) }]}
                onLayout={e => {
                  const { x, y, width, height } = e.nativeEvent.layout;
                  setContainerSize({ w: width, h: height });
                  setPhotoPos({ x, y });
                }}
              >
                {photoFit && (
                  <View style={[StyleSheet.absoluteFill, { transform: [{ translateX: photoView.tx }, { translateY: photoView.ty }, { scale: photoView.z }] }]}>
                    <ReceiptPhoto key={`${Math.round(photoFit.displayW)}x${Math.round(photoFit.displayH)}`}
                      uri={uri} onSize={setImgSize} onFail={() => setPhotoFailed(true)} />
                  </View>
                )}
                {photoFailed && (
                  <View pointerEvents="none" style={styles.cropTipWrap}>
                    <Text style={styles.tipPill}>Couldn&apos;t open that photo. Try another one.</Text>
                  </View>
                )}
                {!photoFailed && cropReady && (
                  <>
                    <View pointerEvents="none" style={[styles.shade, { top: 0, left: 0, right: 0, height: cropBox.y }]} />
                    <View pointerEvents="none" style={[styles.shade, { top: cropBox.y + cropBox.h, left: 0, right: 0, bottom: 0 }]} />
                    <View pointerEvents="none" style={[styles.shade, { top: cropBox.y, left: 0, width: cropBox.x, height: cropBox.h }]} />
                    <View pointerEvents="none" style={[styles.shade, { top: cropBox.y, left: cropBox.x + cropBox.w, right: 0, height: cropBox.h }]} />
                    <View pointerEvents="none" style={[styles.cropBorder, { top: cropBox.y, left: cropBox.x, width: cropBox.w, height: cropBox.h }]} />
                    {/* The photo itself takes a slide or a pinch; the corners sit on top of it. */}
                    <View {...photoPan.panHandlers} style={StyleSheet.absoluteFill} />
                    {brackets.map(({ key, pan, top, left, bTop, bRight, bBottom, bLeft }) => (
                      <View key={key} {...pan.panHandlers} hitSlop={{ top: 14, left: 14, right: 14, bottom: 14 }} style={[styles.bracket, { top, left, borderTopWidth: bTop, borderRightWidth: bRight, borderBottomWidth: bBottom, borderLeftWidth: bLeft }]} />
                    ))}
                  </>
                )}
              </View>
              <View style={styles.imageClearBtn}>
                <CloseButton size="medium" accessibilityLabel="Remove photo" onPress={clearImage} />
              </View>
            </View>
          </View>
        )}

        {error ? (
          <Text variant="bodySmall" style={styles.errorText}>{error}</Text>
        ) : !photoFailed && !loading ? (
          // Under the photo, not on it: cropping is optional, and the whole receipt stays in view. It stays
          // once you start cropping, so the photo above never changes size mid-drag.
          <Text style={styles.cropHint}>Drag the corners or pinch to crop, or scan it as it is</Text>
        ) : null}
      </View>

        <FooterBar row>
          {loading ? (
            <Button variant="secondary" size="big" label="Cancel" onPress={handleCancelScan} style={{ flex: 1 }} />
          ) : (
            <>
              <Button variant="secondary" size="big" label="Cancel" onPress={() => { lightHaptic(); onCancel(); }} style={{ flex: 1 }} />
              <Button
                variant="black"
                size="big"
                label="Scan receipt"
                icon={<ScanIcon color={C.text} size={ChevronSize.medium} />}
                onPress={uri ? handleScan : undefined}
                disabled={!uri}
                style={{ flex: 1 }}
              />
            </>
          )}
        </FooterBar>

      <ConfirmModal
        visible={replaceVisible}
        onClose={() => setReplaceVisible(false)}
        onConfirm={startScan}
        title="Replace your items?"
        body="The new scan replaces this tab's items and who they're assigned to."
        cancelLabel="Keep items"
        confirmLabel="Rescan"
      />
      <ConfirmModal
        visible={consentVisible}
        onClose={() => setConsentVisible(false)}
        onConfirm={handleConsent}
        title="Scan with AI?"
        body="Your receipt photo is sent to Claude, Anthropic's AI, to read the items."
        cancelLabel="Not now"
        confirmLabel="Scan"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: Spacing.screen, paddingTop: 16, gap: 12 },

  imageArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1 },
  progressTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg, marginBottom: Spacing.md },
  thumb: { borderRadius: 6, overflow: 'hidden', backgroundColor: C.card },
  // The photo and its X, together in the middle of the room; the photo's frame is sized to the photo.
  imageGroup: { flexDirection: 'row', gap: CLEAR_GAP },
  imageWrapper: { borderRadius: 10, overflow: 'hidden', backgroundColor: C.card },
  imageClearBtn: { alignSelf: 'flex-start' },
  hidden: { opacity: 0 },

  shade: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.6)' },
  cropBorder: { position: 'absolute', borderWidth: 2, borderColor: 'rgba(255,255,255,0.95)' },

  // L-bracket: only 2 borders set per corner, entirely inside the crop box
  bracket: {
    position: 'absolute',
    width: B,
    height: B,
    borderColor: '#FFFFFF',
    borderRadius: 2,
  },

  emptyZone: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  receiptShapeWrap: { alignItems: 'center', justifyContent: 'center' },
  receiptContent: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center', gap: 14,
  },
  placeholderText: {
    ...Type.pillLabel,
    color: C.text, textAlign: 'center',
    lineHeight: 14,
  },

  errorText: { color: C.errorText, textAlign: 'center', paddingHorizontal: 8 },
  // The crop hint as the photo crop's own (PhotoCropModal's `hint`), centred under the photo.
  cropHint: { ...Type.cardDesc, color: C.textDim, textAlign: 'center' },
  // A note laid over the photo (it couldn't be opened). Centered; pointerEvents none so it can't block a drag.
  cropTipWrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'center', alignItems: 'center', padding: 24 },
  // Yellow photo-tip pill, shared by the import-screen tip and the can't-open note on the photo.
  tipPill: {
    ...Type.labelMedium,
    color: C.text,
    backgroundColor: C.yellow,
    textAlign: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },

});
