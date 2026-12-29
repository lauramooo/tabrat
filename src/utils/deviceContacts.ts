import { requireOptionalNativeModule } from 'expo';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

// The phone's contacts, for the Rats tab's search: someone you're adding is often already in your contacts.
// expo-contacts is only loaded on a build that has it (it throws on import anywhere else: web, an older build).

type ContactsLib = typeof import('expo-contacts');
let lib: ContactsLib | null | undefined;
function contactsLib(): ContactsLib | null {
  if (lib === undefined) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    lib = Platform.OS !== 'web' && requireOptionalNativeModule('ExpoContactsNext') ? require('expo-contacts') : null;
  }
  return lib ?? null;
}

export type PhoneContact = { id: string; name: string };

const MAX_MATCHES = 5;

/**
 * Contacts whose name has `query` in it, once you've let the app read them. `available`: this phone can search its
 * contacts at all. `allowed`: you've said yes (null while that's being checked). `ask` shows the system prompt.
 */
export function useContactMatches(query: string) {
  const Contacts = contactsLib();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [found, setFound] = useState<{ q: string; contacts: PhoneContact[] }>({ q: '', contacts: [] });
  const q = query.trim();

  useEffect(() => {
    if (!Contacts) return;
    let live = true;
    void Contacts.getPermissionsAsync().then((p) => { if (live) setAllowed(p.granted); });
    return () => { live = false; };
  }, [Contacts]);

  useEffect(() => {
    if (!Contacts || !allowed || !q || q.startsWith('@')) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const rows = await Contacts.Contact.getAllDetails([Contacts.ContactField.FULL_NAME], { name: q, limit: MAX_MATCHES });
        if (!live) return;
        setFound({ q, contacts: rows.flatMap((r) => (r.fullName?.trim() ? [{ id: r.id, name: r.fullName.trim() }] : [])) });
      } catch (e) {
        console.warn('[contacts]', e);
      }
    }, 200);
    return () => { live = false; clearTimeout(timer); };
  }, [Contacts, allowed, q]);

  const ask = async () => {
    if (!Contacts) return;
    const p = await Contacts.requestPermissionsAsync();
    setAllowed(p.granted);
  };

  return {
    available: !!Contacts,
    allowed,
    contacts: allowed && found.q === q ? found.contacts : [],
    ask,
  };
}
