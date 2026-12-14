import { useEffect, useRef, useState } from 'react';
import { Dimensions, Platform, StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { ActionPill } from '@/components/ActionPill';
import { Chevron, ChevronSize, Dropdown, DropdownRow, FieldLabel, HELPER_GAP, Input, type DropdownPosition } from '@/components/design';
import { CloseCircleIcon, PayAppLogoIcon, StarIcon, TrashIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { InputMetrics, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { getStorageItem, setStorageItem } from '@/app/settings';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';
import { syncProfilePayMethods } from '@/lib/sync';

// The pay preferences: asked on the second page of onboarding, and edited later from the Account
// tab (app/payment-preferences.tsx). Both draw PayPreferencesFields over one usePayPreferences().

// Where the payment apps and the default are kept. Device-only for now — the profile table has no
// columns for them yet. PAYMENT_HANDLES_KEY / DEFAULT_PAY_APP_KEY are how you get paid (with your
// handle on each); PAY_SEND_APPS_KEY is the apps you pay others with. One list of apps drives both:
// ticking an app in the dropdown adds it to where you get paid, and swiping its row away unticks it.
export const PAYMENT_HANDLES_KEY = 'payment_handles';
export const DEFAULT_PAY_APP_KEY = 'default_pay_app';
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
const PAY_APPS = [
  { id: 'venmo', name: 'Venmo', kind: 'at', placeholder: '@username' },
  { id: 'zelle', name: 'Zelle', kind: 'contact', placeholder: 'Phone or email' },
  { id: 'cashapp', name: 'Cash App', kind: 'cashtag', placeholder: '$cashtag' },
  { id: 'paypal', name: 'PayPal', kind: 'contact', placeholder: 'Phone or email' },
  { id: 'applepay', name: 'Apple Pay', kind: 'contact', placeholder: 'Phone or email' },
  { id: 'revolut', name: 'Revolut', kind: 'at', placeholder: '@revtag' },
  { id: 'wise', name: 'Wise', kind: 'at', placeholder: '@wisetag' },
  { id: 'monzo', name: 'Monzo', kind: 'phone', placeholder: 'Phone number' },
] as const satisfies readonly { id: string; name: string; kind: HandleKind; placeholder: string }[];
type PayAppId = typeof PAY_APPS[number]['id'];
/** Handles that are the same name whichever way it's written: tags (@ or $), a phone or an email each their own. */
const familyOf = (kind: HandleKind) => (kind === 'cashtag' ? 'at' : kind);
const isPayApp = (id: string): id is PayAppId => PAY_APPS.some((a) => a.id === id);
const appOf = (id: PayAppId) => PAY_APPS.find((a) => a.id === id)!;
const appName = (id: PayAppId) => appOf(id).name;

/** Every payment app logo's size (on its longer side), and the width each sits centred in. */
const LOGO_SIZE = 24;
const LOGO_SLOT = LOGO_SIZE;
/** Where a handle's typed text starts when the @ / $ is in front of it. */
const PREFIX_INSET = 30;

/** A handle already given for another app that finds people the same way, to start a new one with (in this app's own format). */
function sameKindHandle(handles: Partial<Record<PayAppId, string>>, id: PayAppId) {
  const kind = appOf(id).kind;
  const found = (Object.keys(handles) as PayAppId[]).map((a) => (a !== id && familyOf(appOf(a).kind) === familyOf(kind) ? handles[a] : '')).find(Boolean) ?? '';
  return formatHandle(kind, found);
}

/** The symbol a handle of this kind starts with, if it has one. */
const prefixOf = (kind: HandleKind) => (kind === 'at' ? '@' : kind === 'cashtag' ? '$' : null);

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
 * The pay preferences being edited. `load` starts from what's saved (the Account tab's page);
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
 * one. Onboarding asks them as questions; `inApp` (the Account tab's page) labels them the way every
 * other in-app form labels its fields.
 */
export function PayPreferencesFields({ prefs, marginTop, inApp }: { prefs: PayPreferences; marginTop?: number; inApp?: boolean }) {
  const { apps, payHandles, defaultApp, setDefaultApp, toggleApp, setHandleFor, clearHandle } = prefs;
  return (
    <>
      <View style={{ gap: 6, marginTop }}>
        <FieldLabel style={{ marginBottom: 0 }}>{inApp ? 'Apps you pay with' : 'Which apps do you use to send money?'}</FieldLabel>
        <AppSelect selected={apps} onPick={toggleApp} />
      </View>

      {apps.length > 0 && (
        <View style={{ gap: 6, marginTop: inApp ? Spacing.lg : 32 }}>
          <FieldLabel style={{ marginBottom: 0 }}>{inApp ? 'Where you get paid' : "What's your preferred way to receive money?"}</FieldLabel>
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
 * Where a payment-app list drops from `anchor`: below it, or above it when there isn't room below
 * (the field can sit near the bottom of the screen).
 */
function measureDrop(anchor: View | null, set: (p: DropdownPosition) => void) {
  anchor?.measureInWindow((x, y, w, h) => {
    const { width, height } = Dimensions.get('window');
    const room = height - (y + h + 4);
    set(room >= DROP_MAX_H
      ? { top: y + h + 4, left: x, width: Math.min(w, width - x) }
      : { bottom: height - y + 4, left: x, width: Math.min(w, width - x) });
  });
}
const DROP_MAX_H = 320;

/** The payment apps with a logo each, ticked if chosen; stays open so you can tick several. */
function AppDropdown({ position, onClose, selected, onPick }: {
  position: DropdownPosition | null; onClose: () => void; selected: PayAppId[]; onPick: (id: PayAppId) => void;
}) {
  return (
    <Dropdown visible={!!position} position={position} onClose={onClose} maxHeight={DROP_MAX_H}>
      {PAY_APPS.map(({ id }) => (
        <DropdownRow key={id} icon={<View style={s.logoSlot}><PayAppLogoIcon app={id} size={LOGO_SIZE} /></View>}
          onPress={() => { selectionHaptic(); onPick(id); }}
          selected={selected.includes(id)}>
          <Text style={s.selectText}>{appName(id)}</Text>
        </DropdownRow>
      ))}
    </Dropdown>
  );
}

/** A field that drops the payment apps, like the category field: tick as many as you like. */
function AppSelect({ selected, onPick }: { selected: PayAppId[]; onPick: (id: PayAppId) => void }) {
  const anchor = useRef<View>(null);
  const [position, setPosition] = useState<DropdownPosition | null>(null);
  const open = () => {
    selectionHaptic();
    if (position) { setPosition(null); return; }
    measureDrop(anchor.current, setPosition);
  };
  const chosen = selected;
  return (
    <View ref={anchor} collapsable={false}>
      <PressBtn style={s.select} onPress={open} activeOpacity={0.7}>
        {({ pressed }: { pressed: boolean }) => (
          <>
            <Text style={[s.fieldText, !chosen.length && { color: C.textDim }]} numberOfLines={1}>
              {chosen.length ? chosen.map(appName).join(', ') : 'Choose apps'}
            </Text>
            <Chevron open={!!position} pressed={pressed} />
          </>
        )}
      </PressBtn>
      <AppDropdown position={position} onClose={() => setPosition(null)} selected={selected} onPick={onPick} />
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
  const bare = prefix ? value.replace(/^[@$]+/, '') : value;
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
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {/* The @ or $ is part of the field from the start (not added when you tap in), so only the
              name is typed; what's kept still has it. */}
          <Input value={bare} placeholder={prefix ? app.placeholder.slice(1) : app.placeholder}
            onChangeText={(t) => { const b = t.replace(/\s/g, '').replace(/^[@$]+/, ''); onChange(prefix && b ? prefix + b : prefix ? '' : t); }}
            keyboardType={app.kind === 'phone' ? 'phone-pad' : app.kind === 'contact' ? 'email-address' : 'default'}
            autoCapitalize="none" autoCorrect={false} accessibilityLabel={`Your ${app.name}`}
            style={{ paddingRight: 40, ...(prefix ? { paddingLeft: PREFIX_INSET } : null) }} />
          {!!prefix && (
            <View style={s.prefixWrap} pointerEvents="none">
              <Text style={[s.prefix, !bare && { color: C.textDim }]}>{prefix}</Text>
            </View>
          )}
          {!!bare && (
            <PressBtn style={s.clear} hitSlop={8} accessibilityLabel={`Clear ${app.name}`} onPress={onClear}>
              <CloseCircleIcon size={18} color={C.textSub} />
            </PressBtn>
          )}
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
  prefixWrap: { position: 'absolute', left: 15.5, top: 0, bottom: 0, justifyContent: 'center' },
  prefix: { ...Type.bodySmall, color: C.text, paddingBottom: Platform.OS === 'ios' ? 4 : 0 },

  // Matches the text fields around it.
  select: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card,
    borderRadius: InputMetrics.radius, height: InputMetrics.height, paddingHorizontal: 14,
  },
  selectText: { ...Type.labelMedium, lineHeight: LOGO_SIZE, color: C.text },
  // What's in the field (or its placeholder) — the same type as onboarding's text fields.
  fieldText: { ...Type.bodySmall, color: C.text, flex: 1 },
});
