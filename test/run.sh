#!/usr/bin/env bash
# The sync-layer tests. See test/README.md.
#
# Deliberately NOT an npm script: `packageJson:scripts` is one of the inputs to the fingerprint
# runtimeVersion policy (app.json), so adding any entry to package.json's "scripts" changes the
# runtime hash — and an OTA update built with a different hash reaches none of the installed
# builds. Keeping the runner here leaves the fingerprint untouched.
set -euo pipefail
cd "$(dirname "$0")/.."
exec node --test --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
  --import ./test/resolve-hooks.mjs test/*.test.mjs
