import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { ActionPill } from '@/components/ActionPill';
import { ChevronSize, CloseButton, FieldLabel, HELPER_GAP, Input, MultiSelectCarousel } from '@/components/design';
import { OPTICAL_OFFSET_EM } from '@/components/design/AppInput';
import { PayAppLogoIcon, StarIcon, TrashIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { DEFAULT_PAY_APP_KEY, getStorageItem, PAYMENT_HANDLES_KEY, setStorageItem } from '@/utils/profileStorage';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';
import { syncProfilePayMethods } from '@/lib/sync';

// The pay preferences: asked on the second page of onboarding, and edited later on Settings
// (app/settings.tsx — PaymentApps, a row per app and a sheet to edit it). Both work on one usePayPreferences().

// Where the payment apps and the default are kept. PAYMENT_HANDLES_KEY / DEFAULT_PAY_APP_KEY are how
// you get paid (with your handle on each; settings.tsx, also uploaded to your account);
// PAY_SEND_APPS_KEY is the apps you pay others with, device-only. One list of apps drives both:
// ticking an app in the dropdown adds it to where you get paid, and swiping its row away unticks it.
export { DEFAULT_PAY_APP_KEY, PAYMENT_HANDLES_KEY };
export const PAY_SEND_APPS_KEY = 'pay_send_apps';

/**
 * How each app finds the person to pay:
 * - `at`: an @handle (Venmo username, Revolut revtag, Wise wisetag)
 * - `cashtag`: a $cashtag (Cash App) — the same name as an @handle, just with the $ in front
 * - `contact`: the phone number or email the account is registered to (Zelle, PayPal, Apple Pay)
 * - `phone`: a phone number only (Monzo)
 * Apps that find people the same way are filled in together (`at` and `cashtag` both being tags) — see setHandleFor.
 */
type HandleKind = 'at' | 'cashtag' | 'contact' | 'phone';

// The apps people most often pay each other with, most common first.
export const PAY_APPS = [
  { id: 'venmo', name: 'Venmo', kind: 'at', placeholder: '@username' },
  { id: 'zelle', name: 'Zelle', kind: 'contact', placeholder: 'Phone or email' },
  { id: 'cashapp', name: 'Cash App', kind: 'cashtag', placeholder: '$cashtag' },
  { id: 'paypal', name: 'PayPal', kind: 'contact', placeholder: 'Phone or email' },
  { id: 'applepay', name: 'Apple Pay', kind: 'contact', placeholder: 'Phone or email' },
  { id: 'revolut', name: 'Revolut', kind: 'at', placeholder: '@revtag' },
  { id: 'wise', name: 'Wise', kind: 'at', placeholder: '@wisetag' },
  { id: 'monzo', name: 'Monzo', kind: 'phone', placeholder: 'Phone number' },
] as const satisfies readonly { id: string; name: string; kind: HandleKind; placeholder: string }[];
export type PayAppId = typeof PAY_APPS[number]['id'];
/** Handles that are the same name whichever way it's written: tags (@ or $), a phone or an email each their own. */
const familyOf = (kind: HandleKind) => (kind === 'cashtag' ? 'at' : kind);
const isPayApp = (id: string): id is PayAppId => PAY_APPS.some((a) => a.id === id);
export const appOf = (id: PayAppId) => PAY_APPS.find((a) => a.id === id)!;
const appName = (id: PayAppId) => appOf(id).name;

/** Every payment app logo's size (on its longer side), and the width each sits centred in. */
const LOGO_SIZE = 24;
// A logo inside a chip (the apps you pay with).
const CHIP_LOGO = 16;
const LOGO_SLOT = LOGO_SIZE;
/** Where a handle's typed text starts when the @ / $ is in front of it. */

/** A handle already given for another app that finds people the same way, to start a new one with (in this app's own format). */
function sameKindHandle(handles: Partial<Record<PayAppId, string>>, id: PayAppId) {
  const kind = appOf(id).kind;
  const found = (Object.keys(handles) as PayAppId[]).map((a) => (a !== id && familyOf(appOf(a).kind) === familyOf(kind) ? handles[a] : '')).find(Boolean) ?? '';
  return formatHandle(kind, found);
}

/** What a row asks for when an app has no handle yet, in red: "Add your handle", "Add your phone number"… */
export function handleAsk(id: PayAppId) {
  const kind = appOf(id).kind;
  return kind === 'phone' ? 'Add your phone number' : kind === 'contact' ? 'Add your phone or email' : 'Add your handle';
}

/**
 * A handle as a row shows it: a phone number broken into its groups — (555) 123-4567, +1 (555) 123-4567, or for
 * elsewhere +44 770 090 0123 — rather than one long run of digits. Anything else (an @handle, an email) as it is.
 */
export function displayHandle(handle: string) {
  const h = handle.trim();
  if (!/^\+?[\d\s().-]+$/.test(h)) return h;
  const d = h.replace(/\D/g, '');
  const us = (n: string) => `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`;
  if (d.length === 10 && !h.startsWith('+')) return us(d);
  if (d.length === 11 && d.startsWith('1')) return `+1 ${us(d.slice(1))}`;
  if (d.length < 7) return h;
  // Typed with its own spacing: kept, tidied.
  if (/[\s().-]/.test(h)) return h.replace(/\s+/g, ' ');
  // Elsewhere, typed as one run: the country code (taken as two digits), then threes, the last four together.
  const cc = h.startsWith('+') ? d.slice(0, 2) : '';
  const rest = d.slice(cc.length);
  // From the right: the last four together, then threes.
  const groups = [rest.slice(-4)];
  for (let end = rest.length - 4; end > 0; end -= 3) groups.unshift(rest.slice(Math.max(0, end - 3), end));
  return `${cc ? `+${cc} ` : ''}${groups.join(' ')}`;
}

/** The symbol a handle of this kind starts with, if it has one. */
export const prefixOf = (kind: HandleKind) => (kind === 'at' ? '@' : kind === 'cashtag' ? '$' : null);

/**
 * Puts the @ or $ in front as it's typed, so the handle is always in the app's own format. With
 * `keepPrefix`, the bare symbol is kept too (what the field holds while you're about to type).
 */
function formatHandle(kind: HandleKind, raw: string, keepPrefix = false) {
  const prefix = prefixOf(kind);
  if (!prefix) return raw;
  const bare = raw.replace(/\s/g, '').replace(/^[@$]+/, '');
  if (bare) return prefix + bare;
  return keepPrefix && raw ? prefix : '';
}

function parseJson<T>(raw: string | null, fallback: T): T {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

/**
 * The pay preferences being edited. `load` starts from what's saved (Settings);
 * onboarding starts empty. Nothing is written until `save`.
 */
export function usePayPreferences({ load = false }: { load?: boolean } = {}) {
  // The apps you pay others with, and the ones you get paid on (each with your handle on it).
  // Until you change the second list yourself it follows the first.
  // The apps you use, in the order you picked them: you pay with each, and get paid on each (with
  // your handle on it).
  const [apps, setApps] = useState<PayAppId[]>([]);
  const [payHandles, setPayHandles] = useState<Partial<Record<PayAppId, string>>>({});
  // Handles typed in by hand. Those are never filled in from another app's.
  const [typedHandles, setTypedHandles] = useState<PayAppId[]>([]);
  const [defaultApp, setDefaultApp] = useState<PayAppId | null>(null);
  const [loaded, setLoaded] = useState(!load);

  useEffect(() => {
    if (!load) return;
    (async () => {
      const handles = parseJson<Record<string, string>>(await getStorageItem(PAYMENT_HANDLES_KEY), {});
      const send = parseJson<string[]>(await getStorageItem(PAY_SEND_APPS_KEY), []).filter(isPayApp);
      const def = await getStorageItem(DEFAULT_PAY_APP_KEY);
      const saved = Object.fromEntries(Object.entries(handles).filter(([id]) => isPayApp(id))) as Partial<Record<PayAppId, string>>;
      const savedIds = Object.keys(saved) as PayAppId[];
      // Both lists in one: what you pay with, then anything you only get paid on.
      setApps([...send, ...savedIds.filter((id) => !send.includes(id))]);
      // Apps you only pay with have no handle yet.
      setPayHandles({ ...Object.fromEntries(send.map((id) => [id, ''])), ...saved });
      // What was saved is yours: it's kept as it is rather than following another field.
      setTypedHandles(savedIds);
      setDefaultApp(def && isPayApp(def) && saved[def] !== undefined ? def : null);
      setLoaded(true);
    })();
  }, [load]);

  /** The first list's tick: adds the app (and a row for your handle on it), or takes it off both. */
  const toggleApp = (id: PayAppId) => {
    lightHaptic();
    if (apps.includes(id)) {
      const rest = apps.filter((a) => a !== id);
      setApps(rest);
      setPayHandles((prev) => { const next = { ...prev }; delete next[id]; return next; });
      setTypedHandles((prev) => prev.filter((a) => a !== id));
      // The default follows what's picked: unpicking it moves it on.
      if (defaultApp === id) setDefaultApp(rest[0] ?? null);
    } else {
      setApps([...apps, id]);
      setPayHandles((prev) => ({ ...prev, [id]: sameKindHandle(prev, id) }));
      if (!defaultApp) setDefaultApp(id);
    }
  };

  // Typing in one app's handle fills in every other app that finds people the same way (an @handle
  // and a $cashtag are the same name) — except any you've typed in yourself, which are never
  // changed from another field.
  const setHandleFor = (id: PayAppId, raw: string) => {
    const kind = appOf(id).kind;
    const value = formatHandle(kind, raw, true);
    const typed = typedHandles.includes(id) ? typedHandles : [...typedHandles, id];
    setTypedHandles(typed);
    setPayHandles((prev) => {
      const next = { ...prev, [id]: value };
      for (const other of Object.keys(prev) as PayAppId[]) {
        const otherKind = appOf(other).kind;
        if (other !== id && familyOf(otherKind) === familyOf(kind) && !typed.includes(other)) next[other] = formatHandle(otherKind, value);
      }
      return next;
    });
  };

  const clearHandle = (id: PayAppId) => {
    setTypedHandles((prev) => prev.includes(id) ? prev : [...prev, id]);
    setPayHandles((prev) => ({ ...prev, [id]: '' }));
  };

  const save = async () => {
    const handles = Object.fromEntries(apps.map((id) => [id, formatHandle(appOf(id).kind, (payHandles[id] ?? '').trim())]));
    await setStorageItem(PAYMENT_HANDLES_KEY, JSON.stringify(handles));
    await setStorageItem(PAY_SEND_APPS_KEY, JSON.stringify(apps));
    const preferred = defaultApp && apps.includes(defaultApp) ? defaultApp : '';
    await setStorageItem(DEFAULT_PAY_APP_KEY, preferred);
    // Up to the account too, so whoever owes you sees where to pay.
    syncProfilePayMethods(handles, preferred || null);
  };

  return {
    loaded, apps, payHandles, defaultApp, setDefaultApp,
    toggleApp, setHandleFor, clearHandle, save,
  };
}

export type PayPreferences = ReturnType<typeof usePayPreferences>;

/**
 * The two questions — which apps you send with, and where you'd like to be paid — and the preferred
 * one, as onboarding asks them.
 */
export function PayPreferencesFields({ prefs, marginTop }: { prefs: PayPreferences; marginTop?: number }) {
  const { apps, payHandles, defaultApp, setDefaultApp, toggleApp, setHandleFor, clearHandle } = prefs;
  return (
    <>
      <View style={{ gap: 6, marginTop }}>
        <FieldLabel style={{ marginBottom: 0 }}>Which apps do you use to send money?</FieldLabel>
        <MultiSelectCarousel selected={apps} onToggle={toggleApp}
          options={PAY_APPS.map(({ id, name }) => ({ id, label: name, icon: <PayAppLogoIcon app={id} size={CHIP_LOGO} /> }))} />
      </View>

      {apps.length > 0 && (
        <View style={{ gap: 6, marginTop: 32 }}>
          <FieldLabel style={{ marginBottom: 0 }}>{"What's your preferred way to receive money?"}</FieldLabel>
          {/* The same gap as between cards everywhere (Spacing.sm). */}
          <View style={{ gap: Spacing.sm }}>
          {apps.map((id) => (
            <HandleRow key={id} id={id} value={payHandles[id] ?? ''} preferred={defaultApp === id}
              onChange={(t) => setHandleFor(id, t)}
              onClear={() => clearHandle(id)}
              onPrefer={() => { selectionHaptic(); setDefaultApp(id); }}
              onDelete={() => toggleApp(id)} />
          ))}
          </View>
        </View>
      )}

      {defaultApp && apps.includes(defaultApp) && (
        <View style={[s.helper, { marginTop: HELPER_GAP }]}>
          <StarIcon size={ChevronSize.small} color={C.text} filled fillColor={C.yellow} />
          <Text style={s.helperText}>{`${appName(defaultApp)} is your preferred method.`}</Text>
        </View>
      )}
    </>
  );
}

/**
 * Your handle on one app, as a field. The @ or $ is part of the field from the start (not added when you tap in),
 * sitting where the text starts with the typed name right after it, so only the name is typed — `bare`, without it.
 * With `onClear`, an X clears it. Get started and Settings' payment apps both use this one.
 */
export function HandleInput({ id, bare, onChangeBare, onClear }: {
  id: PayAppId; bare: string; onChangeBare: (bare: string) => void; onClear?: () => void;
}) {
  const app = appOf(id);
  const prefix = prefixOf(app.kind);
  return (
    <View style={{ justifyContent: 'center' }}>
      <Input value={bare} placeholder={prefix ? app.placeholder.slice(1) : app.placeholder}
        onChangeText={(t) => onChangeBare(prefix ? t.replace(/\s/g, '').replace(/^[@$]+/, '') : t)}
        keyboardType={app.kind === 'phone' ? 'phone-pad' : app.kind === 'contact' ? 'email-address' : 'default'}
        autoCapitalize="none" autoCorrect={false} accessibilityLabel={`Your ${app.name}`}
        // The @ or $ in the field's leading slot, in the text's own size and nudge, so it sits on the same line right
        // against what's typed (or the placeholder) whatever its width.
        leading={prefix ? <Text style={[s.prefix, !bare && { color: C.textDim }]}>{prefix}</Text> : undefined}
        style={{ ...(onClear ? { paddingRight: 40 } : null), ...(prefix ? { gap: 1 } : null) }} />
      {!!onClear && !!bare && (
        <CloseButton size="medium" color={C.textSub} style={s.clear} accessibilityLabel={`Clear ${app.name}`} onPress={onClear} />
      )}
    </View>
  );
}

/** One app you get paid on: its logo, your handle on it, and the star for the preferred one. Swipe to delete. */
function HandleRow({ id, value, preferred, onChange, onClear, onPrefer, onDelete }: {
  id: PayAppId; value: string; preferred: boolean;
  onChange: (t: string) => void; onClear: () => void; onPrefer: () => void; onDelete: () => void;
}) {
  const app = appOf(id);
  const swipeRef = useRef<Swipeable>(null);
  const prefix = prefixOf(app.kind);
  return (
    <Swipeable
      ref={swipeRef}
      overshootRight={false}
      // Gives the touch back to the page's scroll as soon as it moves up or down (as on the bill's item rows).
      failOffsetY={[-10, 10]}
      renderRightActions={(progress) => (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <ActionPill progress={progress} iconNode={(c) => <TrashIcon color={c} size={15} />} label="Delete" color={C.error}
            onPress={() => { lightHaptic(); swipeRef.current?.close(); onDelete(); }} />
        </View>
      )}
    >
      <View style={s.handleRow}>
        <View style={s.logoSlot}><PayAppLogoIcon app={id} size={LOGO_SIZE} /></View>
        <View style={{ flex: 1 }}>
          <HandleInput id={id} bare={prefix ? value.replace(/^[@$]+/, '') : value}
            onChangeBare={(b) => onChange(prefix && b ? prefix + b : b)} onClear={onClear} />
        </View>
        <PressBtn hitSlop={8} accessibilityRole="radio" accessibilityState={{ checked: preferred }}
          accessibilityLabel={`Prefer ${app.name}`} onPress={onPrefer}>
          <StarIcon size={ChevronSize.medium} color={preferred ? C.text : C.textDim} filled={preferred} fillColor={C.yellow} />
        </PressBtn>
      </View>
    </Swipeable>
  );
}

const s = StyleSheet.create({
  helper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  helperText: { ...Type.cardDesc, color: C.textSub },

  // Every logo is LOGO_SIZE on its longer side, centred in the same width, so they line up.
  logoSlot: { width: LOGO_SLOT, alignItems: 'center', justifyContent: 'center' },

  handleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  clear: { position: 'absolute', right: 12 },
  // The @ / $ sits where the text would start (the field's 14 padding plus its 1.5 stroke), and the typed text begins after it.
  // AppInput's text: its font, and its nudge down (OPTICAL_OFFSET_EM).
  prefix: { ...Type.bodySmall, color: C.text, transform: [{ translateY: Math.round(Type.bodySmall.fontSize * OPTICAL_OFFSET_EM) }] },

});
