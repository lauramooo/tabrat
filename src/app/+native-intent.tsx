// Turns a tap-to-join Universal Link (https://lauramooo.github.io/tabrat/join?code=123456) into the
// app's join screen, and an add-me link (…/tabrat/add?u=username, from a rat's QR code) into the add
// screen. Everything else (including tabrat://join/123456 and tabrat://add/username) passes through.
// `path` may be a full URL or just a path, so match loosely — and never throw in here.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const m = /\/tabrat\/join(?:\.html)?\/?\?(?:.*&)?code=(\d{6})/.exec(path);
    if (m) return `/join/${m[1]}`;
    const a = /\/tabrat\/add(?:\.html)?\/?\?(?:.*&)?u=([a-zA-Z0-9_]{3,20})/.exec(path);
    return a ? `/add/${a[1]}` : path;
  } catch {
    return path;
  }
}
