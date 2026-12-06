import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// The size of a trip or home page's cover, shared with "Move and scale" so the photo is framed in
// the same shape it's shown in.
export const COVER_BODY_HEIGHT = 190;
// Height of the cover's button row, below the status bar (the screen has no stack header).
export const COVER_HEADER_HEIGHT = Platform.OS === 'ios' ? 44 : 56;

export function useCoverSize() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return { width, height: insets.top + COVER_HEADER_HEIGHT + COVER_BODY_HEIGHT };
}
