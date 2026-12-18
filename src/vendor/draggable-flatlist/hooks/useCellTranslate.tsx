// @ts-nocheck — vendored from react-native-draggable-flatlist 4.0.3 (see hooks/useCellTranslate.tsx for the Tab Rat change)
import Animated, { useDerivedValue, withSpring } from "react-native-reanimated";
import { useAnimatedValues } from "../context/animatedValueContext";
import { useDraggableFlatListContext } from "../context/draggableFlatListContext";
import { useRefs } from "../context/refContext";

// The middle of a cell, as a share of its height, where holding the dragged cell combines instead of reordering.
const COMBINE_ZONE_START = 0.2;
const COMBINE_ZONE_END = 0.8;

type Params = {
  cellIndex: number;
  cellSize: Animated.SharedValue<number>;
  cellOffset: Animated.SharedValue<number>;
};

export function useCellTranslate({ cellIndex, cellSize, cellOffset }: Params) {
  const {
    activeIndexAnim,
    combineIndexAnim,
    activeCellSize,
    hoverOffset,
    spacerIndexAnim,
    placeholderOffset,
    hoverAnim,
    viewableIndexMin,
    viewableIndexMax,
  } = useAnimatedValues();

  const { activeKey } = useDraggableFlatListContext();

  const { animationConfigRef } = useRefs();

  const translate = useDerivedValue(() => {
    const isActiveCell = cellIndex === activeIndexAnim.value;
    const isOutsideViewableRange =
      !isActiveCell &&
      (cellIndex < viewableIndexMin.value ||
        cellIndex > viewableIndexMax.value);
    if (!activeKey || activeIndexAnim.value < 0 || isOutsideViewableRange) {
      return 0;
    }

    // Determining spacer index is hard to visualize. See diagram: https://i.imgur.com/jRPf5t3.jpg
    const isBeforeActive = cellIndex < activeIndexAnim.value;
    const isAfterActive = cellIndex > activeIndexAnim.value;

    // Tab Rat: decided by where the dragged cell's centre is, not its edge. Over the middle of a cell
    // that hasn't moved, the two would combine and nothing shifts; clear of that middle (in the gap
    // between cells, or past a cell's far side) it's a reorder and the cells make room.
    const centre = hoverOffset.value + activeCellSize.value / 2;
    const zoneStart = cellOffset.value + cellSize.value * COMBINE_ZONE_START;
    const zoneEnd = cellOffset.value + cellSize.value * COMBINE_ZONE_END;
    const offsetPlusSize = cellOffset.value + cellSize.value;
    const inCell = centre >= cellOffset.value && centre < offsetPlusSize;
    let result = -1;

    if (isAfterActive) {
      if (inCell) result = centre >= zoneEnd ? cellIndex : cellIndex - 1;
      // Jumped back past this cell altogether: the one beside the dragged cell's own place.
      else if (centre < cellOffset.value && cellIndex === activeIndexAnim.value + 1) result = cellIndex - 1;
    } else if (isBeforeActive) {
      if (inCell) result = centre < zoneStart ? cellIndex : cellIndex + 1;
      else if (centre >= offsetPlusSize && cellIndex === activeIndexAnim.value - 1) result = cellIndex + 1;
    }

    if (!isActiveCell) {
      const over = inCell && centre >= zoneStart && centre < zoneEnd;
      if (over && combineIndexAnim.value !== cellIndex) combineIndexAnim.value = cellIndex;
      else if (!over && combineIndexAnim.value === cellIndex) combineIndexAnim.value = -1;
    }

    if (result !== -1 && result !== spacerIndexAnim.value) {
      spacerIndexAnim.value = result;
    }

    if (spacerIndexAnim.value === cellIndex) {
      const newPlaceholderOffset = isAfterActive
        ? cellSize.value + (cellOffset.value - activeCellSize.value)
        : cellOffset.value;
      placeholderOffset.value = newPlaceholderOffset;
    }

    // Active cell follows touch
    if (isActiveCell) {
      return hoverAnim.value;
    }

    // Translate cell down if it is before active index and active cell has passed it.
    // Translate cell up if it is after the active index and active cell has passed it.

    const shouldTranslate = isAfterActive
      ? cellIndex <= spacerIndexAnim.value
      : cellIndex >= spacerIndexAnim.value;

    const translationAmt = shouldTranslate
      ? activeCellSize.value * (isAfterActive ? -1 : 1)
      : 0;

    return withSpring(translationAmt, animationConfigRef.value);
  }, [activeKey, cellIndex]);

  return translate;
}
