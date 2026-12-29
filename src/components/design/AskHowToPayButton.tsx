import type { StyleProp, ViewStyle } from 'react-native';
import { HandCoinIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { mediumHaptic } from '@/utils/haptics';
import { Button } from './Button';
import { MENU_PILL_ICON, MenuPill } from './MenuPill';

/**
 * Ask how to pay — the one button for asking a rat how they'd like to be paid, wherever there's no pay app to pay them
 * with yet: a rat's page, Home's Settle up sheet, a receipt's pay chips. Change it here and it changes everywhere.
 * `who` names them, for where several rats could be asked side by side (a receipt paying back more than one).
 */
export function AskHowToPayButton({ onPress, who, style, onDim }: {
  onPress: () => void; who?: string; style?: StyleProp<ViewStyle>;
  /** Laid straight on a dimmed screen (a receipt peek's More): the same button as a pink pill, as every button there is. */
  onDim?: boolean;
}) {
  const label = who ? `Ask ${who} how to pay` : 'Ask how to pay';
  if (onDim) {
    return (
      <MenuPill fill={C.overlayPill} pressBorderColor={C.stampOwe} label={label} icon={<HandCoinIcon color={C.text} size={MENU_PILL_ICON} />}
        onPress={() => { mediumHaptic(); onPress(); }} />
    );
  }
  return (
    <Button variant="secondary" size="small" label={label} style={style}
      icon={<HandCoinIcon color={C.text} size={14} />}
      onPress={() => { mediumHaptic(); onPress(); }} />
  );
}
