import { useState } from 'react';
import { addRatLink } from '@/utils/ratLinks';
import { shareText } from '@/utils/share';
import { useMyHandle } from '@/utils/sortPeople';

// "Invite rats": shares your add-me link (and username, as a fallback) so people can add you as a
// real rat. Shared by the Account page and the My code screen. On web the text is copied
// instead, so `copied` flips on briefly for the button to say so.
export function useInviteRats() {
  const handle = useMyHandle();
  const [copied, setCopied] = useState(false);

  const invite = async () => {
    const message = handle
      ? `Add me on Tab Rat so we can split bills! Tap to add me: ${addRatLink(handle)}\n(or add @${handle} under Account › Rats)`
      : 'Join me on Tab Rat so we can split bills!';
    if (await shareText(message)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return { handle, invite, copied };
}
