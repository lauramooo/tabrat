import { useEffect, useState, useSyncExternalStore } from 'react';
import { Linking } from 'react-native';
import type { PayAppLogoId } from '@/components/FigmaIcons';
import { DEFAULT_PAY_APP_KEY, getStorageItem, PAYMENT_HANDLES_KEY } from '@/utils/profileStorage';
import { supabase } from '@/lib/supabase';
import { onSyncUserIdChange, syncUserId } from '@/lib/syncSession';

// Where someone likes to be paid, as the owes card on a bill shows it: their preferred app and their
// handle on it. Each account uploads these with its profile (supabase/migrations/0020_pay_methods.sql);
// this reads them back for the accounts a bill's rats are linked to.

export type PayMethod = { app: PayAppLogoId; name: string; handle: string };

const NAMES: Record<PayAppLogoId, string> = {
  venmo: 'Venmo', zelle: 'Zelle', cashapp: 'Cash App', paypal: 'PayPal', applepay: 'Apple Pay', revolut: 'Revolut', wise: 'Wise', monzo: 'Monzo',
};

/** A handle as it's read aloud: a phone number is set in groups (201 560 7471, +1 201 560 7471); anything else (@name, an email) as it is. */
export function prettyHandle(handle: string): string {
  const h = handle.trim();
  if (!/^\+?[\d\s().-]+$/.test(h)) return h;
  const d = h.replace(/\D/g, '');
  if (d.length === 10) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  if (d.length === 11 && d[0] === '1') return `+1 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  return h;
}

const bare = (handle: string) => handle.replace(/^[@$]+/, '');

/** Opens the app on the person to pay: a link that names them where the app has one, otherwise just the app. */
export async function openPayApp(m: PayMethod, amount?: number) {
  const h = encodeURIComponent(bare(m.handle));
  const amt = amount && amount > 0 ? amount.toFixed(2) : '';
  const ways: Record<PayAppLogoId, string[]> = {
    venmo: [`venmo://paycharge?txn=pay&recipients=${h}${amt ? `&amount=${amt}` : ''}`, `https://venmo.com/${h}`],
    cashapp: [`https://cash.app/$${h}${amt ? `/${amt}` : ''}`],
    paypal: [`https://paypal.me/${h}${amt ? `/${amt}` : ''}`],
    revolut: [`https://revolut.me/${h}`],
    wise: [`https://wise.com/pay/me/${h}`],
    zelle: ['zelle://'],
    applepay: ['shoebox://'],
    monzo: ['monzo://'],
  };
  for (const url of ways[m.app]) {
    try { await Linking.openURL(url); return; } catch { /* that app isn't here; try the next way in */ }
  }
}

/**
 * Your own page on a pay app, to check the handle is right: its link that names you, which opens the app where it's
 * installed (or the website). Null where the app has no such link (Zelle, Apple Pay, Monzo): nothing of yours to show.
 */
export function ownPayPageUrl(app: PayAppLogoId, handle: string): string | null {
  const h = encodeURIComponent(bare(handle.trim()));
  if (!h) return null;
  const pages: Partial<Record<PayAppLogoId, string>> = {
    venmo: `https://venmo.com/${h}`,
    cashapp: `https://cash.app/$${h}`,
    paypal: `https://paypal.me/${h}`,
    revolut: `https://revolut.me/${h}`,
    wise: `https://wise.com/pay/me/${h}`,
  };
  return pages[app] ?? null;
}

// A minute, so a change to someone's preferences reaches a bill that's already open.
const CACHE_MS = 60_000;
const cache = new Map<string, { method: PayMethod | null; at: number }>();
const fresh = (id: string) => { const c = cache.get(id); return c && Date.now() - c.at < CACHE_MS ? c : undefined; };

/** Their starred (preferred) app with a handle; if none is starred, the first app they've given a handle for. */
function pickMethod(handles: Record<string, string> | null | undefined, preferred: string | null | undefined): PayMethod | null {
  const has = (a?: string | null): a is PayAppLogoId => !!a && !!NAMES[a as PayAppLogoId] && !!handles?.[a]?.trim();
  const app = has(preferred) ? preferred : (Object.keys(handles ?? {}).find(has) as PayAppLogoId | undefined);
  return app ? { app, name: NAMES[app], handle: handles![app] } : null;
}

