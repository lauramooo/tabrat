import { ReactNode, useEffect, useRef, useState } from 'react';
import { RealNamesOnly } from '@/utils/nicknames';
import { Image, Modal, Platform, Pressable, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { SendIcon } from '@/components/FigmaIcons';
import { RatBubbles } from '@/components/RatBubbles';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { mediumHaptic } from '@/utils/haptics';
import { waitForPhotos } from '@/utils/photoLoading';
import { Button } from './Button';
import { SwipeToClose, PopupScrollView } from './ModalGrabber';
import { SegmentedToggle } from './SegmentedToggle';
import { ModalHeaderRow, modalTitleStyle } from './FullModal';
import { ModalBackdrop } from './ModalBackdrop';
import { Text } from './Text';

// -- Receipt torn-edge decoration -----------------------------------------------

const TOOTH_HEIGHT = 9;
const SHARE_CARD_WIDTH = 360;

// A row of white triangular "teeth" tapering to points away from the card, so the cream page
// shows through the gaps between them — reads as the card's own edge being torn rather than a
// separate shape sitting on it. Pre-baked (at 4× — 1440x36 — so it stays sharp on any screen) as a fully OPAQUE PNG (C.bg #FFFBEF baked directly into
// the "notch" pixels, not left transparent) rather than drawn at runtime with SVG/border tricks:
// react-native-view-shot's web capture silently drops border-triangle Views, react-native-svg
// content, AND transparent-PNG <Image>s alike when rasterizing — plain opaque pixels are the one
// thing that survives that capture reliably (confirmed by testing a flat opaque-color View, which
// captures fine), so this trades a hardcoded background color for something that actually renders.
// The same goes for anything drawn inside a share card: no SVG icons, they won't show up.
const ZIGZAG_TOP_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABaAAAAAkCAYAAAB/uZ2hAAAFDElEQVR42u3c207jMBQF0P7/z04viFbUqcHxCIlLS+omjeOsLW0JDTA0K3k6js4mnv9FVVVVVVVVVVVVVdWxu4GgqqqqqqqqqqqqqgbQX7qN8fKWm752M/nzV/78lT9/5c9f+fNX/vyVP38D6IcbDh/wXfxM+jr9mweTP3/lz1/581f+/JU/f+XPX/nzN4AubneMV5O+5wHlz1/581f+/JU/f+XPX/nzV/78DaDvm/rvYryE+GfSz6Sf9bDy56/8+St//sqfv/Lnr/z5K3/+BtB/T/1fk2wcnkv+HQ8uf/7Kn7/y56/8+St//sqfv/LnbwD9e/8v2i6NBen8+XPkz1/581f+/JU/f+XPX/nzN4D++cr54c6p/43TAAvS+fNX/vyVP3/lz1/581f+/JU/fwPo/Mr5KY6e9H96sPnzV/78lT9/5c9f+fNX/vyVP/+VDqDDftii7eLDgJD/hoecP3/lz1/581f+/Pnz58+fP3/+/PmvaADdL9p+UixI589f+fNX/vyVP3/+/Pnz58+fP3/+axhAp0Xb5/j0pL9pQTp//vz58+fPnz9//vz58+fPnz9//vz5NzqADi9xnEXbxXchf4bVvvLPnz9//vz58+fPnz9//vz58+fPnz9//s0NoLfTLNoufiX9tLLTGP78+fPnz58/f/78+fPnz58/f/78+fNvcQDdL9ruYnVJn2kNC9L58+fPnz9//vz58+fPnz9//vz58+fPv8kBdHeM1Sd9xmYXnfPnz58/f/78+fPnz58/f/78+fPnz59/awPosJtn0XbxacA5f+ZmTl348+fPnz9//vz58+fPnz9//vz58+fP//n+0w+gZ1+0XXwX2liQzp8/f/78+fPnz58/f/78+fPnz58/f/4z+U84gN5+XMNbXHzSNSxyQTp//vz58+fPnz9//vz58+fPnz9//vz5z+s/zQA6HOpctF18E7p8TYs5deHPnz9//vz58+fPnz9//vz58+fPnz//+f3HH0AvYdF2aZawIJ0/f/78+fPnz58/f/78+fPnz58/f/78K/EfbwDdL9oOsfmka6xxQTp//vz58+fPnz9//vz58+fPnz9//vz5V+Y/zgC6e43LXLRdfBfyNVdz6sKfP3/+/Pnz58+fP3/+/Pnz58+fP3/+9fk/OIBuZNF28X2Ye0E6f/78+fPnz58/f/78+fPnz58/f/78+dfrXz6ATkupVzX1v3EaMMeCdP78+ePnz58/f/78+fPnz58/f/78+fOv3L9sAN2duH9PMnnaK//8+fMX/vyFP3/+/Pnz58+fP3/+/PnX73/fADrs17FouzT9gu79hKcu/PnzF/78hT9/4c9f+PPnz58/f/7L8R8+gO4XbcugTLEgnT9//sKfv/DnL/z5C3/+wp+/8F+Y/4ABdFq0fYZ6b5LZKAvS+fPnL/z5C3/+wp+/8Ocv/PkL/2X63x5Ah5do0fZDdyEbFr/yz58/f+HPX/jzF/78hT9/4c9f+C/Xf3N16m/R9njpF3Rv7zt14c+fv/DnL/z5C3/+wp+/8Ocv/Bfuv/l90XYHbewk0yELuvnz58+LP3/hz1/48xf+/IU/f+HfiP/XAXR3BDV1kvHVRef8+fMX/vyFP3/hz1/48xf+/IV/O/55AB12Fm0/M8k6mX+euvDnz1/48xf+/IU/f+HPX/jzF/7t+W8s2p7tLuQF3fz588fBn7/w5y/8+Qt//sKfv/Bv1P8dS1arQ0jWtUIAAAAASUVORK5CYII=';
const ZIGZAG_BOTTOM_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABaAAAAAkCAYAAAB/uZ2hAAAFFElEQVR42u3c3W4iORCA0Xr/l02ACBDQ7WDIZCJlYBroP7tPSZ+0e7O7c9pXNluRTh8ppTaZsedsnu358+ePgz9/w5+/4c/f8Odv+PM3/Cv1j3R8O//F6vz3Ryaj2R+v5tmeP3/+/PnzN/z5G/78DX/+hj9/w79S//j+CLlmB2foycY/zfnz58+fP3/+/Pkb/vwNf/6GP3/Dv1L/+PURTuuU2gZU35NNs+2tw8+fP3/+/Pnz58/f8Odv+PM3/Pkb/pX5x78/xHtKzR5aX5Mts+n/Dj9//vz58+fPnz9/w5+/4c/f8Odv+FfkH/dfAyzofm2+Fp13Pvj8+fPnz58/f/78+fPnb/jzN/z5G/71+Een1wALup+wPz746sKfP3/+/Pnz58+fP3/+/PnzN/z5G/51+UfnD9FsoXadbPXywefPnz9//vz58+dv+PM3/Pkb/vwN/7L947GfpOcF3SfAtybbdFl0/vT/EsCfP3/Dn7/hz9/w52/48+fPnz9//uX4x3OvARZ0/5rLou23ceLPn7/hz9/w52/48+fPnz9//vz58y/AP55/DdgkC7rT1SBbjHX4+fPnz58/f/78+fPnz58/f/78+fPnz78Q/3jtQ+QF3YcF2x96WnTOnz9//vz58+fPnz9//vz58+fPnz9//vX5Rz8/Sd8u7DWgHWbROX/+/Pnz58+fP3/+/Pnz58+fP3/+/PlX5B/9/SR9tYwF3ZdF26v5HH7+/Pnz58+fP3/+/Pnz58+fP3/+/Pnzn6l/9P8asKsXP//Z5nbw+fPnz58/f/78+fPnz58/f/78+fPnz3+m/jHMa8Ampbap6Na/mWbROX/+/Pnz58+fP3/+/Pnz58+fP3/+/PkX7B/DfYhKFnRPvuicP3/+/Pnz58+fP3/+/Pnz58+fP3/+/Mv0j+FfAz5SmQu62+t/e3EHnz9//vz58+fPnz9//vz58+fPnz9//vzn4R/jfIS8oPtYkP1xnovO+fPnz58/f/78+fPnz58/f/78+fPnz78g/xj1Q5SwoLuERef8+fPnz58/f/78+fPnz58/f/78+fPnX4B/jP8asJ7ngu7Lou11vYefP3/+/Pnz58+fP3/+/Pnz58+fP3/+/Ef2iGk+xHtKzX5Gt/77Qhed8+fPnz9//vz58+fPnz9//vz58+fPn/98/WPa14CpF3RXsuicP3/+/Pnz58+fP3/+/Pnz58+fP3/+/GfoH7N4DZhiQXf+dy7q1YU/f/78+fPnz58/f/78+fPnz58/f/78F3cB/WdB93bEn5xvHXz+/MWfv/jz58+fP3/+/Pnz58+fP//FXEB/L+g+DXjrf1rGonP+/Pnz58+fP3/+/Pnz58+fP3/+4s/fBfSt14ABFnRfFm075Pz5iz9/8ecv/vzFn7/48xd//su+gL68BmxSPwu62+s/y8Hmz1/8+Ys/f/HnL/78xZ+/+PN3Af23vKD78IL9IVl0zp8/S/78xZ+/+PMXf/7iz1/8+buAvvOT9O2DrwGtRef8+bPjz1/8+Ys/f/HnL/78xZ+/C+iuP0lfdVvQfVm0vXJo+fMXf/7iz1/8+Ys/f/HnL/78XUA/+hqwu7Noe+eg8ucv/vzFn7/48xd//uLPX/z5u4B+5TVgk1Lb/Lj1byw658+fDX/+4s9f/PmLP3/x5y/+/F1A99XXgm6Lzvnz58Gfv/jzF3/+4s9f/PmLP38X0JIkSZIkSZKk5eQCWpIkSZIkSZI0SJ+4qatD0BRLywAAAABJRU5ErkJggg==';
// The same teeth with the gaps left see-through, for the phone: whatever the receipt is laid on (the cream page, a
// dimmed screen) shows between them. Web keeps the opaque ones above, for its capture. A snapshot on the phone puts
// the cream behind the receipt itself (`ShareImageModal`, `PayModal`), so a shared image still has cream gaps.
const ZIGZAG_TOP_CLEAR_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABaAAAAAkCAYAAAB/uZ2hAAAEuUlEQVR42u3c7YnjSBSG0Q6hQ3AIHYJD6FAcgjJQKA5BISgEhaAQbttQpqE/bKssW6XSeeGBZdhhZ87qVzXct4h4kyRJkiRJkiRp7iBIkiRJkiRJkjxA/+j91DH17n8mf/7iz1/8+Ys/f/HnL/78xZ+/B+g52p8a4ntD+jUfJn/+4s9f/PmLP3/x5y/+/MWfvwfo7Jr4f42Pkz9/8ecv/vzFn7/48xd//uLP3wP01Han+ri9Pv27Plb+/MWfv/jzF3/+4s9f/PmLP38P0Dc7nBrj/o3p9/hw+fMXf/7iz1/8+Ys/f/HnL/78PUD/2eXQdu4cSOfPnyN//uLPX/z5iz9/8ecv/vw9QP9qP/HV/9pPA/Y+Zv78xZ+/+PMXf/7iz1/8+Ys/fw/Q59qYf62Pmj9/8ecv/vzFn7/48xd//uLPf7sP0B9x36Ht3PXpv+Ej589f/PmLP3/x58+fP3/+/Pnz589/Qw/Qh3jdHEjnz1/8+Ys/f/Hnz58/f/78+fPnz38DD9DnI9ldvH5dOJDOnz9//vz58+fPnz9//vz58+fPnz9//tU+QH/GPIe2czemP8NWP37+/Pnz58+fP3/+/Pnz58+fP3/+/Pnzr+4B+vzy3kY5azf20xj+/Pnz58+fP3/+/Pnz58+fP3/+/Pnzr/IB+nwEe4jyNsQ2DqTz58+fP3/+/Pnz58+fP3/+/Pnz58+ff5UP0E2Uv6bij58/f/78+fPnz58/f/78+fPnz58/f/78q3uA3sUyh7Zz16U/cy0fPn/+/Pnz58+fP3/+/Pnz58+fP3/+/Pm/3H8Lh7ZzV8uBdP78+fPnz58/f/78+fPnz58/f/78+fNfxP/Zh7aPsf4dY50H0vnz58+fP3/+/Pnz58+fP3/+/Pnz589/Uf9n4e+jzEPbuRvS32ktHz9//vz58+fPnz9//vz58+fPnz9//vz5L+6/1UPbuVvDgXT+/Pnz58+fP3/+/Pnz58+fP3/+/PnzL8J/7kPbfdS/Pso8kM6fP3/+/Pnz58+fP3/+/Pnz58+fP3/+RfnPhX+IdR7azt2Y/s6lfPz8+fPnz58/f/78+fPnz58/f/78+fPnX5y/Q9uPbekD6fz58+fPnz9//vz58+fPnz9//vz58+dfrP+jh7bHsDGWOZDOnz9/48+fP3/+/Pnz58+fP3/+/PnzL9o/F7/l/mvtCz9+/vz5G3/+xp+/8efPnz9//vz58+dfvP/U3/AR2zi0nbs+GT3rw+fPn7/x52/8+Rt//safv/Hnz5//avynHtq2+/aMA+n8+fM3/vyNP3/jz9/48zf+/I3/qvzvPbTdMZ28LuY5kM6fP3/jz9/48zf+/I0/f+PP3/iv0v8W/mc4tP3IxmSY+/Hz58/f+PM3/vyNP3/jz9/48zf+q/W/9urv0PZ8a2PaT2P48+dv/Pkbf/7Gn7/x52/8+Rv/1fv/d2h7YDb7hrjvQDd//vyNP3/jz9/48zf+/I0/f+Nfhf9P/IbT09dc+fj58+dv/Pkbf/7Gn7/x52/8+Rv/avwv/7ALh7ZfuS6Z8+fPnz9//vz58zf+/I0/f+PP3/hX6+/Q9nK7HOjmz5+/8edv/Pkbf/7Gn7/x52/8q/T/Aj7jiiGWvKjNAAAAAElFTkSuQmCC';
const ZIGZAG_BOTTOM_CLEAR_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABaAAAAAkCAYAAAB/uZ2hAAAEx0lEQVR42u3c7Y2bWhSGUUpICS5hSnAJU4pLoANKcQmUQAmUQAl7sISjUSYeg83XOaxXevLr6ipZ8AtLu4iIz74ubO11gz1//vyNP3/jz9/48zf+/I0/f+OfpX/R/3Hr1FczWW31YM6fP3/+/Pnz58/f+PM3/vyNP3/jn61/8e0h3CrZLL7yH3P+/Pnz58+fP3/+xp+/8edv/Pkb/yz9//cQPvpaTrOvHWyLJ/Hnz9/48zf+/I0/f+PP3/jzN/5Z+D96CH/6KmazrRpMi5Hx58/f+PM3/vyNP3/jz9/48zf+yfs/exAOdL+3+6Hz4sX48+dv/Pkbf/7Gn7/x52/8+Rv/ZP3H/hpQs5y8Oqb96sKfP3/+/Pnz58+fP3/+/PnzN/78jX9W/lMexIXp6F1mePH58+fPnz9//vz5G3/+xp+/8edv/JP2n/oQbkekG74P18S4Q+evxp8/f+PP3/jzN/78jT9/48+fP/9k/F99EA50/1y14IvPnz9//vz58+fP3/jzN/78jT9//vyT83/nIZzDge4YDM4rvvz8+fPnz58/f/78+fPnz58/f/78+fPnn4T/HAe6rwfGv8Y8h8758+fPnz9//vz58+fPnz9//vz58+fPPzv/OQ90H+nXgC6WOXTOnz9//vz58+fPnz9//vz58+fPnz9//tn4z/kQTnGMA93N8G8tdhZ//vz58+fPnz9//vz58+fPnz9//vz578p/iQdRZoxf7vDF58+fP3/+/Pnz58+fP3/+/Pnz58+fP/9d+i95oLvNCL6NbQ6d8+fPnz9//vz58+fPnz9//vz58+fPn3+y/g50P9/Wh8758+fPnz9//vz58+fPnz9//vz58+fPP0n/NR7EZ6R5oLsb/u5F4vHnz58/f/78+fPnz58/f/78+fPnz5//Jv5rHuiuE8KvY5+Hzvnz58+fP3/+/Pnz58+fP3/+/Pnz588/GX8Hun+uzOjF58+fP3/+/Pnz58+fP3/+/Pnz58+fP//N/Ld4CB+xzwPd7fB3KzKPP3/+/Pnz58+fP3/+/Pnz58+fP3/+/LP9AH0/0F3tCL+KNA+d8+fPnz9//vz58+fPnz9//vz58+fPn/9u/Y9+oDuXQ+f8+fPnz58/f/78+fPnz58/f/78+fPnvzv/vfwaUG+AXx/sVxf+/Pnz58+fP3/+/Pnz58+fP3/+/PnzP9wH6HuXFfEvXnz+/MWfv/jz58+fP3/+/Pnz58+fP//jfIC+H+huFoRv4hiHzvnz58+fP3/+/Pnz58+fP3/+/PmLP38foB+0xIHuygvOn7/48xd//uLPX/z5iz9/8efvA/Stc8xzoLsb/l9ebP78xZ+/+PMXf/7iz1/8+Ys/fx+g/3Y7kn19A/8aDp3z58+SP3/x5y/+/MWfv/jzF3/+PkD/0mXirwFdOHTOnz87/vzFn7/48xd//uLPX/z5+wA9slOMO9DdDP+tF5c/f/HnL/78xZ+/+PMXf/7iz98H6EmVv+CXXlT+/MWfv/jzF3/+4s9f/PmLP38foN/p3Nd+g2/DoXP+/Nnw5y/+/MWfv/jzF3/+4s/fB+iZuh/oduicP38e/PmLP3/x5y/+/MWfv/jz9wFakiRJkiRJknSUIEiSJEmSJEmSFukL0caKISbLz3gAAAAASUVORK5CYII=';
function ReceiptZigzagEdge({ flip = false }: { flip?: boolean }) {
  const web = Platform.OS === 'web';
  return (
    <Image
      source={{ uri: flip ? (web ? ZIGZAG_BOTTOM_URI : ZIGZAG_BOTTOM_CLEAR_URI) : (web ? ZIGZAG_TOP_URI : ZIGZAG_TOP_CLEAR_URI) }}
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
  rats?: { names: React.ComponentProps<typeof RatBubbles>['names']; myName?: string | null };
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
          <View key={v.key} ref={(r) => { refs.current[v.key] = r; }} collapsable={false} onLayout={onCardLayout(v.key)} style={{ backgroundColor: C.bg }}>
            {/* Sent to other people: real names, never your nicknames. */}
            <RealNamesOnly><ReceiptFrame>{v.content}</ReceiptFrame></RealNamesOnly>
          </View>
        ))}
      </View>

      <ModalBackdrop dim style={s.modalBackdrop} onPress={onClose}>
        <SwipeToClose style={s.moving}>
        <Pressable style={s.modalCard} onPress={() => {}}>
          <ModalHeaderRow title={<Text style={s.modalTitle}>{title}</Text>} onClose={onClose} />

          {rats ? (
            <RatBubbles names={rats.names} scope={mode} onPick={setMode} myName={rats.myName} />
          ) : variants.length > 1 && (
            <SegmentedToggle options={variants.map((v) => ({ key: v.key, label: v.label }))} value={mode} onChange={setMode} />
          )}

          {/* The preview is the card itself, live, so its text stays sharp — a scaled-down snapshot of it
              came out blurry. The inner View claims touches so a drag scrolls the preview instead of
              going to the card's Pressable. */}
          <PopupScrollView style={[{ flexGrow: 0, flexShrink: 1 }, { maxHeight: variants.length > 1 ? windowH * 0.48 : windowH * 0.55 }]} nestedScrollEnabled showsVerticalScrollIndicator={false}>
            <View onStartShouldSetResponder={() => true}>
              <ReceiptFrame fluid>{current.content}</ReceiptFrame>
            </View>
          </PopupScrollView>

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
        </SwipeToClose>
      </ModalBackdrop>
    </Modal>
  );
}

const s = StyleSheet.create({
  modalBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  moving: { flexShrink: 1, width: '100%', maxHeight: '85%' },
  modalCard: { flexShrink: 1, backgroundColor: C.bg, borderRadius: 20, width: '100%', padding: 20, gap: 14 },
  modalTitle: modalTitleStyle,
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  shareCard: { backgroundColor: '#fff', padding: 20, gap: 10 },
});
