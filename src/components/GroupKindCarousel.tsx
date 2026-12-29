import { useRef, useState } from 'react';
import { CarouselChip, ChipCarousel, type SnapCarouselHandle } from '@/components/design';
import type { GroupKind } from '@/types';
import { GROUP_KINDS, groupLook } from '@/utils/groupKinds';

/**
 * What a new group is, picked from a row of chips that snaps like an expense's categories (`CategoryCarousel`): the
 * chip in focus is the one picked, filled with its kind's colour, with a tick of haptics each time focus moves.
 */
export function GroupKindCarousel({ value, onChange }: { value: GroupKind; onChange: (kind: GroupKind) => void }) {
  const carousel = useRef<SnapCarouselHandle>(null);
  const [focus, setFocus] = useState(() => Math.max(0, GROUP_KINDS.indexOf(value)));
  const focusOn = (i: number) => { setFocus(i); onChange(GROUP_KINDS[i]); };
  return (
    <ChipCarousel ref={carousel} initialIndex={focus} onFocus={focusOn}>
      {GROUP_KINDS.map((kind, i) => (
        <CarouselChip key={kind} label={groupLook(kind).label} focused={focus === i} fill={groupLook(kind).bg}
          onPress={() => carousel.current?.scrollToIndex(i)} />
      ))}
    </ChipCarousel>
  );
}
