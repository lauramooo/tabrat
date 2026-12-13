import { Stack } from 'expo-router';

// A bill's tabs (Items, Assign, Split) share one native page — the whole group is presented once, as
// a transparent modal, from the root layout. Moving between the tabs then only swaps screens in this
// inner stack, instead of swapping one modal for another, which flashed and jumped.
export default function BillLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />;
}
