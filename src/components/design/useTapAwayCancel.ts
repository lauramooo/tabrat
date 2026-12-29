import { useEffect, useRef } from 'react';

/**
 * For a chip being typed into (an add-on, a new category): tapping away from it, still inside the pop-up, drops what's
 * typed like Cancel. Moving between its own fields, or touching its buttons, isn't away: put `noteTouch` on what holds
 * them (`onStartShouldSetResponderCapture`), and `focusIn` / `focusOut` on its fields.
 */
export function useTapAwayCancel(onCancel: () => void) {
  const touchedAt = useRef(0);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  const focusIn = () => clearTimeout(leaveTimer.current);
  const focusOut = () => {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => { if (Date.now() - touchedAt.current > 600) onCancel(); }, 250);
  };
  const noteTouch = () => { touchedAt.current = Date.now(); return false; };
  return { focusIn, focusOut, noteTouch };
}
