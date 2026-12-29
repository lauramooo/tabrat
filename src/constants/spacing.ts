export const Spacing = {
  xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32,
  // The one gap above and below every section, More/Less options toggles included.
  section: 24,
  // Tighter than a section: between a More options toggle and the first thing it opens.
  optionsGap: 6,
  // The one left/right margin between a screen's content and the screen edge, app-wide. Use it for
  // every screen-level inset. (Sign in/up and profile set-up narrow their fields with
  // InputMetrics.formWidth instead.)
  screen: 16,
} as const;

export const Radius = {
  sm: 10, md: 12, lg: 14, xl: 20, pill: 100,
} as const;

export const Badge = {
  size: 36, radius: 18, avatarSize: 30, avatarRadius: 15,
} as const;

/** One height for every small button and chip (modal buttons, rat chips, Treat someone, voucher chips). */
export const SMALL_HEIGHT = 37;

/** The two chip sizes, shared by every chip (rat chips, dashed chips): `md` the standard, `sm` a chip out of focus in a carousel. */
export const ChipSize = {
  md: { height: SMALL_HEIGHT, paddingHorizontal: 13, fontSize: 13 },
  sm: { height: 31, paddingHorizontal: 11, fontSize: 12 },
} as const;
export type ChipSizeName = keyof typeof ChipSize;

// Canonical size for every input-like control (text fields, amount fields, date pickers) —
// same rectangle, same rounded corners, same height everywhere.
export const InputMetrics = {
  height: 46, radius: Radius.sm,
  // The widest a stack of fields gets (sign in/up, profile set-up), centred on the page.
  formWidth: 340,
} as const;

/**
 * The strip along the bottom of every page (`FooterBar`) — page buttons and the tab bar alike. Change a number here
 * and every footer moves together. `dropIntoSafeArea` is how far its buttons sink into the home indicator's strip;
 * `gap` is between buttons set side by side.
 */
export const Footer = { paddingHorizontal: Spacing.screen, paddingTop: Spacing.sm, paddingBottom: 0, dropIntoSafeArea: 16, gap: 10 } as const;

/**
 * How far a footer laid on the screen's bottom edge keeps its buttons up off it: the home indicator's strip, less
 * the part they drop into. The same distance is kept above the keyboard when it's up — by a sheet's footer and by
 * a sheet's own small buttons alike (`sheetBottomPad`).
 */
export const footerEdgeGap = (bottomInset: number) => bottomInset - Math.min(bottomInset, Footer.dropIntoSafeArea);
