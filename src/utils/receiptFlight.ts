import { createRef } from 'react';
import type { View } from 'react-native';
import { create } from 'zustand';

/**
 * The bill header's receipt button, where a scanned receipt lands: it holds this ref so the flight
 * (ReceiptFlight) can measure where to go, and `flying` hides the real button until it arrives.
 */
export const receiptIconRef = createRef<View>();

export const useReceiptFlight = create<{ flying: boolean; setFlying: (flying: boolean) => void }>((set) => ({
  flying: false,
  setFlying: (flying) => { if (flying) receiptHint.done(); set({ flying }); },
}));

/** The receipt's quick view is up: the page's own header buttons hide behind it so they don't show through the dim. */
export const useReceiptViewing = create<{ viewing: boolean; setViewing: (viewing: boolean) => void }>((set) => ({
  viewing: false,
  setViewing: (viewing) => set({ viewing }),
}));

/**
 * Whether the receipt button has been pointed out on this bill yet. A scan's flight does it; a bill
 * opened with a receipt already on it gets a pulse once (ReceiptHint), not on every tab it moves to.
 */
let hinted = false;
export const receiptHint = {
  /** True once per bill: the caller should draw the pulse. */
  take: () => { if (hinted) return false; hinted = true; return true; },
  /** The flight has shown it. */
  done: () => { hinted = true; },
  /** A bill has just been opened. */
  reset: () => { hinted = false; },
};

export type Rect = { x: number; y: number; w: number; h: number };

/** Where the receipt button is on screen, or null when it isn't showing. */
export function measureReceiptIcon(): Promise<Rect | null> {
  return new Promise((resolve) => {
    const node = receiptIconRef.current;
    if (!node) { resolve(null); return; }
    node.measureInWindow((x, y, w, h) => resolve(w > 0 && h > 0 ? { x, y, w, h } : null));
  });
}
