// @ts-nocheck — vendored from react-native-draggable-flatlist 4.0.3 (see hooks/useCellTranslate.tsx for the Tab Rat change)
import Animated, { runOnJS, useAnimatedReaction } from "react-native-reanimated";
import { typedMemo } from "../utils";

type Props = {
  scrollOffset: Animated.SharedValue<number>;
  onScrollOffsetChange: (offset: number) => void;
};

const ScrollOffsetListener = ({
  scrollOffset,
  onScrollOffsetChange,
}: Props) => {

  useAnimatedReaction(() => {
    return scrollOffset.value
  }, (cur, prev) => {
    if (cur !== prev) {
      runOnJS(onScrollOffsetChange)(cur)
    }
  }, [scrollOffset])

  return null;
};

export default typedMemo(ScrollOffsetListener);
