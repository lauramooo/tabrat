const BACKGROUND = '#FFFBEF';
const LAYER = '#F5F1E5';

export const C = {
  bg: BACKGROUND,
  card: LAYER,
  border: '#E8E4DC',
  wash: 'rgba(255,255,255,0.6)', // a see-through white over a coloured card, so a chip on it takes the card's tint (UsernameChip)
  // A pay card's metal sheen (PayPassCard): the light glancing off it, the clear either side of that, and the shade
  // across its far corner.
  sheen: 'rgba(255,255,255,0.55)',
  sheenSoft: 'rgba(255,255,255,0.25)',
  sheenClear: 'rgba(255,255,255,0)',
  sheenShade: 'rgba(0,0,0,0.10)',
  scrim: 'rgba(0,0,0,0.58)', // dims what's behind a pop-up, fan menu or sheet, or outside a focus area (e.g. outside the photo crop circle)
  coverShade: 'rgba(0,0,0,0.45)', // the fade at the foot of a group's cover photo (GroupCover)
  primary: '#000000',
  primaryDim: LAYER,
  yellow: '#F7D76A',
  yellowPressed: '#E7C94D',
  text: '#000000',
  textSub: '#606060',
  textDim: '#9A9A9A',
  // Quiet text on a coloured card: see-through black, so it takes the card's tint instead of a grey (a rat's real name
  // after their nickname, on their yellow cover).
  textTint: 'rgba(0,0,0,0.45)',
  // A disabled button on a coloured card, its outline, icon and words alike, and a big amount not typed yet
  // (BigAmountInput): fainter than textTint.
  disabledTint: 'rgba(0,0,0,0.32)',
  success: '#57613B',
  successBg: '#B9C886',
  error: '#F2786B',
  errorPressed: '#DE6354',
  errorFg: '#6D2A23',
  // Text in the bright red and green (what's owed, Delete / Remove, errors; amounts you're owed, good news): a step
  // darker than the fills `error` and `successBg`, so small words stay readable on the page.
  errorText: '#DC5F51',
  successText: '#9AAA5E',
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
  // Every group picture's rat: black at one opacity over its group's light colour, so each is that colour, darker,
  // and none looks heavier than another.
  groupInk: 'rgba(0, 0, 0, 0.42)',
  billBg: '#B9C886',
  billFg: '#57613B',
  tripBg: '#F5B8DA',
  tripFg: '#90677E',
  // The rubber stamp on a receipt's balance card: a deeper pink ink when someone owes (is owed uses billFg).
  stampOwe: '#D4619B',
  homeBg: '#B6CAEE',
  homeFg: '#4F596B',
  // The palettes' peach: a couple's colour.
  peachBg: '#F5C09A',
  peachFg: '#A8744C',
  // The palettes' lilac, and its pale fill (like blueSoft for homeBg): joining a tab from the + menu.
  purpleBg: '#C8B8E8',
  purpleFg: '#725D9D',
  purpleSoft: '#EEE8F8',
  // Between the two: the digit boxes on the join card, a step darker than the card's purpleSoft.
  purpleMid: '#DCD1F1',
  // Swipe-action pill backgrounds — same colors as the bill/home badges (billBg/homeBg), paired
  // with the matching dark billFg/homeFg text at each call site (see ActionPill usages).
  pillPaid: '#B9C886',
  pillInfo: '#B6CAEE',
  // A button laid straight on a dimmed screen (MenuPill's `fill`): a bright pink, so it reads as in front of the dim.
  overlayPill: '#FF8CC6',
} as const;

export const PERSON_PALETTE = [
  { bg: '#D0E4FF', text: '#1A3D8B' }, // blue
  { bg: '#D0F0E4', text: '#1A6B4A' }, // green
  { bg: '#FFD0E8', text: '#8B1A5B' }, // pink
  { bg: C.peachBg, text: C.peachFg }, // peach
  { bg: C.purpleBg, text: C.purpleFg }, // purple
  { bg: '#A9D6C5', text: '#48826C' }, // teal
] as const;

// Sewer surfer's tunnel (games/sewer.tsx): brick walls and vault, a stone ledge each side, the green water the lanes
// run on, rust for the pipes and barrels, wood for the barricades, and the lamps' glow.
export const SEWER = {
  // Stone: the walls and vault, the ribs of the arches and the joints between blocks, the dark in the gaps.
  stone: '#353C36',
  stoneDark: '#272D28',
  mortar: '#1C211D',
  hole: '#121613',
  ledge: '#4A5145',
  ledgeFace: '#2F352E',
  water: '#203328',
  waterLight: '#4E7360',
  foam: '#D3DDC9',
  slime: '#A2AD3E',
  slimeDark: '#6E7A2A',
  rust: '#7E3F2A',
  rustLight: '#B0623A',
  rustDark: '#4E2518',
  metal: '#6B706A',
  wood: '#8B5E34',
  woodDark: '#5E3D22',
  reflection: 'rgba(247,215,106,0.55)',
  // The lamps: the shade, the bulb behind its cage, and the cone of light under it (strong to clear).
  shade: '#2F3532',
  bulb: '#F3DC8A',
  beam: 'rgba(240,214,130,0.2)',
  beamClear: 'rgba(240,214,130,0)',
  rope: '#C9A66B',
  concrete: '#8A8E84',
  concreteDark: '#565B52',
  steel: '#9DA29B',
  paper: '#E9E1CC',
  bottle: '#5E8A4B',
  valve: '#9A3B26',
  // The haze the far end of the tunnel fades into, and clear, for its edge.
  fog: 'rgba(40,50,42,1)',
  fogClear: 'rgba(40,50,42,0)',
} as const;

// Friend/person selection chips — light fills reusing the same pink/green/blue as trip/bill/home badges, plus peach/purple.
export const CHIP_PALETTE = [C.tripBg, C.billBg, C.homeBg, C.peachBg, C.purpleBg] as const;

// Person avatar badges (e.g. split summary) — same light pink/green/blue + dark fg pairing as trip/bill/home badges, plus peach/purple.
export const AVATAR_PALETTE = [
  { bg: C.tripBg, text: C.tripFg },
  { bg: C.billBg, text: C.billFg },
  { bg: C.homeBg, text: C.homeFg },
  { bg: C.peachBg, text: C.peachFg },
  { bg: C.purpleBg, text: C.purpleFg },
] as const;
