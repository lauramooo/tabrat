import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { C } from '@/constants/colors';
import { UNCATEGORIZED_COLOR } from '@/utils/categoryColors';
import { Button } from './Button';
import { CarouselChip, ChipCarousel } from './CarouselChip';
import { PlusButton } from './CircleButtons';
import { EditableChip } from './EditableChip';
import { ModalButtons } from './FooterBar';
import type { SnapCarouselHandle } from './SnapCarousel';
import { useTapAwayCancel } from './useTapAwayCancel';

/**
 * An expense's category, picked from a row of dashed chips that snaps like Home's groups: the chip in focus is the one
 * picked, each category in its own colour so it changes as the row is swiped, with a tick of haptics each time focus
 * moves. Every chip is a `CarouselChip`. None leads the row, in focus to start with (in the
 * uncategorized grey), then the categories, then Add new, which opens a chip to type the new one into, as a line
 * item's Add on does, and the new category is picked.
 */
export function CategoryCarousel({ categories, value, onChange, onCreate }: {
  categories: string[];
  value: string | null;
  onChange: (category: string | null) => void;
  /** Adds a new category (and picks it). */
  onCreate: (category: string) => void;
}) {
  const carousel = useRef<SnapCarouselHandle>(null);
  // None first, then the categories.
  const indexOf = (cat: string | null) => (cat ? categories.indexOf(cat) + 1 : 0);
  const [focus, setFocus] = useState(() => Math.max(0, indexOf(value)));
  const focusOn = (i: number) => { setFocus(i); onChange(i > 0 ? categories[i - 1] ?? null : null); };
  // Picked from elsewhere (an expense being loaded, a category just made): slide it into focus, which picks it.
  useEffect(() => {
    const i = Math.max(0, indexOf(value));
    if (i !== focus) carousel.current?.scrollToIndex(i, true);
  }, [value, categories.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Add new: the new category typed into its own chip, which takes the row while it's open.
  const [draft, setDraft] = useState<string | null>(null);
  const cancel = () => setDraft(null);
  const { focusIn, focusOut, noteTouch } = useTapAwayCancel(cancel);
  const commit = () => {
    const name = draft?.trim();
    if (!name) return;
    const existing = categories.find((c) => c.toLowerCase() === name.toLowerCase());
    if (existing) onChange(existing); else onCreate(name);
    setDraft(null);
  };
  if (draft !== null) {
    return (
      <View onStartShouldSetResponderCapture={noteTouch}>
        <EditableChip text={draft} onText={setDraft} placeholder="e.g. Groceries" onFocus={focusIn} onBlur={focusOut} onSubmit={commit} />
        <ModalButtons>
          <Button variant="secondary" size="small" label="Cancel" onPress={cancel} />
          <Button variant="primary" size="small" label="Add" onPress={commit} disabled={!draft.trim()} />
        </ModalButtons>
      </View>
    );
  }

  // Tapping a chip slides it into focus.
  const bringIn = (i: number) => carousel.current?.scrollToIndex(i);
  const chips = [{ label: 'None', fill: UNCATEGORIZED_COLOR.bg }, ...categories.map((c) => ({ label: c, fill: undefined }))];
  return (
    <ChipCarousel ref={carousel} initialIndex={focus} onFocus={focusOn}
      end={<CarouselChip label="Add new" icon={(pressed) => <PlusButton color={C.textSub} pressed={pressed} />} onPress={() => setDraft('')} />}>
      {chips.map(({ label, fill }, i) => (
        <CarouselChip key={label} label={label} focused={focus === i} index={i - 1} fill={fill} onPress={() => bringIn(i)} />
      ))}
    </ChipCarousel>
  );
}
