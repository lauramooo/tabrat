// app.json stays the source of truth. This only adds the "Tab Rat Dev" variant: the EAS
// `development` environment sets APP_VARIANT=development, so the dev build installs beside the
// real app (own bundle id, name and link scheme) instead of replacing the TestFlight one.
// With APP_VARIANT unset (production, updates, plain `expo start`) the config is app.json untouched.
module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== 'development') return config;

  return {
    ...config,
    name: 'Tab Rat Dev',
    scheme: 'tabrat-dev',
    ios: {
      ...config.ios,
      bundleIdentifier: 'com.lauramooo.tabrat.dev',
      // The universal-link domain belongs to the real app's id, so the dev app has none.
      associatedDomains: undefined,
    },
    android: {
      ...config.android,
      package: 'com.lauramooo.tabrat.dev',
    },
  };
};
