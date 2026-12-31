import { useRouter } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chevron, ChevronSize, CloseButton, HEADER_TITLE_GAP, HeaderSubtitle, HeaderTitle } from '@/components/design';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';

// The bar's own height, under the status bar: the platform's usual header height.
const BAR = Platform.OS === 'android' ? 56 : 44;

/** Every stacked page's back button: the big Chevron, on the page's left margin. */
export function BackButton() {
  const router = useRouter();
  return <Chevron direction="left" size="big" accessibilityLabel="Back" onPress={() => router.back()} />;
}

type HeaderOptions = {
  title?: string;
  // Always text: the title is drawn here (HeaderTitle), never by the page, so it can't drift off the buttons' line.
  headerTitle?: string;
  /** A line under the title (a date): under the bar, so the bar keeps its height. '' holds the line open. */
  headerSubtitle?: string;
  headerRight?: (props: { tintColor?: string; canGoBack: boolean }) => React.ReactNode;
  /** A close X in the back button's place, for a page's own step that closes back to the page (a Rat math level). */
  headerClose?: () => void;
  headerTransparent?: boolean;
  headerStyle?: { backgroundColor?: string } | any;
};

/**
 * A page's Stack.Screen options with PageHeader's own extras (`headerSubtitle`), which the Stack's type doesn't
 * know about: `<Stack.Screen options={pageHeaderOptions({ headerTitle, headerSubtitle })} />`.
 */
export function pageHeaderOptions(o: HeaderOptions): object {
  return o;
}

/**
 * Every stacked page's header (the root Stack's `header`), in place of the platform's own, which on iOS
 * always centres its title: the back button on the page's left margin, the title beside it on the left,
 * anything the page puts on the right at the right margin. One height whatever the title holds, so the
 * title stays level with the buttons. A transparent header is laid over the page by the Stack itself.
 */
export function PageHeader({ options, back }: { options: HeaderOptions; back?: unknown }) {
  const { top } = useSafeAreaInsets();
  const titleText = options.headerTitle ?? options.title ?? '';
  const bg = options.headerTransparent ? 'transparent' : (options.headerStyle?.backgroundColor ?? C.bg);
  return (
    <View style={{ paddingTop: top, backgroundColor: bg }}>
      <View style={s.bar}>
        {options.headerClose ? <CloseButton onPress={options.headerClose} /> : <BackButton />}
        <View style={s.title}>
          <HeaderTitle>{titleText}</HeaderTitle>
        </View>
        {options.headerRight?.({ tintColor: C.text, canGoBack: !!back })}
      </View>
      {/* Only when there's a line to show: an empty one would leave a gap over the page that no other page has. */}
      {!!options.headerSubtitle && (
        <View style={s.subtitle}><HeaderSubtitle>{options.headerSubtitle}</HeaderSubtitle></View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { height: BAR, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.screen },
  title: { flex: 1, minWidth: 0, marginLeft: HEADER_TITLE_GAP, marginRight: Spacing.sm },
  // Under the title, lined up with it, tucked up into the bar's spare room below the title's line.
  subtitle: {
    marginTop: -Spacing.sm, paddingBottom: Spacing.xs,
    paddingLeft: Spacing.screen + ChevronSize.big + HEADER_TITLE_GAP, paddingRight: Spacing.screen,
  },
});