/** The signed-in account, re-rendering when it changes: a receipt drawn before the session is restored (a web reload on a bill) looks up its rats once it is. */
const useSignedInId = () => useSyncExternalStore(onSyncUserIdChange, () => syncUserId);

/** The preferred way the linked account `userId` likes to be paid, or null (not linked, none set, or still loading). */
export function usePayMethod(userId?: string | null): PayMethod | null {
  const [, bump] = useState(0);
  const me = useSignedInId();
  useEffect(() => {
    if (!userId || !me || fresh(userId)) return;
    let live = true;
    supabase.rpc('account_pay_methods', { ids: [userId] }).then(({ data, error }) => {
      if (error) return;
      const row = ((data ?? []) as { id: string; pay_handles: Record<string, string> | null; default_pay_app: string | null }[])[0];
      cache.set(userId, { method: pickMethod(row?.pay_handles, row?.default_pay_app), at: Date.now() });
      if (live) bump((n) => n + 1);
    });
    return () => { live = false; };
  }, [userId, me]);
  return userId ? cache.get(userId)?.method ?? null : null;
}

/** This device's own preferred way of being paid, from what the pay preferences saved here. */
export function useMyPayMethod(enabled: boolean): PayMethod | null {
  const [method, setMethod] = useState<PayMethod | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    (async () => {
      const app = await getStorageItem(DEFAULT_PAY_APP_KEY) as PayAppLogoId | null;
      let handles: Record<string, string> = {};
      try { handles = JSON.parse((await getStorageItem(PAYMENT_HANDLES_KEY)) ?? '{}'); } catch { /* none saved */ }
      if (live) setMethod(pickMethod(handles, app));
    })();
    return () => { live = false; };
  }, [enabled]);
  return enabled ? method : null;
}

/** `usePayMethod` for several accounts at once (one lookup for the ones not cached), in the order given; null where there's no way to pay them. */
export function usePayMethods(userIds: (string | null | undefined)[]): (PayMethod | null)[] {
  const [, bump] = useState(0);
  const me = useSignedInId();
  const key = userIds.join('|');
  useEffect(() => {
    const need = [...new Set(userIds.filter((id): id is string => !!id && !fresh(id)))];
    if (!need.length || !me) return;
    let live = true;
    supabase.rpc('account_pay_methods', { ids: need }).then(({ data, error }) => {
      if (error) return;
      const rows = (data ?? []) as { id: string; pay_handles: Record<string, string> | null; default_pay_app: string | null }[];
      for (const id of need) {
        const row = rows.find((r) => r.id === id);
        cache.set(id, { method: pickMethod(row?.pay_handles, row?.default_pay_app), at: Date.now() });
      }
      if (live) bump((n) => n + 1);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, me]);
  return userIds.map((id) => (id ? cache.get(id)?.method ?? null : null));
}

/** Every app the linked account `userId` has a handle on, its preferred one first and marked; empty while loading or when there are none. */
export function useAllPayMethods(userId?: string | null): (PayMethod & { preferred: boolean })[] {
  const [rows, setRows] = useState<{ id: string; methods: (PayMethod & { preferred: boolean })[] } | null>(null);
  const me = useSignedInId();
  useEffect(() => {
    if (!userId || !me) return;
    let live = true;
    supabase.rpc('account_pay_methods', { ids: [userId] }).then(({ data, error }) => {
      if (error || !live) return;
      const row = ((data ?? []) as { id: string; pay_handles: Record<string, string> | null; default_pay_app: string | null }[])[0];
      const handles = row?.pay_handles ?? {};
      const preferred = pickMethod(handles, row?.default_pay_app)?.app;
      const methods = (Object.keys(handles) as PayAppLogoId[])
        .filter((app) => !!NAMES[app] && !!handles[app]?.trim())
        .map((app) => ({ app, name: NAMES[app], handle: handles[app], preferred: app === preferred }))
        .sort((a, b) => Number(b.preferred) - Number(a.preferred));
      setRows({ id: userId, methods });
    });
    return () => { live = false; };
  }, [userId, me]);
  return userId && rows?.id === userId ? rows.methods : [];
}
