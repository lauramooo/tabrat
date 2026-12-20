// src/app/settings.tsx is a screen; authSync.ts imports only its storage helpers and key names.
// Pulling the real module in would drag expo-router and react-native-paper into Node.

export const PROFILE_USERNAME_KEY = 'profile_username';
export const PROFILE_HANDLE_KEY = 'profile_handle';
export const PROFILE_PHOTO_KEY = 'profile_photo';
export const PAYMENT_HANDLES_KEY = 'payment_handles';
export const DEFAULT_PAY_APP_KEY = 'default_pay_app';

const mem = new Map();
export const getStorageItem = async (k) => mem.get(k) ?? null;
export const setStorageItem = async (k, v) => { mem.set(k, v); };
export const setProfileValue = (k, v) => mem.set(k, v);
