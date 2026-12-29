import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Spacing } from '@/constants/spacing';
import { FullModal, useSheetRise } from './FullModal';

/**
 * A whole route as a pop-up (Profile, Contact us): the `FullModal` card, as tall as what's in it (up to the full
 * height; its contents shrink to scroll past that), rising over the page it was opened from, its close button dropping it away and going back. Register the route in the root Stack with
 * `{ headerShown: false, presentation: 'transparentModal', animation: 'none' }` — the card animates itself.
 *
 * The body keeps its own page margins (`Spacing.screen`), so a page's content and its `FooterBar` sit in it as
 * they would on a page. Give `children` as a function to get `close` (the drop-away, then back) for a button
 * inside, like a Done.
 */
export function RouteModal({ title, header, fill, children }: {
  /** Leave it out for a grabber pop-up — swiped down to close, `header` under the bar (Profile). */
  title?: string;
  header?: React.ReactNode;
  /** Always the full height, not as tall as what's in it: for a list that grows and shrinks as it's searched (All tabs). */
  fill?: boolean;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
}) {
  const router = useRouter();
  const sheet = useSheetRise();
  const close = () => sheet.close(() => router.back());
  return (
    <FullModal fit={!fill} title={title} header={header} enter={sheet.enter} onClose={close}>
      <View style={[s.body, fill && s.fill]}>{typeof children === 'function' ? children(close) : children}</View>
    </FullModal>
  );
}

const s = StyleSheet.create({
  // Out past the card's own padding to its edges, so the page margins inside are the page's.
  body: { flexShrink: 1, marginHorizontal: -Spacing.screen },
  fill: { flex: 1 },
});
