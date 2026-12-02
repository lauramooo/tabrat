import { createContext, useContext } from 'react';

// Which real account each person name on the current trip/home/bill is (name → account id), so every
// Avatar on that screen can show the linked person's own photo. Outside any provider, Avatar falls
// back to your own rat list's links.
const PersonLinksContext = createContext<Record<string, string> | null>(null);

export const PersonLinksProvider = PersonLinksContext.Provider;
export const usePersonLinks = () => useContext(PersonLinksContext);
