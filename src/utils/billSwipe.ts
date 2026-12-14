import { makeMutable } from 'react-native-reanimated';

/**
 * How far the swipe between a bill's tabs has got, shared between the page being dragged
 * (`BillSwipe`) and the step bar above it (`FlowSteps` → `IconMenu`), which sit in different parts
 * of each screen's tree. Module-level rather than per-screen state so both read the same drag, and
 * so the values survive the route swap a finished swipe causes.
 */

/** The page's own sideways offset, in px — negative dragging towards Split, positive towards Receipt. */
export const billSwipeDrag = makeMutable(0);

/**
 * Where the mark under the step icons is during a swipe, as a (fractional) tab index counted from Items = 0;
 * -1 when no swipe is under way, and the mark just sits under its own tab. Absolute rather than "how far
 * from this tab", so the tab being left and the one arriving each place the mark from the same number
 * and it never snaps back between the two.
 */
export const billSwipePos = makeMutable(-1);

/**
 * Set by the tab being swiped away from, just before it navigates, and taken by the one that
 * arrives. A finished swipe swaps one route for another, so the page that was moving under the
 * finger is gone by the time the next one appears: the tab being left carries its content the rest
 * of the way off-screen, parks `billSwipeDrag` at the far edge, raises this, and the arriving tab
 * picks the movement up from there — one unbroken movement across the swap, instead of the page
 * stopping dead and the new one cutting in.
 */
let arriving = false;

export function setBillSwipeArriving() {
  arriving = true;
}

/** True once, to whichever tab mounts next: it is arriving mid-swipe and should slide in. */
export function takeBillSwipeArriving() {
  const was = arriving;
  arriving = false;
  return was;
}

/** Back to rest — for a tab that is being opened outright rather than swiped to. */
export function resetBillSwipe() {
  billSwipeDrag.set(0);
  billSwipePos.set(-1);
}
