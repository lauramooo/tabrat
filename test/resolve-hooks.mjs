// Lets Node load the app's own modules: resolves the `@/` path alias the way tsconfig.json does,
// and swaps the handful of React-Native-only modules for the stubs in ./stubs.
//
// Everything not listed here is the real file from src/ — the point is to test the real sync code,
// not a copy of it.

import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as resolvePath } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolvePath(HERE, '..', 'src');
const stub = (name) => pathToFileURL(resolvePath(HERE, 'stubs', name)).href;

const REPLACED = new Map([
  ['react-native', stub('react-native.mjs')],
  ['@react-native-async-storage/async-storage', stub('async-storage.mjs')],
  ['@/lib/supabase', stub('supabase.mjs')],
  ['@/utils/profileStorage', stub('profile-storage.mjs')],
  ['@/lib/accountPhotos', stub('side-effects.mjs')],
  ['@/lib/reminders', stub('side-effects.mjs')],
]);

registerHooks({
  resolve(specifier, context, next) {
    const replacement = REPLACED.get(specifier);
    if (replacement) return { url: replacement, shortCircuit: true };

    if (specifier.startsWith('@/')) {
      const base = resolvePath(SRC, specifier.slice(2));
      for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`]) {
        if (existsSync(candidate)) return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
      throw new Error(`Test resolver could not find ${specifier}`);
    }

    return next(specifier, context);
  },
});
