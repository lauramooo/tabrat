// "Add me as a rat" links — what the My code screen's QR code holds and its invite link shares.
// Same approach as join links (src/utils/joinCode.ts): an https page so messaging apps and the iPhone
// Camera make it tappable, which docs/add.html hands to the app (tabrat://add/<username>), and
// src/app/+native-intent.tsx routes straight to src/app/add/[handle].tsx when iOS opens the app directly.
const ADD_PAGE = 'https://lauramooo.github.io/tabrat/add';

export const HANDLE_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;

export function addRatLink(handle: string): string {
  return `${ADD_PAGE}?u=${encodeURIComponent(handle)}`;
}

// The username in anything a scan or paste might hand us: an add link (https or tabrat://),
// "@username" or a bare username. Null when it isn't one.
export function parseRatHandle(text: string): string | null {
  const t = text.trim();
  const fromLink = /\/tabrat\/add(?:\.html)?\/?\?(?:.*&)?u=([a-zA-Z0-9_]+)/.exec(t) ?? /^tabrat:\/\/add\/([a-zA-Z0-9_]+)/.exec(t);
  const handle = fromLink ? fromLink[1] : t.replace(/^@/, '');
  return HANDLE_PATTERN.test(handle) ? handle : null;
}
