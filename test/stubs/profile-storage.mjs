// src/utils/profileStorage.ts reads AsyncStorage / SecureStore and tells the sync layer about name changes;
// authSync.ts imports only its storage helpers and key names, so a map in memory stands in.

export const PROFILE_USERNAME_KEY = 'profile_username';
export const PROFILE_HANDLE_KEY = 'profile_handle';
export const PROFILE_PHOTO_KEY = 'profile_photo';
export const PAYMENT_HANDLES_KEY = 'payment_handles';
export const DEFAULT_PAY_APP_KEY = 'default_pay_app';
export const NOTIFY_INVITES_KEY = 'notify_invites';
export const NOTIFY_SCAN_KEY = 'notify_scan';
export const NOTIFY_NUDGES_KEY = 'notify_nudges';
export const AUTO_REMIND_KEY = 'auto_remind';
export const AUTO_REMIND_ME_KEY = 'auto_remind_me';

const mem = new Map();
export const getStorageItem = async (k) => mem.get(k) ?? null;
export const setStorageItem = async (k, v) => { mem.set(k, v); };
export const setProfileValue = (k, v) => mem.set(k, v);
