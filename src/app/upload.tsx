import { PressBtn } from '@/components/PressBtn';
import { CameraIcon, PencilIcon, ReceiptShapeIcon, ScanIcon, TrashIcon } from '@/components/FigmaIcons';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useRouter } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionSheetIOS, Alert, Image, PanResponder, Platform,
  ScrollView, StyleSheet, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, CircleIconButton, ConfirmModal } from '@/components/design';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { BillHeader, BillSwipe, FlowSteps } from '@/components/FlowSteps';
import { ScanningOverlay, ScanPreviewDot, ScanStatus, type FoundItem } from '@/components/ScanningOverlay';
import { useSplitStore } from '@/store/useSplitStore';
import { getStorageItem, setStorageItem } from './settings';
import { supabase } from '@/lib/supabase';
import { parseReceiptViaProxy, UNREADABLE_RECEIPT } from '@/utils/receiptParser';
import { deleteReceiptImage, readReceiptBase64, resolveReceiptUri, saveReceiptImage } from '@/utils/receiptImage';
import { deleteReceiptPhoto, receiptPhotoUri, uploadPendingReceiptPhotos } from '@/lib/receiptPhotos';
import { errorMessage } from '@/utils/errors';
import { lightHaptic, mediumHaptic, errorHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

// Set once the user OKs sending receipt photos to Anthropic — App Store guideline 5.1.2(i)
// requires disclosing and getting consent before sharing personal data with a third-party AI.
const AI_SCAN_CONSENT_KEY = 'ai_scan_consent';

// Claude downscales any image past ~1568px on its long edge before reading it, so sending more
// than that only makes the upload slower (a full-res iPhone photo is 5-10MB) with no accuracy gain.
const MAX_SCAN_EDGE = 1568;

const MIN_DIM = 60;
// L-bracket handle dimensions — positioned INSIDE the crop box, never extending outside
const B = 28;   // bracket width/height
const BI = 4;   // inset from crop box corner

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

export default function UploadScreen() {
  const router = useRouter();
  const { imageUri: storeUri, imageUrl: storeUrl, items, setImage, setReceiptData } = useSplitStore();

  // A scanned receipt stays on the bill (storeUri) for reference; `uri`/`base64` are only the
  // photo being cropped for a new scan — empty until the user imports one or taps Rescan.
  const [uri, setUri] = useState<string | null>(null);
  const [base64, setBase64] = useState<string | null>(null);
  const [rescanning, setRescanning] = useState(false);
  const [replaceVisible, setReplaceVisible] = useState(false);
  const [removeVisible, setRemoveVisible] = useState(false);
  const [savedMissing, setSavedMissing] = useState(false);
  // This device's copy if it has one, otherwise the uploaded copy — so a bill someone else
  // scanned, or one whose local file is gone, still shows its receipt.
  const savedUri = receiptPhotoUri(resolveReceiptUri(storeUri), storeUrl);
  const showSaved = !!savedUri && !rescanning;
  // The saved receipt's own shape, so it can be shown at the full width of the column and scrolled
  // down instead of being squeezed whole into whatever height is left (which made a long receipt
  // far too small to read). Kept with the photo it was measured from, so a different photo falls
  // back to a phone photo's usual 3:4 rather than briefly taking the old one's shape.
  const [savedShape, setSavedShape] = useState<{ uri: string; ratio: number } | null>(null);
  const savedRatio = savedShape && savedShape.uri === savedUri ? savedShape.ratio : 3 / 4;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consentVisible, setConsentVisible] = useState(false);
  const scanAbortRef = useRef<AbortController | null>(null);
  // Crop state
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 });
  const [imgSize, setImgSize] = useState({ w: 1, h: 1 });
  const [cropBox, setCropBox] = useState({ x: 0, y: 0, w: 100, h: 100 });
  const [cropReady, setCropReady] = useState(false);
  // The browser couldn't decode the picked photo — say so instead of showing an empty dark frame.
  const [photoFailed, setPhotoFailed] = useState(false);
  // Only true once the user has actually dragged a handle — until then the crop box is just the
  // full-frame default, and scanning should use the original image untouched rather than re-derive
  // a "full" crop through scale math that can shave pixels off the edges from rounding.
  const [userAdjustedCrop, setUserAdjustedCrop] = useState(false);

  const bounds = (containerSize.w > 0 && containerSize.h > 0 && imgSize.w > 1)
    ? computeBounds(containerSize.w, containerSize.h, imgSize.w, imgSize.h)
    : { displayW: 0, displayH: 0, offsetX: 0, offsetY: 0 };

  const cropBoxRef = useRef(cropBox);
  cropBoxRef.current = cropBox;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;
  const imgSizeRef = useRef(imgSize);
  imgSizeRef.current = imgSize;

  useEffect(() => {
    if (!savedUri) return;
    let live = true;
    Image.getSize(
      savedUri,
      (w, h) => { if (live && w > 0 && h > 0) setSavedShape({ uri: savedUri, ratio: w / h }); },
      () => {},
    );
    return () => { live = false; };
  }, [savedUri]);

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
    const { displayW, displayH, offsetX, offsetY } = computeBounds(
      containerSize.w, containerSize.h, imgSize.w, imgSize.h,
    );
    if (displayW > 0 && displayH > 0) {
      setCropBox({ x: offsetX, y: offsetY, w: displayW, h: displayH });
      setCropReady(true);
    }
  }, [containerSize.w, containerSize.h, imgSize.w, imgSize.h, userAdjustedCrop]);

  // PanResponders created once; live values always from refs
  const pans = useMemo(() => {
    const make = (corner: 'TL' | 'TR' | 'BL' | 'BR') => {
      let start = { x: 0, y: 0, w: 0, h: 0 };
      return PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => { start = { ...cropBoxRef.current }; setUserAdjustedCrop(true); },
        onPanResponderMove: (_, { dx, dy }) => {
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

  // L-bracket handles positioned INSIDE the crop box — no overflow:hidden clipping
  const brackets = [
    { key: 'TL', pan: pans.TL, top: cropBox.y + BI,              left: cropBox.x + BI,              bTop: 4, bLeft: 4, bRight: 0, bBottom: 0 },
    { key: 'TR', pan: pans.TR, top: cropBox.y + BI,              left: cropBox.x + cropBox.w - BI - B, bTop: 4, bRight: 4, bLeft: 0, bBottom: 0 },
    { key: 'BL', pan: pans.BL, top: cropBox.y + cropBox.h - BI - B, left: cropBox.x + BI,              bBottom: 4, bLeft: 4, bTop: 0, bRight: 0 },
    { key: 'BR', pan: pans.BR, top: cropBox.y + cropBox.h - BI - B, left: cropBox.x + cropBox.w - BI - B, bBottom: 4, bRight: 4, bTop: 0, bLeft: 0 },
  ];

  const handleManualEntry = () => { lightHaptic(); router.replace('/review'); };

  const clearImage = () => {
    lightHaptic();
    setUri(null); setBase64(null); setError(null);
    setImgSize({ w: 1, h: 1 }); setCropReady(false); setUserAdjustedCrop(false); setPhotoFailed(false);
  };

  const pickImage = async (fromCamera: boolean) => {
    lightHaptic();
    setError(null);

    if (fromCamera) {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        setError('Camera access is required to take a photo. Please allow it in Settings.');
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
      let b64 = asset.base64 ?? null;
      if (!b64 && Platform.OS === 'web') b64 = await uriToBase64Web(asset.uri);
      setBase64(b64);
    }
  };

  const handleImport = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Cancel', 'Take Photo', 'Choose from Library'], cancelButtonIndex: 0 },
        (idx) => {
          if (idx === 1) pickImage(true);
          else if (idx === 2) pickImage(false);
        },
      );
    } else if (Platform.OS === 'android') {
      Alert.alert('Import Receipt', undefined, [
        { text: 'Take Photo', onPress: () => pickImage(true) },
        { text: 'Choose from Library', onPress: () => pickImage(false) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    } else {
      pickImage(false);
    }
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

  // Back into the crop view with the saved photo, so the user can crop tighter (or tap X to swap
  // in a new photo) before scanning again.
  const handleRescan = async () => {
    lightHaptic();
    const b64 = storeUri ? await readReceiptBase64(storeUri) : null;
    setError(null);
    setImgSize({ w: 1, h: 1 }); setCropReady(false); setUserAdjustedCrop(false); setPhotoFailed(false);
    setUri(b64 ? savedUri : null);
    setBase64(b64);
    setRescanning(true);
  };

  const handleBackToSaved = () => {
    lightHaptic();
    setUri(null); setBase64(null); setError(null);
    setRescanning(false);
  };

  const handleRemove = () => {
    setRemoveVisible(false);
    deleteReceiptImage(storeUri);
    deleteReceiptPhoto(storeUrl);
    setImage(null, null);
    setSavedMissing(false);
    setRescanning(false);
  };

  const handleConsent = async () => {
    setConsentVisible(false);
    await setStorageItem(AI_SCAN_CONSENT_KEY, '1');
    runScan();
  };

  // The items the scan has found so far, shown over the photo as they come in.
  const [found, setFound] = useState<FoundItem[]>([]);

  // Development only (the dot, see ScanPreviewDot): plays a scan of a receipt already saved on this
  // device, its items turning up one by one, without sending anything anywhere.
  const simTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stopSimulation = () => {
    simTimers.current.forEach(clearTimeout);
    simTimers.current = [];
  };
  useEffect(() => stopSimulation, []);
  const simulateScan = () => {
    // The saved receipt with the most line items, so there's plenty to watch turn up.
    const record = useSplitStore.getState().history
      .filter((r) => (r.imageUri || r.imageUrl) && (r.items?.length ?? 0) > 1)
      .sort((a, b) => (b.items?.length ?? 0) - (a.items?.length ?? 0))[0];
    const photo = record && receiptPhotoUri(resolveReceiptUri(record.imageUri), record.imageUrl);
    if (!record || !photo) { setError('No scanned receipt with line items on this device to preview with.'); return; }
    stopSimulation();
    setError(null);
    setPhotoFailed(false);
    setUri(photo);
    setRescanning(true);
    setFound([]);
    setLoading(true);
    const items = record.items!;
    const later = (ms: number, fn: () => void) => simTimers.current.push(setTimeout(fn, ms));
    items.forEach((item, i) => later(2500 + i * 1300, () => setFound((f) => [...f, { name: item.name, price: item.price }])));
    later(2500 + items.length * 1300 + 3000, () => handleCancelScan());
  };

  const handleCancelScan = () => {
    lightHaptic();
    scanAbortRef.current?.abort();
    setLoading(false);
    setFound([]);
    if (simTimers.current.length) {
      stopSimulation();
      setUri(null);
      setRescanning(false);
    }
  };

  const runScan = async () => {
    if (!uri || !base64) return;
    const controller = new AbortController();
    scanAbortRef.current = controller;
    setError(null);
    mediumHaptic();
    setLoading(true);

    try {
      // The manipulator's own view of the file, not <Image onLoad>'s — see the crop comment below.
      const probe = await ImageManipulator.manipulate(uri).renderAsync();
      const iw = probe.width;
      const ih = probe.height;
      let context = ImageManipulator.manipulate(uri);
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
          const originX = Math.max(0, Math.round((cropBox.x - ox) * scaleX));
          const originY = Math.max(0, Math.round((cropBox.y - oy) * scaleY));
          const cropW = Math.max(1, Math.min(iw - originX, Math.round(cropBox.w * scaleX)));
          const cropH = Math.max(1, Math.min(ih - originY, Math.round(cropBox.h * scaleY)));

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
      const scanB64 = result.base64 ?? base64;

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { errorHaptic(); setLoading(false); return; }
      const data = await parseReceiptViaProxy(scanB64, process.env.EXPO_PUBLIC_SUPABASE_URL!, session.access_token, controller.signal);
      if (controller.signal.aborted) return;
      if (!data.items?.length) {
        errorHaptic();
        setError(UNREADABLE_RECEIPT);
        setLoading(false);
        return;
      }
      deleteReceiptImage(storeUri);
      deleteReceiptPhoto(storeUrl);
      setImage(saveReceiptImage(scanB64), null);
      setSavedMissing(false);
      setRescanning(false);
      setUri(null); setBase64(null);
      setReceiptData(data);
      router.replace('/review');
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

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <Stack.Screen options={{
        // iOS's edge-swipe-back gesture listens on the left edge of the screen, which is exactly
        // where the crop box's left handle lives — disable it while a photo (and its crop handles)
        // is showing so dragging that handle doesn't also trigger a navigation swipe. The header
        // back button still works normally either way.
        gestureEnabled: !uri,
      }} />
      <BillHeader />
      <FlowSteps active={-1} />

      {/* Off while a photo is being cropped: those handles own sideways drags, which is also why
          the header's own edge-swipe-back is disabled then (see gestureEnabled above). */}
      <BillSwipe active={-1} enabled={!uri}>
      <View style={styles.container}>
        <ScanPreviewDot onPress={simulateScan} style={styles.scanPreviewDot} />
        {/* -- Main area: empty tap zone or image with crop -- */}
        {uri ? (
          <View style={styles.imageArea}>
            <View style={styles.imageGroup}>
              <View
                style={styles.imageWrapper}
                onLayout={e => {
                  const { width, height } = e.nativeEvent.layout;
                  setContainerSize({ w: width, h: height });
                }}
              >
                <ReceiptPhoto uri={uri} onSize={setImgSize} onFail={() => setPhotoFailed(true)} />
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
                    {brackets.map(({ key, pan, top, left, bTop, bRight, bBottom, bLeft }) => (
                      <View key={key} {...pan.panHandlers} style={[styles.bracket, { top, left, borderTopWidth: bTop, borderRightWidth: bRight, borderBottomWidth: bBottom, borderLeftWidth: bLeft }]} />
                    ))}
                  </>
                )}
                {!photoFailed && cropReady && !userAdjustedCrop && !loading && (
                  <View pointerEvents="none" style={styles.cropTipWrap}>
                    <Text style={styles.tipPill}>Crop out anything that isn't the receipt</Text>
                  </View>
                )}
                {loading && (
                  <ScanningOverlay
                    found={found}
                    frame={cropReady
                      ? { top: cropBox.y, left: cropBox.x, width: cropBox.w, height: cropBox.h }
                      : { top: 0, left: 0, width: containerSize.w, height: containerSize.h }}
                  />
                )}
              </View>
              <CircleIconButton variant="close" size={22} color={C.text} onPress={clearImage} style={styles.imageClearBtn} />
            </View>
          </View>
        ) : showSaved ? (
          savedMissing ? (
            <View style={styles.imageArea}>
              <View style={styles.savedWrapper}>
                <View style={styles.savedMissing}>
                  <Text style={styles.savedMissingText}>This receipt photo isn't saved on this device.</Text>
                </View>
              </View>
            </View>
          ) : (
            // At the full width of the column, however tall that makes it, so a long receipt reads
            // at a usable size and scrolls under the finger rather than being shrunk to fit.
            <ScrollView
              style={styles.savedScroll}
              contentContainerStyle={styles.savedScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <Image
                source={{ uri: savedUri! }}
                style={[styles.savedPhoto, { aspectRatio: savedRatio }]}
                resizeMode="contain"
                onError={() => setSavedMissing(true)}
              />
            </ScrollView>
          )
        ) : (
          <View style={styles.emptyZone}>
            <PressBtn onPress={handleImport} activeOpacity={0.7} noShadow style={styles.receiptShapeWrap}>
              <ReceiptShapeIcon fillColor={C.card} size={320} />
              <View style={styles.receiptContent}>
                <CameraIcon color={C.text} size={42} />
                <Text style={styles.placeholderText}>Tap to import</Text>
              </View>
            </PressBtn>
            <Text style={[styles.tipPill, { marginTop: 16 }]}>Flat, well-lit, and fully in frame scans best</Text>
          </View>
        )}

        {error ? (
          <Text variant="bodySmall" style={styles.errorText}>{error}</Text>
        ) : null}

        {/* -- Unified footer: Enter Manually + Import (?Scan) -- */}
        {showSaved && !uri ? (
          <View style={styles.btnRow}>
            <Button
              variant="secondary"
              size="big"
              label="Remove"
              icon={<TrashIcon color={C.text} size={16} />}
              onPress={() => { lightHaptic(); setRemoveVisible(true); }}
              style={{ flex: 1 }}
            />
            <Button
              variant="primary"
              size="big"
              label="Rescan"
              icon={<ScanIcon color={C.text} size={18} />}
              onPress={handleRescan}
              style={{ flex: 1 }}
            />
          </View>
        ) : (
          <>
          {loading && <ScanStatus />}
          <View style={styles.btnRow}>
            {rescanning ? (
              <Button variant="secondary" size="big" label="Back" onPress={handleBackToSaved} disabled={loading} style={{ flex: 1 }} />
            ) : (
              <Button
                variant="secondary"
                size="big"
                label="Enter manually"
                icon={<PencilIcon color={C.text} size={16} />}
                onPress={handleManualEntry}
                style={{ flex: 1 }}
              />
            )}
            {loading ? (
              <Button variant="secondary" size="big" label="Cancel" onPress={handleCancelScan} style={{ flex: 1 }} />
            ) : (
              <Button
                variant="primary"
                size="big"
                label="Scan receipt"
                icon={<ScanIcon color={C.text} size={18} />}
                onPress={uri ? handleScan : undefined}
                disabled={!uri}
                style={{ flex: 1 }}
              />
            )}
          </View>
          </>
        )}
      </View>
      </BillSwipe>

      <ConfirmModal
        visible={replaceVisible}
        onClose={() => setReplaceVisible(false)}
        onConfirm={startScan}
        title="Replace your items?"
        body="The new scan replaces this bill's items and who they're assigned to."
        cancelLabel="Keep items"
        confirmLabel="Rescan"
      />
      <ConfirmModal
        visible={removeVisible}
        onClose={() => setRemoveVisible(false)}
        onConfirm={handleRemove}
        title="Remove receipt photo?"
        body="Your items stay on the bill."
        cancelLabel="Keep"
        confirmLabel="Remove"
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  container: { flex: 1, paddingHorizontal: Spacing.screen, paddingVertical: 16, gap: 12 },

  imageArea: { flex: 1, alignItems: 'center' },
  imageGroup: { flex: 1, flexDirection: 'row', width: '85%', gap: 10 },
  imageWrapper: { flex: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: '#111' },
  imageClearBtn: { alignSelf: 'flex-start' },
  // Development only (see ScanPreviewDot).
  scanPreviewDot: { position: 'absolute', top: 6, right: Spacing.screen, zIndex: 50 },
  savedWrapper: { flex: 1, width: '85%', borderRadius: Radius.sm, overflow: 'hidden', backgroundColor: C.card },
  savedScroll: { flex: 1 },
  // Centred while the photo is shorter than the space, scrolled once it's taller.
  savedScrollContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  savedPhoto: { width: '100%', borderRadius: Radius.sm, backgroundColor: C.card },
  savedMissing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  savedMissingText: { ...Type.labelMedium, color: C.textSub, textAlign: 'center' },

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

  btnRow: { flexDirection: 'row', gap: 10 },
  errorText: { color: C.error, textAlign: 'center', paddingHorizontal: 8 },
  // Shown over the photo until the user first moves a crop corner. Centered so it never sits on
  // top of a corner handle; pointerEvents none so it can't block a drag either.
  cropTipWrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'center', alignItems: 'center', padding: 24 },
  // Yellow photo-tip pill, shared by the import-screen tip and the crop tip on the photo.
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
