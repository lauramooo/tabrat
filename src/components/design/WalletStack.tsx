import { Easing, LinearTransition } from 'react-native-reanimated';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';

// What's left of the old stacked wallet (a wallet is now `PayWallet`, in PayPass.tsx), still shared with BalanceCard.

// Cards glide to their new places: quick and smooth, no bounce.
export const WALLET_MOVE = LinearTransition.duration(260).easing(Easing.out(Easing.cubic));

// A soft shadow up onto the card behind, so each edge reads as one card over another.
export const WALLET_LIFT = { shadowColor: C.text, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: -3 }, elevation: 3 } as const;

// How much narrower a card behind another is than the one in front of it, each side, per card back: every stack of
// cards (Home's balance cards) draws the one behind a little smaller.
export const WALLET_INSET = Spacing.md;
