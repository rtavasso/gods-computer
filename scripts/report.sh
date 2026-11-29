#!/usr/bin/env bash
# Builds the review report in reports/out/: test results, balance metrics and
# chart, screenshots (if e2e ran), and an index.html that shows them. CI
# publishes this folder at <site>/_ci/.
set -uo pipefail
cd "$(dirname "$0")/.."
mkdir -p reports/out

npx vitest run --reporter=default --reporter=json --outputFile.json=reports/out/unit-results.json
UNIT=$?
npm run -s balance
BAL=$?

node --experimental-strip-types --no-warnings scripts/ci-report.ts
echo "unit=$UNIT balance=$BAL"
exit $(( UNIT || BAL ))
