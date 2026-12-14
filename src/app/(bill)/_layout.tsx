import { Stack } from 'expo-router';
import { View } from 'react-native';
import { BillDim } from '@/components/FlowSteps';

// A bill's tabs (Items, Assign, Split) share one native page — the whole group is presented once, as
// a transparent modal, from the root layout. Moving between the tabs then only swaps screens in this
// inner stack, instead of swapping one modal for another, which flashed and jumped. The dimmed layer
// behind the card is drawn here, once, so a swap never stacks or drops it.
export default function BillLayout() {
  return (
    <View style={{ flex: 1 }}>
      <BillDim />
      <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
    </View>
  );
}
