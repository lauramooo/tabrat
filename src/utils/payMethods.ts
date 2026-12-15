import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import type { PayAppLogoId } from '@/components/FigmaIcons';
import { getStorageItem } from '@/app/settings';
import { DEFAULT_PAY_APP_KEY, PAYMENT_HANDLES_KEY } from '@/components/PayPreferences';
import { supabase } from '@/lib/supabase';
import { syncUserId } from '@/lib/syncSession';

// Where someone likes to be paid, as the owes card on a bill shows it: their preferred app and their
// handle on it. Each account uploads these with its profile (supabase/migrations/0020_pay_methods.sql);
// this reads them back for the accounts a bill's rats are linked to.

export type PayMethod = { app: PayAppLogoId; name: string; handle: string };

const NAMES: Record<PayAppLogoId, string> = {
  venmo: 'Venmo', zelle: 'Zelle', cashapp: 'Cash App', paypal: 'PayPal', applepay: 'Apple Pay', revolut: 'Revolut', wise: 'Wise', monzo: 'Monzo',
};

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

/** The preferred way the linked account `userId` likes to be paid, or null (not linked, none set, or still loading). */
export function usePayMethod(userId?: string | null): PayMethod | null {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!userId || !syncUserId || fresh(userId)) return;
    let live = true;
    supabase.rpc('account_pay_methods', { ids: [userId] }).then(({ data, error }) => {
      if (error) return;
      const row = ((data ?? []) as { id: string; pay_handles: Record<string, string> | null; default_pay_app: string | null }[])[0];
      cache.set(userId, { method: pickMethod(row?.pay_handles, row?.default_pay_app), at: Date.now() });
      if (live) bump((n) => n + 1);
    });
    return () => { live = false; };
  }, [userId]);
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
