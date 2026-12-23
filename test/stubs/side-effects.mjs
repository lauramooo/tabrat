// Fire-and-forget extras a pull does besides replacing state: fetching the avatars and names of everyone
// linked, and picking up reminders other people sent. Neither affects what's under test, and both
// reach for the network.

export const refreshAccountPhotos = () => {};
export const refreshAccountNames = async () => {};
export const saveTripPhoto = async () => {};
export const saveHomePhoto = async () => {};

export const pullReminders = async () => {};
export const sendReminders = async () => {};
export const canRemind = () => false;
export const remindedId = () => '';
export const remindedPrefix = () => '';
