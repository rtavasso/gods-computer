#!/usr/bin/env bash
# The one command to run before every commit: types, tests, balance, build.
# End-to-end browser tests run too when a Playwright browser is installed
# (always in CI; this sandbox has none). Set E2E=0 to skip them.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n\033[1m== %s\033[0m\n' "$1"; }

step "typecheck"
npm run -s typecheck

step "unit, property and component tests"
npx vitest run

step "balance"
npm run -s balance

step "build"
npm run -s build

if [[ "${E2E:-auto}" != "0" ]] && node -e "const p=require('playwright-core').chromium.executablePath(); process.exit(require('fs').existsSync(p)?0:1)" 2>/dev/null; then
  step "end-to-end (Playwright)"
  npx playwright test
else
  printf '\n(no Playwright browser here: end-to-end tests run in CI)\n'
fi

printf '\n\033[1mall checks passed\033[0m\n'
