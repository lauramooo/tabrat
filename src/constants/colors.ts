const BACKGROUND = '#FFFBEF';
const LAYER = '#F5F1E5';

export const C = {
  bg: BACKGROUND,
  card: LAYER,
  border: '#E8E4DC',
  scrim: 'rgba(0,0,0,0.45)', // dims what's behind or outside a focus area (e.g. outside the photo crop circle)
  primary: '#000000',
  primaryDim: LAYER,
  yellow: '#F7D76A',
  yellowPressed: '#E7C94D',
  text: '#000000',
  textSub: '#606060',
  textDim: '#9A9A9A',
  success: '#57613B',
  successBg: '#B9C886',
  error: '#F2786B',
  errorPressed: '#DE6354',
  errorFg: '#6D2A23',
  // Pale fills for owes / is owed chips, under errorFg and success text.
  errorSoft: '#FADAD5',
  // The owes chip's pink fill and text (an owes chip is pink, never the error red).
  oweSoft: '#FBDCEC',
  oweFg: '#8B1A5B',
  successSoft: '#E4EBCB',
  // The same pale treatment for yellow — the fill under a notice saying what a bill already
  // includes, stroked in `yellow` and written in `text`.
  yellowSoft: '#FDF1D0',
  // And the same for blue, stroked in `homeBg` — the second notice tone, so a bill carrying two
  // of them tells them apart at a glance instead of reading as one long block of colour.
  blueSoft: '#E6EDF9',
  white: '#FFFFFF',
  // The camera window inside the + menu's black scanner card, a shade off it before the camera starts.
  scanWindow: '#2A2A2A',
  billBg: '#B9C886',
  billFg: '#57613B',
  tripBg: '#F5B8DA',
  tripFg: '#90677E',
  // The rubber stamp on a receipt's balance card: a deeper pink ink when someone owes (is owed uses billFg).
  stampOwe: '#D4619B',
  homeBg: '#B6CAEE',
  homeFg: '#4F596B',
  // The palettes' lilac, and its pale fill (like blueSoft for homeBg): joining a tab from the + menu.
  purpleBg: '#C8B8E8',
  purpleFg: '#725D9D',
  purpleSoft: '#EEE8F8',
  // Swipe-action pill backgrounds — same colors as the bill/home badges (billBg/homeBg), paired
  // with the matching dark billFg/homeFg text at each call site (see ActionPill usages).
  pillPaid: '#B9C886',
  pillInfo: '#B6CAEE',
} as const;

export const PERSON_PALETTE = [
  { bg: '#D0E4FF', text: '#1A3D8B' }, // blue
  { bg: '#D0F0E4', text: '#1A6B4A' }, // green
  { bg: '#FFD0E8', text: '#8B1A5B' }, // pink
  { bg: '#F5C09A', text: '#7A4A28' }, // peach
  { bg: C.purpleBg, text: C.purpleFg }, // purple
  { bg: '#A9D6C5', text: '#48826C' }, // teal
] as const;

// Friend/person selection chips — light fills reusing the same pink/green/blue as trip/bill/home badges, plus peach/purple.
export const CHIP_PALETTE = [C.tripBg, C.billBg, C.homeBg, '#F5C09A', C.purpleBg] as const;

// Person avatar badges (e.g. split summary) — same light pink/green/blue + dark fg pairing as trip/bill/home badges, plus peach/purple.
export const AVATAR_PALETTE = [
  { bg: C.tripBg, text: C.tripFg },
  { bg: C.billBg, text: C.billFg },
  { bg: C.homeBg, text: C.homeFg },
  { bg: '#F5C09A', text: '#7A4A28' },
  { bg: C.purpleBg, text: C.purpleFg },
] as const;
