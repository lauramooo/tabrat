// The slice of react-native the sync modules touch. Node can't load the real one.

export const Platform = { OS: 'ios', select: (o) => o.ios ?? o.default };

export const AppState = {
  currentState: 'active',
  listeners: new Set(),
  addEventListener(_event, fn) {
    AppState.listeners.add(fn);
    return { remove: () => AppState.listeners.delete(fn) };
  },
  /** Fakes the app being brought back to the foreground. */
  emit(state) {
    AppState.currentState = state;
    for (const fn of AppState.listeners) fn(state);
  },
};

// The share sheet: records what was handed to it.
export const Share = { shared: [], share(content) { Share.shared.push(content); return Promise.resolve({ action: 'sharedAction' }); } };
