// Digits only, so the join box can use the number keypad. The database enforces the same shape
// (migration 0010) and swaps in a fresh code if one is ever taken already.
export function generateJoinCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) code += Math.floor(Math.random() * 10);
  return code;
}

/** A code as it's read out and shown: a space in the middle (123 456), so it's easier to take in. */
export function formatJoinCode(code: string): string {
  const half = Math.ceil(code.length / 2);
  return code.length > 3 ? `${code.slice(0, half)} ${code.slice(half)}` : code;
}

// A Universal Link: with Tab Rat installed, iOS opens it straight in the app (verified by the
// apple-app-site-association file in the lauramooo.github.io repo), and src/app/+native-intent.tsx
// routes it to the join screen. Without the app, it falls back to docs/join.html, which shows the
// code to enter. Custom-scheme links (tabrat://) aren't tappable in most messaging apps.
const JOIN_PAGE = 'https://lauramooo.github.io/tabrat/join';

export function joinLink(code: string): string {
  return `${JOIN_PAGE}?code=${encodeURIComponent(code)}`;
}

// The one invite text for bills, trips and homes.
export function joinInviteMessage(kind: 'bill' | 'trip' | 'home', code: string, name?: string): string {
  const what = `${kind === 'bill' ? 'tab' : kind}${name ? ` "${name}"` : ''}`;
  return `Join my ${what} on Tab Rat! Tap to join: ${joinLink(code)}\n(or enter tab code ${code})`;
}

/** A nudge to a rat who isn't on Tab Rat, sent as a text by whoever they owe: what they owe on what, and the way in to see it. */
export function guestNudgeMessage(name: string, amount: string, itemName: string, code?: string): string {
  const nudge = `Hey ${name}! A friendly nudge: you owe me ${amount} for ${itemName}.`;
  return code ? `${nudge} See it on Tab Rat: ${joinLink(code)}\n(or enter tab code ${code})` : nudge;
}

// The code in a scanned join link (the page above, or tabrat://join/<code>), or null if it isn't one.
export function parseJoinCode(text: string): string | null {
  const m = /\/tabrat\/join(?:\.html)?\/?\?(?:.*&)?code=(\d+)/.exec(text.trim()) ?? /^tabrat:\/\/join\/(\d+)/.exec(text.trim());
  return m ? m[1] : null;
}
