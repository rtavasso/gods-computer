#!/usr/bin/env bash
# Dev server on port 5173, reachable from other devices on the network.
# Open /?dev=1 for time warp and sample states, /gallery.html for every screen.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -d node_modules ]] || npm ci
exec npx vite --host 0.0.0.0 --port 5173
