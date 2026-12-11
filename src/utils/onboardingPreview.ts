// TEMPORARY — lets the Home screen replay the opening animation, welcome, sign-in and profile-setup screens without
// signing out, for editing them. Remove along with the buttons in (tabs)/index.tsx when done.
export type PreviewStart = 'welcome' | 'signin';
let listener: ((start: PreviewStart) => void) | null = null;

export function setOnboardingPreviewListener(fn: ((start: PreviewStart) => void) | null) { listener = fn; }
export function openOnboardingPreview(start: PreviewStart = 'welcome') { listener?.(start); }
