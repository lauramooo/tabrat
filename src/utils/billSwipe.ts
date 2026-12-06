import { makeMutable } from 'react-native-reanimated';

/**
 * How far the swipe between a bill's tabs has got, shared between the page being dragged
 * (`BillSwipe`) and the step bar above it (`FlowSteps` → `IconMenu`), which sit in different parts
 * of each screen's tree. Module-level rather than per-screen state so both read the same drag, and
 * so the values survive the route swap a finished swipe causes.
 */

/** The page's own sideways offset, in px — negative dragging towards Split, positive towards Receipt. */
export const billSwipeDrag = makeMutable(0);

/** The same drag as a share of what it takes to change tab: -1 … 1, same sign as `billSwipeDrag`. */
export const billSwipeStep = makeMutable(0);

/** Back to rest — on mount, and once a swipe has either landed or been let go of. */
export function resetBillSwipe() {
  billSwipeDrag.set(0);
  billSwipeStep.set(0);
}
