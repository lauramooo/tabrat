import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { setSyncUserName } from '@/lib/sync';
import { notifyProfileChange } from '@/utils/sortPeople';

export const API_KEY_STORAGE_KEY = 'anthropic_api_key';
export const PROFILE_USERNAME_KEY = 'profile_username';
export const PROFILE_PHOTO_KEY = 'profile_photo';
// Distinct from PROFILE_USERNAME_KEY (which despite its name actually holds the display name) —
// this is the unique @handle set during onboarding, for the future "add friends" lookup.
export const PROFILE_HANDLE_KEY = 'profile_handle';
// How you get paid: your handle on each app, and the one you've starred. Kept here and on your account
// (profiles.pay_handles / default_pay_app); set on the pay preferences (PayPreferences.tsx).
export const PAYMENT_HANDLES_KEY = 'payment_handles';
export const DEFAULT_PAY_APP_KEY = 'default_pay_app';
// Which pushes this account wants ('0' = off, anything else on): kept here and on the account
// (profiles.notify_invites / notify_scan, migration 0029); set on Notifications.
export const NOTIFY_INVITES_KEY = 'notify_invites';
export const NOTIFY_SCAN_KEY = 'notify_scan';
// profiles.notify_nudges (migration 0035): a nudge about money you owe buzzes the phone.
export const NOTIFY_NUDGES_KEY = 'notify_nudges';
// profiles.auto_remind / auto_remind_me (migrations 0045, 0046): Tab Rat's weekly nudges to rats who owe you, and to you about what you owe.
export const AUTO_REMIND_KEY = 'auto_remind';
export const AUTO_REMIND_ME_KEY = 'auto_remind_me';

// Bring-your-own-key scanning was removed for the testing phase (everyone scans via the shared
// key — see supabase/migrations/0008). Kept only so Delete account still clears a key saved by an
// older build.
export async function removeApiKey(): Promise<void> {
  if (Platform.OS === 'web') { localStorage.removeItem(API_KEY_STORAGE_KEY); return; }
  return SecureStore.deleteItemAsync(API_KEY_STORAGE_KEY);
}

export async function getStorageItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return localStorage.getItem(key);
  return AsyncStorage.getItem(key);
}
export async function setStorageItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') localStorage.setItem(key, value);
  else await AsyncStorage.setItem(key, value);
  if (key === PROFILE_USERNAME_KEY) setSyncUserName(value);
  notifyProfileChange(key);
}
export async function removeStorageItem(key: string): Promise<void> {
  if (Platform.OS === 'web') localStorage.removeItem(key);
  else await AsyncStorage.removeItem(key);
  if (key === PROFILE_USERNAME_KEY) setSyncUserName(null);
  notifyProfileChange(key);
}
